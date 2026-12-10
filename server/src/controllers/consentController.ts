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
    const validDate = (value: string) => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
        const parsed = new Date(`${value}T00:00:00.000Z`)
        return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
    }
    if (!validDate(d.date) || !validDate(d.birthDate)) return false
    const signature = (s: string) => {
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
    if (!signature(d.motherSignature) || !signature(d.fatherSignature)) return false
    if (Boolean(d.motherName.trim()) !== Boolean(d.motherSignature) ||
        Boolean(d.fatherName.trim()) !== Boolean(d.fatherSignature)) return false
    return Boolean(d.motherSignature || d.fatherSignature)
}

export async function getPupilConsents(req: AuthRequest, res: Response) {
    const cls = allowedClass(req)
    if (cls === undefined) return res.status(403).json({ error: 'המשתמש אינו משויך לכיתה' })
    const { pupilId } = req.params
    if (typeof pupilId !== 'string' || !uuid.test(pupilId)) return res.status(400).json({ error: 'מזהה תלמיד לא תקין' })
    try {
        const rows = await sql`SELECT c.id, c.pupil_id, c.created_at, c.data->>'date' AS date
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
        const rows = await sql`SELECT c.id, c.pupil_id, c.created_at, c.data FROM consent_forms c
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

