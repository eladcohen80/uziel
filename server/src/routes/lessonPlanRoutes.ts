import { Router, Response } from 'express'
import { randomUUID, timingSafeEqual } from 'node:crypto'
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

router.get('/:id/download', async (req: AuthRequest, res: Response) => {
    const publicId = typeof req.query.publicId === 'string' ? req.query.publicId : ''
    if (!publicId.startsWith('lesson_plans/')) {
        return res.status(400).json({ error: 'פרטי הקובץ אינם תקינים' })
    }

    try {
        const credentials = getCloudinaryCredentials()
        if (!credentials) return res.status(503).json({ error: 'אחסון הקבצים אינו מוגדר בשרת' })

        const rows = await sql`
            SELECT id, plan_id, file_url, file_name, file_type, public_id
            FROM lesson_plans
            WHERE id = ${req.params.id} OR plan_id = ${req.params.id}
        `
        const row = rows.find(item =>
            (item.public_id || getPublicIdFromCloudinaryUrl(item.file_url, credentials.cloudName)) === publicId
        )
        if (!row) return res.status(404).json({ error: 'הקובץ לא נמצא' })

        if (getPublicIdFromCloudinaryUrl(row.file_url, credentials.cloudName) !== publicId) {
            console.error('Invalid stored lesson plan file URL')
            return res.status(502).json({ error: 'כתובת הקובץ השמורה אינה תקינה' })
        }

        let sourceResponse = await fetch(row.file_url, { redirect: 'error' })
        if (!sourceResponse.ok) {
            const sourceUrl = cloudinary.url(publicId, {
                resource_type: 'raw',
                type: 'upload',
                secure: true,
                sign_url: true
            })
            sourceResponse = await fetch(sourceUrl, { redirect: 'error' })
        }
        if (!sourceResponse.ok) {
            console.error('Cloudinary refused lesson plan download:', sourceResponse.status)
            const error = sourceResponse.status === 401 || sourceResponse.status === 403
                ? 'Cloudinary דחה את הגישה לקובץ. יש לבדוק הרשאות והגדרות מסירת PDF/ZIP בחשבון Cloudinary.'
                : `לא ניתן להוריד את הקובץ מ-Cloudinary (שגיאה ${sourceResponse.status})`
            return res.status(502).json({ error })
        }

        const bytes = Buffer.from(await sourceResponse.arrayBuffer())
        res.setHeader('Content-Type', row.file_type === 'pdf'
            ? 'application/pdf'
            : sourceResponse.headers.get('content-type') || 'application/octet-stream')
        res.setHeader('Content-Length', bytes.length)
        res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(row.file_name)}`)
        res.setHeader('Cache-Control', 'private, max-age=3600')
        return res.send(bytes)
    } catch (error) {
        console.error('Failed to download lesson plan file:', error)
        return res.status(502).json({ error: 'הורדת הקובץ מאחסון הקבצים נכשלה' })
    }
})

router.get('/', async (req: AuthRequest, res: Response) => {
    try {
        const canDeleteAny = req.user?.role === 'admin' || req.user?.role === 'superuser'
        const credentials = getCloudinaryCredentials()
        const lessonPlans = await sql`
            SELECT COALESCE(lp.plan_id, lp.id) AS id, lp.subject, lp.class_name,
                   lp.file_url, lp.file_name, lp.file_type, lp.public_id,
                   lp.uploaded_at, lp.uploaded_by_name AS uploaded_by,
                   (lp.uploaded_by = ${req.user?.user_id} OR ${canDeleteAny}) AS can_delete
            FROM lesson_plans lp
            ORDER BY lp.uploaded_at DESC
        `
        const grouped = new Map<string, any>()
        for (const row of lessonPlans) {
            const publicId = row.public_id ||
                (credentials ? getPublicIdFromCloudinaryUrl(row.file_url, credentials.cloudName) : null)
            const existing = grouped.get(row.id)
            if (existing) {
                existing.files.push({
                    file_url: row.file_url,
                    file_name: row.file_name,
                    file_type: row.file_type,
                    public_id: publicId
                })
                continue
            }
            grouped.set(row.id, {
                id: row.id,
                subject: row.subject,
                class_name: row.class_name,
                files: [{
                    file_url: row.file_url,
                    file_name: row.file_name,
                    file_type: row.file_type,
                    public_id: publicId
                }],
                can_delete: row.can_delete,
                uploaded_by: row.uploaded_by,
                uploaded_at: row.uploaded_at
            })
        }
        return res.json(Array.from(grouped.values()))
    } catch (error) {
        console.error('Error fetching lesson plans:', error)
        return res.status(500).json({ error: 'טעינת מערכי השיעור נכשלה' })
    }
})

router.post('/', async (req: AuthRequest, res: Response) => {
    const { subject, className } = req.body ?? {}
    const submittedFiles = Array.isArray(req.body?.files)
        ? req.body.files
        : req.body
            ? [{
                fileUrl: req.body.fileUrl,
                fileName: req.body.fileName,
                fileType: req.body.fileType,
                publicId: req.body.publicId,
                cloudinaryVersion: req.body.cloudinaryVersion,
                cloudinarySignature: req.body.cloudinarySignature
            }]
            : []
    if (
        typeof subject !== 'string' || !subject.trim() || subject.trim().length > 200 ||
        !isValidClass(className) ||
        submittedFiles.length === 0 ||
        submittedFiles.some((file: any) =>
            typeof file?.fileUrl !== 'string' ||
            typeof file?.fileName !== 'string' || !file.fileName.trim() ||
            typeof file?.fileType !== 'string' || !allowedFileTypes.includes(file.fileType.toLowerCase()) ||
            typeof file?.publicId !== 'string' || !file.publicId.startsWith('lesson_plans/') ||
            typeof file?.cloudinaryVersion !== 'number' || !Number.isInteger(file.cloudinaryVersion) ||
            typeof file?.cloudinarySignature !== 'string'
        )
    ) {
        return res.status(400).json({ error: 'יש למלא נושא, כיתה ופרטי קובץ תקינים' })
    }

    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי לשמור מערך שיעור' })
    const credentials = getCloudinaryCredentials()
    if (!credentials) {
        return res.status(503).json({ error: 'העלאת קבצים אינה מוגדרת בשרת' })
    }
    for (const file of submittedFiles) {
        if (
            getPublicIdFromCloudinaryUrl(file.fileUrl, credentials.cloudName) !== file.publicId ||
            !isValidUploadSignature(file.publicId, file.cloudinaryVersion, file.cloudinarySignature, credentials.apiSecret)
        ) {
            return res.status(400).json({ error: 'פרטי הקובץ אינם חתומים על ידי Cloudinary' })
        }
    }

    try {
        const uploader = await sql`
            SELECT user_id, user_name FROM users WHERE user_id = ${req.user.user_id}
        `
        if (uploader.length === 0) {
            return res.status(401).json({ error: 'המשתמש אינו קיים' })
        }
        const planId = randomUUID()
        const inserted: any[] = []
        for (const file of submittedFiles) {
            const result = await sql`
                INSERT INTO lesson_plans (
                    plan_id, subject, class_name, file_url, file_name, file_type, public_id,
                    uploaded_by, uploaded_by_name
                )
                VALUES (
                    ${planId}, ${subject.trim()}, ${className}, ${file.fileUrl}, ${file.fileName.trim()},
                    ${file.fileType.toLowerCase()}, ${file.publicId}, ${uploader[0].user_id}, ${uploader[0].user_name}
                )
                RETURNING id, subject, class_name, file_url, file_name, file_type, public_id, uploaded_at, uploaded_by_name
            `
            inserted.push(result[0])
        }
        if (inserted.length === 0) {
            return res.status(500).json({ error: 'שמירת מערך השיעור נכשלה' })
        }
        return res.status(201).json({
            id: planId,
            subject: inserted[0].subject,
            class_name: inserted[0].class_name,
            files: inserted.map(file => ({
                file_url: file.file_url,
                file_name: file.file_name,
                file_type: file.file_type,
                public_id: file.public_id
            })),
            can_delete: true,
            uploaded_by: inserted[0].uploaded_by_name,
            uploaded_at: inserted[0].uploaded_at
        })
    } catch (error) {
        console.error('Error saving lesson plan:', error)
        return res.status(500).json({ error: 'שמירת מערך השיעור נכשלה' })
    }
})

router.post('/:id/files', async (req: AuthRequest, res: Response) => {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי להוסיף קובץ' })

    const file = req.body ?? {}
    if (
        typeof file.fileUrl !== 'string' ||
        typeof file.fileName !== 'string' || !file.fileName.trim() ||
        typeof file.fileType !== 'string' || !allowedFileTypes.includes(file.fileType.toLowerCase()) ||
        typeof file.publicId !== 'string' || !file.publicId.startsWith('lesson_plans/') ||
        typeof file.cloudinaryVersion !== 'number' || !Number.isInteger(file.cloudinaryVersion) ||
        typeof file.cloudinarySignature !== 'string'
    ) {
        return res.status(400).json({ error: 'פרטי הקובץ אינם תקינים' })
    }

    try {
        const lessonPlans = await sql`
            SELECT id, plan_id, subject, class_name, uploaded_by
            FROM lesson_plans
            WHERE id = ${req.params.id} OR plan_id = ${req.params.id}
            LIMIT 1
        `
        if (lessonPlans.length === 0) return res.status(404).json({ error: 'מערך השיעור לא נמצא' })

        const canDeleteAny = req.user.role === 'admin' || req.user.role === 'superuser'
        if (!canDeleteAny && lessonPlans[0].uploaded_by !== req.user.user_id) {
            return res.status(403).json({ error: 'אין הרשאה להוסיף קובץ למערך זה' })
        }

        const credentials = getCloudinaryCredentials()
        if (!credentials) {
            return res.status(503).json({ error: 'העלאת קבצים אינה מוגדרת בשרת' })
        }
        if (
            getPublicIdFromCloudinaryUrl(file.fileUrl, credentials.cloudName) !== file.publicId ||
            !isValidUploadSignature(file.publicId, file.cloudinaryVersion, file.cloudinarySignature, credentials.apiSecret)
        ) {
            return res.status(400).json({ error: 'פרטי הקובץ אינם חתומים על ידי Cloudinary' })
        }

        const uploader = await sql`
            SELECT user_id, user_name FROM users WHERE user_id = ${req.user.user_id}
        `
        if (uploader.length === 0) {
            return res.status(401).json({ error: 'המשתמש אינו קיים' })
        }

        const plan = lessonPlans[0]
        const planId = plan.plan_id || plan.id
        const inserted = await sql`
            INSERT INTO lesson_plans (
                plan_id, subject, class_name, file_url, file_name, file_type, public_id,
                uploaded_by, uploaded_by_name
            )
            VALUES (
                ${planId}, ${plan.subject}, ${plan.class_name}, ${file.fileUrl}, ${file.fileName.trim()},
                ${file.fileType.toLowerCase()}, ${file.publicId}, ${uploader[0].user_id}, ${uploader[0].user_name}
            )
            RETURNING file_url, file_name, file_type, public_id
        `
        return res.status(201).json({
            file_url: inserted[0].file_url,
            file_name: inserted[0].file_name,
            file_type: inserted[0].file_type,
            public_id: inserted[0].public_id
        })
    } catch (error) {
        console.error('Error adding lesson plan file:', error)
        return res.status(500).json({ error: 'הוספת הקובץ נכשלה' })
    }
})

router.delete('/:id/files', async (req: AuthRequest, res: Response) => {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי למחוק קובץ' })

    const publicId = req.body?.publicId
    if (typeof publicId !== 'string' || !publicId.startsWith('lesson_plans/')) {
        return res.status(400).json({ error: 'פרטי הקובץ אינם תקינים' })
    }

    try {
        const lessonPlans = await sql`
            SELECT id, plan_id, file_url, public_id, uploaded_by
            FROM lesson_plans
            WHERE id = ${req.params.id} OR plan_id = ${req.params.id}
        `
        if (lessonPlans.length === 0) return res.status(404).json({ error: 'מערך השיעור לא נמצא' })

        const canDeleteAny = req.user.role === 'admin' || req.user.role === 'superuser'
        if (!canDeleteAny && lessonPlans.some((plan: any) => plan.uploaded_by !== req.user?.user_id)) {
            return res.status(403).json({ error: 'אין הרשאה למחוק קובץ זה' })
        }

        const credentials = getCloudinaryCredentials()
        if (!credentials) {
            return res.status(503).json({ error: 'מחיקת קבצים אינה מוגדרת בשרת' })
        }

        const fileRow = lessonPlans.find((plan: any) =>
            plan.public_id === publicId ||
            (!plan.public_id && getPublicIdFromCloudinaryUrl(plan.file_url, credentials.cloudName) === publicId)
        )
        if (!fileRow) return res.status(404).json({ error: 'הקובץ לא נמצא במערך השיעור' })

        const resolvedPublicId = fileRow.public_id ||
            getPublicIdFromCloudinaryUrl(fileRow.file_url, credentials.cloudName)
        if (!resolvedPublicId || !resolvedPublicId.startsWith('lesson_plans/')) {
            return res.status(400).json({ error: 'לא ניתן לזהות את הקובץ ב-Cloudinary' })
        }

        let cloudinaryResult: { result?: string }
        try {
            cloudinaryResult = await cloudinary.uploader.destroy(resolvedPublicId, {
                resource_type: 'raw',
                invalidate: true
            })
        } catch (error) {
            console.error('Cloudinary deletion request failed:', error)
            return res.status(502).json({ error: 'מחיקת הקובץ מ-Cloudinary נכשלה' })
        }
        if (cloudinaryResult.result !== 'ok' && cloudinaryResult.result !== 'not found') {
            console.error('Cloudinary returned an unsuccessful lesson plan file deletion result', cloudinaryResult.result)
            return res.status(502).json({ error: 'מחיקת הקובץ מ-Cloudinary נכשלה' })
        }

        const deleted = await sql`DELETE FROM lesson_plans WHERE id = ${fileRow.id} RETURNING id`
        if (deleted.length === 0) return res.status(404).json({ error: 'הקובץ לא נמצא במערך השיעור' })
        return res.json({ message: 'הקובץ נמחק בהצלחה' })
    } catch (error) {
        console.error('Error deleting lesson plan file:', error)
        return res.status(500).json({ error: 'מחיקת הקובץ נכשלה' })
    }
})

router.delete('/:id', async (req: AuthRequest, res: Response) => {
    if (!req.user) return res.status(401).json({ error: 'יש להתחבר כדי למחוק מערך שיעור' })

    try {
        const lessonPlans = await sql`
            SELECT id, plan_id, file_url, public_id, uploaded_by
            FROM lesson_plans
            WHERE id = ${req.params.id} OR plan_id = ${req.params.id}
        `
        if (lessonPlans.length === 0) return res.status(404).json({ error: 'מערך השיעור לא נמצא' })
        const planId = lessonPlans[0].plan_id || lessonPlans[0].id

        const canDeleteAny = req.user.role === 'admin' || req.user.role === 'superuser'
        if (!canDeleteAny && lessonPlans.some((plan: any) => plan.uploaded_by !== req.user?.user_id)) {
            return res.status(403).json({ error: 'אין הרשאה למחוק מערך שיעור זה' })
        }

        const credentials = getCloudinaryCredentials()
        if (!credentials) {
            return res.status(503).json({ error: 'מחיקת קבצים אינה מוגדרת בשרת' })
        }

        for (const lessonPlan of lessonPlans) {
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
        }

        const deleted = await sql`
            DELETE FROM lesson_plans
            WHERE id = ${req.params.id} OR plan_id = ${planId}
            RETURNING id
        `
        if (deleted.length === 0) return res.status(404).json({ error: 'מערך השיעור לא נמצא' })
        return res.json({ message: 'מערך השיעור נמחק בהצלחה' })
    } catch (error) {
        console.error('Error deleting lesson plan:', error)
        return res.status(500).json({ error: 'מחיקת מערך השיעור נכשלה' })
    }
})

export default router
