import type { ConsentData } from '../types/ConsentForm'

export const consentFields: { key: keyof ConsentData; label: string; type?: string }[] = [
  { key: 'date', label: 'תאריך', type: 'date' },
  { key: 'pupilName', label: 'שם התלמיד/ה' },
  { key: 'identityNumber', label: 'תעודת זהות' },
  { key: 'birthDate', label: 'תאריך לידה', type: 'date' },
  { key: 'parentNames', label: 'שמות ההורים' },
  { key: 'address', label: 'כתובת' },
  { key: 'className', label: 'כיתה / גן' },
  { key: 'school', label: 'בית הספר' },
  { key: 'educator', label: 'שם המחנכת / גננת' },
  { key: 'psychologist', label: 'שם הפסיכולוג/ית' }
]

export function newConsentData(pupilName: string, className: string): ConsentData {
  return {
    date: '', pupilName, identityNumber: '', birthDate: '', parentNames: '', address: '',
    className, school: '', educator: '', psychologist: '', familyStatus: '',
    familyStatusOther: '', motherName: '', fatherName: '', motherSignature: '', fatherSignature: ''
  }
}
