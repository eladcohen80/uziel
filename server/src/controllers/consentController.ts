import { Response } from 'express'
import sql from '../db'
import { AuthRequest } from '../middleware/authMiddleware'
import { PNG } from 'pngjs'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const consentFields = ['date', 'pupilName', 'identityNumber', 'birthDate', 'parentNames', 'address',
    'className', 'school', 'educator', 'psychologist', 'familyStatus', 'familyStatusOther',
    'motherName', 'fatherName', 'motherSignature', 'fatherSignature'] as const
type Field = typeof consentFields[number]
type ConsentData = Record<Field, string>

export function validSignature(s: string) {
    if (!s) return true
    if (s.length > 350000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(s)) return false
    const bytes = Buffer.from(s.slice('data:image/png;base64,'.length), 'base64')
    if (bytes.length < 33 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
        bytes.readUInt32BE(8) !== 13 || bytes[28] !== 0 ||
        bytes.toString('ascii', 12, 16) !== 'IHDR' ||
        bytes.readUInt32BE(16) !== 480 || bytes.readUInt32BE(20) !== 140) return false
    try {
        const image = PNG.sync.read(bytes)
        for (let i = 0; i < image.data.length; i += 4) {
            if (image.data[i + 3] > 0 && (image.data[i] < 245 || image.data[i + 1] < 245 || image.data[i + 2] < 245)) return true
        }
        return false
    } catch {
        return false
    }
}

export function validDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
    const parsed = new Date(`${value}T00:00:00.000Z`)
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

function allowedClass(req: AuthRequest): string | null | undefined {
    if (req.user?.role === 'admin' || req.user?.role === 'superuser') return null
    return req.user?.grade ?? undefined
}

export function validConsentData(value: unknown): value is ConsentData {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const data = value as Record<string, unknown>
    if (!consentFields.every(key => typeof data[key] === 'string')) return false
    const d = data as ConsentData
    const required: Field[] = ['date', 'pupilName', 'identityNumber', 'birthDate', 'parentNames',
        'address', 'className', 'school', 'educator', 'psychologist', 'familyStatus']
    if (required.some(key => !d[key].trim() || d[key].length > 250)) return false
    if (!['נשואים', 'פרודים', 'גרושים', 'חד הורי', 'אחר'].includes(d.familyStatus)) return false
    if (d.familyStatus === 'אחר' && !d.familyStatusOther.trim()) return false
    if (d.familyStatusOther.length > 250 || d.motherName.length > 250 || d.fatherName.length > 250) return false
    if (!validDate(d.date) || !validDate(d.birthDate)) return false
    if (!validSignature(d.motherSignature) || !validSignature(d.fatherSignature)) return false
    if ((d.motherSignature && !d.motherName.trim()) ||
        (d.fatherSignature && !d.fatherName.trim())) return false
    return Boolean(d.motherSignature || d.fatherSignature)
}

export async function getPupilConsents(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { pupilId } = req.params
    if (typeof pupilId !== 'string' || !uuid.test(pupilId)) return res.status(400).json({ error: 'מזהה תלמיד לא תקין' })
    try {
        const rows = await sql`SELECT c.id, c.pupil_id, c.created_at, c.form_type, c.data->>'date' AS date,
            COALESCE(c.data->>'motherSignature', '') <> '' AS has_mother_signature,
            COALESCE(c.data->>'fatherSignature', '') <> '' AS has_father_signature,
            (c.form_type = 'therapy-referral' AND c.data->>'familyStatus' = 'גרושים') AS requires_both
            FROM consent_forms c JOIN pupils_view p ON p.id = c.pupil_id
            WHERE c.pupil_id = ${pupilId} AND (${cls}::text IS NULL OR p.class_name = ${cls}::text)
            ORDER BY c.created_at DESC`
        res.setHeader('Cache-Control', 'no-store')
        return res.json(rows)
    } catch (error) {
        console.error('Failed to fetch consent forms', error)
        return res.status(500).json({ error: 'שגיאה בטעינת הטפסים' })
    }
}

export async function getConsent(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { id } = req.params
    if (typeof id !== 'string' || !uuid.test(id)) return res.status(400).json({ error: 'מזהה טופס לא תקין' })
    try {
        const rows = await sql`SELECT c.id, c.pupil_id, c.created_at, c.form_type, c.data FROM consent_forms c
            JOIN pupils_view p ON p.id = c.pupil_id
            WHERE c.id = ${id} AND (${cls}::text IS NULL OR p.class_name = ${cls}::text)`
        if (!rows.length) return res.status(404).json({ error: 'הטופס לא נמצא' })
        res.setHeader('Cache-Control', 'no-store')
        return res.json(rows[0])
    } catch (error) {
        console.error('Failed to fetch consent form', error)
        return res.status(500).json({ error: 'שגיאה בטעינת הטופס' })
    }
}

export async function createSchoolReferral(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { pupil_id, data } = req.body ?? {}
    if (typeof pupil_id !== 'string' || !uuid.test(pupil_id) || !data || typeof data !== 'object' ||
        typeof data.date !== 'string' || !validDate(data.date) ||
        typeof data.otherBehavior !== 'string' || data.otherBehavior.length > 100 ||
        typeof data.signature !== 'string' || !validSignature(data.signature) ||
        !Array.isArray(data.personal) || data.personal.length !== 18 ||
        !Array.isArray(data.answers) || data.answers.length !== 26 ||
        !Array.isArray(data.ratings) || data.ratings.length !== 18 ||
        !Array.isArray(data.notes) || data.notes.length !== 18 ||
        !data.personal.every((value: unknown) => typeof value === 'string' && value.length <= 250) ||
        !data.answers.every((value: unknown) => typeof value === 'string' && value.length <= 2500) ||
        !data.notes.every((value: unknown) => typeof value === 'string' && value.length <= 250) ||
        !data.ratings.every((value: unknown) => typeof value === 'string' && ['', '1', '2', '3', '4', '5', '6', '7'].includes(value)) ||
        !['', 'ז', 'נ'].includes(data.personal[5]) ||
        !['', 'כן', 'לא'].includes(data.answers[11]) ||
        !['', 'רמת כיתה', 'מעל רמת כיתה', 'מתחת לרמת כיתה', 'משמעותית מתחת לרמת כיתה'].includes(data.answers[20]) ||
        [2, 4].some(index => data.personal[index] && !validDate(data.personal[index]))) {
        return res.status(400).json({ error: 'יש למלא פרטים תקינים בטופס' })
    }
    const clean = {
        date: data.date, personal: data.personal, answers: data.answers, ratings: data.ratings,
        notes: data.notes, otherBehavior: data.otherBehavior, signature: data.signature
    }
    try {
        const rows = await sql`INSERT INTO consent_forms (pupil_id, form_type, data)
            SELECT id, 'school-therapy-referral',
                ${JSON.stringify(clean)}::jsonb || jsonb_build_object('pupilName', name, 'className', class_name)
            FROM pupils_view
            WHERE id = ${pupil_id} AND (${cls}::text IS NULL OR class_name = ${cls}::text)
            RETURNING id`
        if (!rows.length) return res.status(404).json({ error: 'התלמיד לא נמצא' })
        return res.status(201).json({ id: rows[0].id })
    } catch (error) {
        console.error('Failed to save school referral', error)
        return res.status(500).json({ error: 'שגיאה בשמירת הטופס' })
    }
}

