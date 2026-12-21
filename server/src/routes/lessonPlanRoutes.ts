import { Router, Response } from 'express'
import { timingSafeEqual } from 'node:crypto'
import sql from '../db'
import { AuthRequest, authMiddleware, isAdmin } from '../middleware/authMiddleware'
import { cloudinary, getCloudinaryCredentials } from '../utils/cloudinary'
import { isValidClass } from '../utils/grades'

const router = Router()
const uploadPreset = 'uziel_preset'
const allowedFileTypes = ['ppt', 'pptx', 'doc', 'docx', 'pdf']

function getPublicIdFromCloudinaryUrl(fileUrl: string, cloudName: string): string | null {
    try {
        const url = new URL(fileUrl)
        const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
        if (
            url.protocol !== 'https:' ||
            url.hostname !== 'res.cloudinary.com' ||
            parts[0] !== cloudName ||
            parts[1] !== 'raw' ||
            parts[2] !== 'upload'
        ) {
            return null
        }

        const publicIdParts = parts.slice(3)
        if (/^v\d+$/.test(publicIdParts[0] ?? '')) publicIdParts.shift()
        const publicId = publicIdParts.join('/')
        return publicId.startsWith('lesson_plans/') ? publicId : null
    } catch {
        return null
    }
}

function isValidUploadSignature(publicId: string, version: number, signature: string, apiSecret: string) {
    const expected = Buffer.from(cloudinary.utils.api_sign_request({ public_id: publicId, version }, apiSecret))
    const provided = Buffer.from(signature)
    return expected.length === provided.length && timingSafeEqual(expected, provided)
}

router.use(authMiddleware, isAdmin)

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

router.get('/', async (req: AuthRequest, res: Response) => {
    try {
        const canDeleteAny = req.user?.role === 'admin' || req.user?.role === 'superuser'
        const lessonPlans = await sql`
            SELECT lp.id, lp.subject, lp.class_name, lp.file_url, lp.file_name, lp.file_type,
                   lp.uploaded_at, lp.uploaded_by_name AS uploaded_by,
                   (lp.uploaded_by = ${req.user?.user_id} OR ${canDeleteAny}) AS can_delete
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
    const {
        subject,
        className,
        fileUrl,
        fileName,
        fileType,
        publicId,
        cloudinaryVersion,
        cloudinarySignature
    } = req.body ?? {}
    if (
        typeof subject !== 'string' || !subject.trim() || subject.trim().length > 200 ||
        !isValidClass(className) ||
        typeof fileUrl !== 'string' || typeof fileName !== 'string' || !fileName.trim() ||
        typeof fileType !== 'string' || !allowedFileTypes.includes(fileType.toLowerCase()) ||
        typeof publicId !== 'string' || !publicId.startsWith('lesson_plans/') ||
        typeof cloudinaryVersion !== 'number' || !Number.isInteger(cloudinaryVersion) ||
        typeof cloudinarySignature !== 'string'
    ) {
        return res.status(400).json({ error: 'יש למלא נושא, כיתה ופרטי קובץ תקינים' })
    }

    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי לשמור מערך שיעור' })
    const credentials = getCloudinaryCredentials()
    if (!credentials) {
        return res.status(503).json({ error: 'העלאת קבצים אינה מוגדרת בשרת' })
    }
    if (
        getPublicIdFromCloudinaryUrl(fileUrl, credentials.cloudName) !== publicId ||
        !isValidUploadSignature(publicId, cloudinaryVersion, cloudinarySignature, credentials.apiSecret)
    ) {
        return res.status(400).json({ error: 'פרטי הקובץ אינם חתומים על ידי Cloudinary' })
    }

    try {
        const result = await sql`
            WITH uploader AS (
                SELECT user_id, user_name FROM users WHERE user_id = ${req.user.user_id}
            ), inserted AS (
                INSERT INTO lesson_plans (
                    subject, class_name, file_url, file_name, file_type, public_id, uploaded_by, uploaded_by_name
                )
                SELECT ${subject.trim()}, ${className}, ${fileUrl}, ${fileName.trim()},
                       ${fileType.toLowerCase()}, ${publicId}, uploader.user_id, uploader.user_name
                FROM uploader
                RETURNING id, subject, class_name, file_url, file_name, file_type,
                          uploaded_by_name, uploaded_at
            )
            SELECT inserted.id, inserted.subject, inserted.class_name, inserted.file_url,
                   inserted.file_name, inserted.file_type, inserted.uploaded_at,
                   inserted.uploaded_by_name AS uploaded_by, true AS can_delete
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

router.delete('/:id', async (req: AuthRequest, res: Response) => {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי למחוק מערך שיעור' })

    try {
        const lessonPlans = await sql`
            SELECT id, file_url, public_id, uploaded_by
            FROM lesson_plans
            WHERE id = ${req.params.id}
        `
        const lessonPlan = lessonPlans[0]
        if (!lessonPlan) return res.status(404).json({ error: 'מערך השיעור לא נמצא' })

        const canDeleteAny = req.user.role === 'admin' || req.user.role === 'superuser'
        if (!canDeleteAny && lessonPlan.uploaded_by !== req.user.user_id) {
            return res.status(403).json({ error: 'אין הרשאה למחוק מערך שיעור זה' })
        }

        const credentials = getCloudinaryCredentials()
        if (!credentials) {
            return res.status(503).json({ error: 'מחיקת קבצים אינה מוגדרת בשרת' })
        }

        const publicId = lessonPlan.public_id || getPublicIdFromCloudinaryUrl(lessonPlan.file_url, credentials.cloudName)
        if (!publicId || !publicId.startsWith('lesson_plans/')) {
            return res.status(400).json({ error: 'לא ניתן לזהות את הקובץ ב-Cloudinary' })
        }

        let cloudinaryResult: { result?: string }
        try {
            cloudinaryResult = await cloudinary.uploader.destroy(publicId, {
                resource_type: 'raw',
                invalidate: true
            })
        } catch (error) {
            console.error('Cloudinary deletion request failed:', error)
            return res.status(502).json({ error: 'מחיקת הקובץ מ-Cloudinary נכשלה' })
        }
        if (cloudinaryResult.result !== 'ok' && cloudinaryResult.result !== 'not found') {
            console.error('Cloudinary returned an unsuccessful lesson plan deletion result', cloudinaryResult.result)
            return res.status(502).json({ error: 'מחיקת הקובץ מ-Cloudinary נכשלה' })
        }

        const deleted = await sql`DELETE FROM lesson_plans WHERE id = ${req.params.id} RETURNING id`
        if (deleted.length === 0) return res.status(404).json({ error: 'מערך השיעור לא נמצא' })
        return res.json({ message: 'מערך השיעור נמחק בהצלחה' })
    } catch (error) {
        console.error('Error deleting lesson plan:', error)
        return res.status(500).json({ error: 'מחיקת מערך השיעור נכשלה' })
    }
})

export default router
