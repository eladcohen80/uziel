import { Response } from 'express'
import sql from '../db'
import { AuthRequest } from '../middleware/authMiddleware'
import { classSuffix, classToStartYear, isValidClass } from '../utils/grades'
import { getCloudinaryCredentials } from '../utils/cloudinary'

// null = admin/superuser (ללא הגבלה); מחרוזת = הכיתה היחידה המותרת; undefined = אין גישה
function allowedClass(req: AuthRequest): string | null | undefined {
    if (req.user?.role === 'admin' || req.user?.role === 'superuser') return null
    return req.user?.grade ?? undefined
}

function forbidNoClass(res: Response) {
    return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
}

function isCloudinaryAvatarUrl(value: unknown, cloudName: string): value is string {
    if (typeof value !== 'string' || value.length > 2048) return false

    try {
        const url = new URL(value)
        return url.protocol === 'https:' &&
            url.hostname === 'res.cloudinary.com' &&
            url.port === '' &&
            url.username === '' &&
            url.password === '' &&
            url.pathname.split('/')[1] === cloudName &&
            url.pathname.startsWith(`/${cloudName}/image/upload/`)
    } catch {
        return false
    }
}

export const getPupils = async (req: AuthRequest, res: Response) => {
    const cls = allowedClass(req)
    if (cls === undefined) return forbidNoClass(res)
    try {
        const pupils = cls === null
            ? await sql`SELECT * FROM pupils_view`
            : await sql`SELECT * FROM pupils_view WHERE class_name = ${cls}`
        res.json(pupils)
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch pupils' })
    }
}

export const getPupilById = async (req: AuthRequest, res: Response) => {
    const { id } = req.params
    const cls = allowedClass(req)
    if (cls === undefined) return forbidNoClass(res)
    try {
        const pupil = cls === null
            ? await sql`SELECT * FROM pupils_view WHERE id = ${id}`
            : await sql`SELECT * FROM pupils_view WHERE id = ${id} AND class_name = ${cls}`
        if (pupil.length === 0) {
            return res.status(404).json({ error: 'Pupil not found' })
        }
        res.json(pupil[0])
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch pupil' })
    }
}

export const createPupil = async (req: AuthRequest, res: Response) => {
    const cls = allowedClass(req)
    if (cls === undefined) return forbidNoClass(res)
    const { name, Integration, Diagnosis, Educationalresponse, Emotionalresponse, Otherresponse, Notes } = req.body
    // משתמש רגיל יכול ליצור תלמידים רק בכיתה שלו
    const className = cls === null ? req.body.className : cls
    if (!isValidClass(className)) return res.status(400).json({ error: 'Invalid class' })
    const startYearGrade1 = classToStartYear(className, req.body.startYearGrade1)
    if (startYearGrade1 === null) return res.status(400).json({ error: 'Start year required for this class' })
    const avatarUrl = req.body?.avatar_url ?? null
    if (avatarUrl !== null) {
        const credentials = getCloudinaryCredentials()
        if (!credentials) {
            return res.status(503).json({ error: 'העלאת תמונות אינה מוגדרת בשרת' })
        }
        if (!isCloudinaryAvatarUrl(avatarUrl, credentials.cloudName)) {
            return res.status(400).json({ error: 'Avatar URL must be a Cloudinary image URL' })
        }
    }
    try {
        const newPupil = await sql`
            WITH created AS (
                INSERT INTO pupils (name, startYearGrade1, class_suffix, Integration, Diagnosis, Educationalresponse, Emotionalresponse, Otherresponse, Notes, avatar_url)
                VALUES (${name}, ${startYearGrade1}, ${classSuffix(className)}, ${Integration}, ${Diagnosis}, ${Educationalresponse}, ${Emotionalresponse}, ${Otherresponse}, ${Notes}, ${avatarUrl})
                RETURNING *
            ), logged AS (
                INSERT INTO pupil_update_activity (user_id, pupil_id, action, changed_fields)
                SELECT ${req.user!.user_id}, id, 'created',
                    ARRAY['name', 'class', 'Integration', 'Diagnosis', 'Educationalresponse', 'Emotionalresponse', 'Otherresponse', 'Notes']::text[]
                FROM created
                RETURNING pupil_id
            )
            SELECT created.* FROM created
            JOIN logged ON logged.pupil_id = created.id
        `
        res.status(201).json(newPupil[0])
    } catch (error) {
        res.status(500).json({ error: 'Failed to create pupil' })
    }
}

