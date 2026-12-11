import { validDate, validSignature } from './consentController'

export const referralFields = [
    'date', 'pupilName', 'className', 'firstName', 'lastName', 'identityNumber', 'birthDate',
    'birthCountry', 'address', 'fatherName', 'fatherPhone', 'motherName', 'motherPhone', 'school',
    'counselor', 'familyStatus', 'custody', 'visitation', 'relationship', 'referrer',
    'difficulty', 'awareness', 'cause', 'since', 'intensity', 'welfare', 'socialWorker',
    'committee', 'committeeRecommendations', 'youthWorker', 'youthWorkerReason',
    'peerRelations', 'friends', 'visitsHome', 'familyChanges', 'mood', 'behavior',
    'currentTreatment', 'pastAssessment', 'pastTreatment', 'medications', 'health',
    'treatmentType', 'treatmentFocus', 'guidanceFocus', 'expectations', 'motherSignature', 'fatherSignature'
] as const
export const familyFields = ['name', 'birthYear', 'gender', 'education', 'identity', 'employment', 'notes'] as const
type ReferralData = Record<typeof referralFields[number], string> & { family: Record<typeof familyFields[number], string>[] }

export function validReferralData(value: unknown): value is ReferralData {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const data = value as Record<string, unknown>
    if (!referralFields.every(key => typeof data[key] === 'string')) return false
    const d = data as ReferralData
    if (referralFields.some(key => !key.endsWith('Signature') && d[key].length > 2500)) return false
    if (!['date', 'pupilName', 'className', 'firstName', 'lastName', 'identityNumber', 'birthDate', 'school', 'familyStatus']
        .every(key => (data[key] as string).trim().length > 0 && (data[key] as string).length <= 250)) return false
    if (!validDate(d.date) || !validDate(d.birthDate)) return false
    if (!['נשואים', 'גרושים', 'פרודים', 'אחר'].includes(d.familyStatus)) return false
    if (!Array.isArray(d.family) || d.family.length !== 10 || !d.family.every(member =>
        member && typeof member === 'object' && !Array.isArray(member) &&
        familyFields.every(key => typeof member[key] === 'string' && member[key].length <= 250))) return false
    if (!validSignature(d.motherSignature) || !validSignature(d.fatherSignature)) return false
    if (d.familyStatus === 'גרושים') return Boolean(d.motherSignature && d.fatherSignature)
    return Boolean(d.motherSignature || d.fatherSignature)
}

export function cleanReferralData(data: ReferralData) {
    return {
        ...Object.fromEntries(referralFields.map(key => [key, data[key]])),
        family: data.family.map(member => Object.fromEntries(familyFields.map(key => [key, member[key]])))
    }
}
