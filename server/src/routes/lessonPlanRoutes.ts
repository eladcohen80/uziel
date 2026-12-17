import { Router, Response } from 'express'
import sql from '../db'
import { AuthRequest, authMiddleware } from '../middleware/authMiddleware'
import { cloudinary, getCloudinaryCredentials } from '../utils/cloudinary'
import { isValidClass } from '../utils/grades'

const router = Router()
const uploadPreset = 'uziel_preset'
const allowedFileTypes = ['ppt', 'pptx', 'doc', 'docx', 'pdf']

router.use(authMiddleware)

router.get('/upload-signature', (req: AuthRequest, res: Response) => {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי להעלות קובץ' })

    const credentials = getCloudinaryCredentials()
    if (!credentials) {
        return res.status(503).json({ error: 'העלאת קבצים אינה מוגדרת בשרת' })
    }

    const timestamp = Math.floor(Date.now() / 1000)
    const folder = 'lesson_plans'

    try {
        const signature = cloudinary.utils.api_sign_request(
            { timestamp, folder, upload_preset: uploadPreset },
            credentials.apiSecret
        )
        return res.json({
            signature,
            timestamp,
            folder,
            uploadPreset,
            cloudName: credentials.cloudName,
            apiKey: credentials.apiKey
        })
    } catch (error) {
        console.error('Failed to create lesson plan Cloudinary signature', error)
        return res.status(500).json({ error: 'יצירת חתימת העלאה נכשלה' })
    }
})

router.get('/', async (_req: AuthRequest, res: Response) => {
    try {
        const lessonPlans = await sql`
            SELECT lp.id, lp.subject, lp.class_name, lp.file_url, lp.file_name, lp.file_type,
                   lp.uploaded_at, lp.uploaded_by_name AS uploaded_by
            FROM lesson_plans lp
            ORDER BY lp.uploaded_at DESC
        `
        return res.json(lessonPlans)
    } catch (error) {
        console.error('Error fetching lesson plans:', error)
        return res.status(500).json({ error: 'טעינת מערכי השיעור נכשלה' })
    }
})

router.post('/', async (req: AuthRequest, res: Response) => {
    const { subject, className, fileUrl, fileName, fileType } = req.body ?? {}
    if (
        typeof subject !== 'string' || !subject.trim() || subject.trim().length > 200 ||
        !isValidClass(className) ||
        typeof fileUrl !== 'string' || typeof fileName !== 'string' || !fileName.trim() ||
        typeof fileType !== 'string' || !allowedFileTypes.includes(fileType.toLowerCase())
    ) {
        return res.status(400).json({ error: 'יש למלא נושא, כיתה ופרטי קובץ תקינים' })
    }

    let url: URL
    try {
        url = new URL(fileUrl)
    } catch {
        return res.status(400).json({ error: 'כתובת הקובץ אינה תקינה' })
    }
    if (url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com') {
        return res.status(400).json({ error: 'כתובת הקובץ אינה כתובת Cloudinary תקינה' })
    }
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי לשמור מערך שיעור' })

    try {
        const result = await sql`
            WITH uploader AS (
                SELECT user_id, user_name FROM users WHERE user_id = ${req.user.user_id}
            ), inserted AS (
                INSERT INTO lesson_plans (
                    subject, class_name, file_url, file_name, file_type, uploaded_by, uploaded_by_name
                )
                SELECT ${subject.trim()}, ${className}, ${fileUrl}, ${fileName.trim()},
                       ${fileType.toLowerCase()}, uploader.user_id, uploader.user_name
                FROM uploader
                RETURNING id, subject, class_name, file_url, file_name, file_type,
                          uploaded_by_name, uploaded_at
            )
            SELECT inserted.id, inserted.subject, inserted.class_name, inserted.file_url,
                   inserted.file_name, inserted.file_type, inserted.uploaded_at,
                   inserted.uploaded_by_name AS uploaded_by
            FROM inserted
        `
        if (result.length === 0) {
            return res.status(401).json({ error: 'המשתמש אינו קיים' })
        }
        return res.status(201).json(result[0])
    } catch (error) {
        console.error('Error saving lesson plan:', error)
        return res.status(500).json({ error: 'שמירת מערך השיעור נכשלה' })
    }
})

export default router
