import { createHash, randomBytes } from 'node:crypto'
import { Request, Response } from 'express'
import sql from '../db'
import { AuthRequest } from '../middleware/authMiddleware'
import { consentFields, validConsentData } from './consentController'
import { cleanReferralData, validReferralData } from './referralValidation'

const formType = 'psychological-intervention'
const referralType = 'therapy-referral'
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const tokenPattern = /^[A-Za-z0-9_-]{43}$/

function allowedClass(req: AuthRequest): string | null | undefined {
    if (req.user?.role === 'admin' || req.user?.role === 'superuser') return null
    return req.user?.grade ?? undefined
}

function tokenHash(token: string) {
    return createHash('sha256').update(token).digest('hex')
}

function invalidLink(res: Response) {
    return res.status(410).json({ error: 'הקישור אינו תקף, פג תוקפו או שכבר נעשה בו שימוש. יש לפנות לצוות בית הספר לבירור.' })
}

export async function createFormLink(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { pupil_id, form_type } = req.body ?? {}
    if (typeof pupil_id !== 'string' || !uuid.test(pupil_id) || ![formType, referralType].includes(form_type)) {
        return res.status(400).json({ error: 'יש לבחור תלמיד וטופס תקינים' })
    }
    const token = randomBytes(32).toString('base64url')
    try {
        const rows = await sql`INSERT INTO form_links
            (token_hash, form_type, pupil_id, pupil_name, class_name, created_by, expires_at)
            SELECT ${tokenHash(token)}, ${form_type}, id, name, class_name, ${req.user!.user_id}, now() + interval '7 days'
            FROM pupils_view
            WHERE id = ${pupil_id} AND (${cls}::text IS NULL OR class_name = ${cls}::text)
            RETURNING id, form_type, pupil_id, created_at, expires_at, used_at, revoked_at, 'pending' AS status`
        if (!rows.length) return res.status(404).json({ error: 'התלמיד לא נמצא' })
        res.setHeader('Cache-Control', 'no-store')
        return res.status(201).json({ ...rows[0], token })
    } catch (error) {
        console.error('Failed to create form link', error)
        return res.status(500).json({ error: 'שגיאה ביצירת הקישור' })
    }
}

export async function getPupilFormLinks(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { pupilId } = req.params
    if (typeof pupilId !== 'string' || !uuid.test(pupilId)) return res.status(400).json({ error: 'מזהה תלמיד לא תקין' })
    try {
        const rows = await sql`SELECT l.id, l.form_type, l.pupil_id, l.created_at, l.expires_at, l.used_at, l.revoked_at,
            CASE WHEN l.used_at IS NOT NULL THEN 'used'
                WHEN l.revoked_at IS NOT NULL THEN 'revoked'
                WHEN l.expires_at <= now() THEN 'expired'
                ELSE 'pending' END AS status
            FROM form_links l JOIN pupils_view p ON p.id = l.pupil_id
            WHERE l.pupil_id = ${pupilId} AND (${cls}::text IS NULL OR p.class_name = ${cls}::text)
            ORDER BY l.created_at DESC`
        res.setHeader('Cache-Control', 'no-store')
        return res.json(rows)
    } catch (error) {
        console.error('Failed to fetch form links', error)
        return res.status(500).json({ error: 'שגיאה בטעינת הקישורים' })
    }
}

export async function revokeFormLink(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { id } = req.params
    if (typeof id !== 'string' || !uuid.test(id)) return res.status(400).json({ error: 'מזהה קישור לא תקין' })
    try {
        const rows = await sql`UPDATE form_links SET revoked_at = now()
            WHERE id = ${id} AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
            AND (${cls}::text IS NULL OR pupil_id IN (SELECT id FROM pupils_view WHERE class_name = ${cls}::text))
            RETURNING id`
        if (!rows.length) return res.status(404).json({ error: 'הקישור אינו פעיל או לא נמצא' })
        return res.json({ message: 'הקישור בוטל' })
    } catch (error) {
        console.error('Failed to revoke form link', error)
        return res.status(500).json({ error: 'שגיאה בביטול הקישור' })
    }
}

export async function openPublicForm(req: Request, res: Response) {
    const token = req.body?.token
    if (typeof token !== 'string' || !tokenPattern.test(token)) return invalidLink(res)
    try {
        const rows = await sql`SELECT form_type, pupil_name, class_name FROM form_links
            WHERE token_hash = ${tokenHash(token)} AND form_type IN ('psychological-intervention', 'therapy-referral')
            AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`
        if (!rows.length) return invalidLink(res)
        return res.json(rows[0])
    } catch (error) {
        console.error('Failed to open public form', error)
        return res.status(500).json({ error: 'שגיאה בטעינת הטופס. נסו שוב מאוחר יותר.' })
    }
}

export async function submitPublicForm(req: Request, res: Response) {
    const { token, data, form_type: requestedType = formType } = req.body ?? {}
    if (typeof token !== 'string' || !tokenPattern.test(token)) return invalidLink(res)
    let clean: object
    if (requestedType === formType && validConsentData(data)) {
        clean = Object.fromEntries(consentFields.map(key => [key, data[key]]))
    } else if (requestedType === referralType && validReferralData(data)) {
        clean = cleanReferralData(data)
    } else {
        return res.status(400).json({ error: 'יש למלא פרטים תקינים ולצרף חתימות כנדרש בטופס' })
    }
    try {
        // The link is consumed and the answer inserted in one statement, including under concurrent submissions.
        const rows = await sql`WITH consumed AS (
            UPDATE form_links SET used_at = now()
            WHERE token_hash = ${tokenHash(token)} AND form_type = ${requestedType}
                AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()
                AND pupil_name = ${data.pupilName} AND class_name = ${data.className}
            RETURNING pupil_id
        )
        INSERT INTO consent_forms (pupil_id, data, form_type)
        SELECT pupil_id, ${JSON.stringify(clean)}::jsonb, ${requestedType} FROM consumed
        RETURNING id`
        if (!rows.length) return invalidLink(res)
        return res.status(201).json({ message: 'הטופס נשלח בהצלחה' })
    } catch (error) {
        console.error('Failed to submit public form', error)
        return res.status(500).json({ error: 'שגיאה בשליחת הטופס. נסו שוב.' })
    }
}