export const updatePupil = async (req: AuthRequest, res: Response) => {
    const { id } = req.params
    const cls = allowedClass(req)
    if (cls === undefined) return forbidNoClass(res)
    const { name, Integration, Diagnosis, Educationalresponse, Emotionalresponse, Otherresponse, Notes } = req.body
    const className = cls === null ? req.body.className : cls
    if (!isValidClass(className)) return res.status(400).json({ error: 'Invalid class' })
    const startYearGrade1 = classToStartYear(className, req.body.startYearGrade1)
    if (startYearGrade1 === null) return res.status(400).json({ error: 'Start year required for this class' })
    try {
        const updatedPupil = await sql`
            WITH existing AS (
                SELECT p.* FROM pupils p
                WHERE p.id = ${id} AND (${cls}::text IS NULL OR p.id IN (SELECT id FROM pupils_view WHERE class_name = ${cls}::text))
                FOR UPDATE
            ), updated AS (
                UPDATE pupils p
                SET name = ${name}, startYearGrade1 = ${startYearGrade1}, class_suffix = ${classSuffix(className)}, Integration = ${Integration}, Diagnosis = ${Diagnosis}, Educationalresponse = ${Educationalresponse}, Emotionalresponse = ${Emotionalresponse}, Otherresponse = ${Otherresponse}, Notes = ${Notes}
                FROM existing
                WHERE p.id = existing.id
                RETURNING p.*
            ), changed AS (
                SELECT updated.id, ARRAY_REMOVE(ARRAY[
                    CASE WHEN existing.name IS DISTINCT FROM updated.name THEN 'name' END,
                    CASE WHEN existing.startyeargrade1 IS DISTINCT FROM updated.startyeargrade1 OR existing.class_suffix IS DISTINCT FROM updated.class_suffix THEN 'class' END,
                    CASE WHEN existing.integration IS DISTINCT FROM updated.integration THEN 'Integration' END,
                    CASE WHEN existing.diagnosis IS DISTINCT FROM updated.diagnosis THEN 'Diagnosis' END,
                    CASE WHEN existing.educationalresponse IS DISTINCT FROM updated.educationalresponse THEN 'Educationalresponse' END,
                    CASE WHEN existing.emotionalresponse IS DISTINCT FROM updated.emotionalresponse THEN 'Emotionalresponse' END,
                    CASE WHEN existing.otherresponse IS DISTINCT FROM updated.otherresponse THEN 'Otherresponse' END,
                    CASE WHEN existing.notes IS DISTINCT FROM updated.notes THEN 'Notes' END
                ]::text[], NULL) AS changed_fields
                FROM updated JOIN existing ON existing.id = updated.id
            ), logged AS (
                INSERT INTO pupil_update_activity (user_id, pupil_id, action, changed_fields)
                SELECT ${req.user!.user_id}, id, 'updated', changed_fields FROM changed
                RETURNING pupil_id
            )
            SELECT updated.* FROM updated
            JOIN logged ON logged.pupil_id = updated.id
        `
        if (updatedPupil.length === 0) {
            return res.status(404).json({ error: 'Pupil not found' })
        }
        res.json(updatedPupil[0])
    } catch (error) {
        res.status(500).json({ error: 'Failed to update pupil' })
    }
}

export const updatePupilAvatar = async (req: AuthRequest, res: Response) => {
    const { id } = req.params
    const cls = allowedClass(req)
    if (cls === undefined) return forbidNoClass(res)

    const credentials = getCloudinaryCredentials()
    if (!credentials) {
        return res.status(503).json({ error: 'העלאת תמונות אינה מוגדרת בשרת' })
    }

    const avatarUrl = req.body?.avatar_url
    if (!isCloudinaryAvatarUrl(avatarUrl, credentials.cloudName)) {
        return res.status(400).json({ error: 'Avatar URL must be a Cloudinary image URL' })
    }

    try {
        const updatedPupil = await sql`
            UPDATE pupils
            SET avatar_url = ${avatarUrl}
            WHERE id = ${id} AND (${cls}::text IS NULL OR id IN (SELECT id FROM pupils_view WHERE class_name = ${cls}::text))
            RETURNING id, avatar_url
        `
        if (updatedPupil.length === 0) {
            return res.status(404).json({ error: 'Pupil not found' })
        }
        return res.json(updatedPupil[0])
    } catch (error) {
        console.error('Failed to update pupil avatar', error)
        return res.status(500).json({ error: 'Failed to update pupil avatar' })
    }
}

export const deletePupil = async (req: AuthRequest, res: Response) => {
    const { id } = req.params
    const cls = allowedClass(req)
    if (cls === undefined) return forbidNoClass(res)
    try {
        const deletedPupil = await sql`
            DELETE FROM pupils
            WHERE id = ${id} AND (${cls}::text IS NULL OR id IN (SELECT id FROM pupils_view WHERE class_name = ${cls}::text))
            RETURNING *
        `
        if (deletedPupil.length === 0) {
            return res.status(404).json({ error: 'Pupil not found' })
        }
        res.json({ message: 'Pupil deleted successfully' })
    } catch (error) {
        res.status(500).json({ error: 'Failed to delete pupil' })
    }
}
