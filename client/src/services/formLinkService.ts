import { authFetch } from './api'
import { API_BASE } from './config'
import type { ConsentData } from '../types/ConsentForm'
import type { ReferralData } from '../utils/referralFields'

export const formTypes = [
  { id: 'psychological-intervention', name: 'בקשה להתערבות פסיכולוג/ית' },
  { id: 'therapy-referral', name: 'שאלון הפניה לטיפול פסיכולוגי והדרכת הורים' },
  { id: 'school-therapy-referral', name: 'שאלון הפניה לטיפול פסיכולוגי — למילוי בית הספר' }
] as const
export type FormType = typeof formTypes[number]['id']
export type PublicFormType = Exclude<FormType, 'school-therapy-referral'>
export type SignatureField = 'motherSignature' | 'fatherSignature'
export type FormLink = {
  id: string
  form_type: FormType
  pupil_id: string
  created_at: string
  expires_at: string
  used_at: string | null
  revoked_at: string | null
  consent_form_id?: string | null
  signature_field?: SignatureField | null
  status: 'pending' | 'used' | 'revoked' | 'expired' | 'superseded'
}
export type UnreturnedFormLink = {
  id: string
  form_type: FormType
  pupil_id: string
  pupil_name: string
  class_name: string
  created_at: string
  expires_at: string
  status: 'pending' | 'expired'
}
type PublicFormInfo = { pupil_name: string; class_name: string }
type OpenPublicForm = (PublicFormInfo & { form_type: PublicFormType; mode?: undefined }) |
  (PublicFormInfo & { form_type: 'psychological-intervention'; mode: 'second-signature'; signature_field: SignatureField; data: ConsentData }) |
  (PublicFormInfo & { form_type: 'therapy-referral'; mode: 'second-signature'; signature_field: SignatureField; data: ReferralData })

export function isSecureFormConnection(): boolean {
  try {
    const secure = (url: URL) => url.protocol === 'https:' ||
      (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    return secure(new URL(window.location.origin)) && secure(new URL(API_BASE || window.location.origin, window.location.origin))
  } catch {
    return false
  }
}

async function errorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: { error?: unknown } = await response.json()
    return typeof body.error === 'string' ? body.error : fallback
  } catch {
    return fallback
  }
}

export async function createFormLink(pupilId: string, formType: PublicFormType): Promise<FormLink & { token: string }> {
  const response = await authFetch(`${API_BASE}/api/form-links`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pupil_id: pupilId, form_type: formType })
  })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה ביצירת הקישור'))
  return response.json()
}

export async function createSecondSignatureLink(formId: string): Promise<FormLink & { token: string }> {
  const response = await authFetch(`${API_BASE}/api/form-links/second-signature`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ form_id: formId })
  })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה ביצירת הקישור לחתימה נוספת'))
  return response.json()
}

export async function listFormLinks(pupilId: string): Promise<FormLink[]> {
  const response = await authFetch(`${API_BASE}/api/form-links/pupil/${encodeURIComponent(pupilId)}`)
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בטעינת הקישורים'))
  return response.json()
}

export async function listUnreturnedFormLinks(): Promise<UnreturnedFormLink[]> {
  const response = await authFetch(`${API_BASE}/api/form-links/pending`)
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בטעינת הטפסים שטרם הוחזרו'))
  return response.json()
}

export async function revokeFormLink(id: string): Promise<void> {
  const response = await authFetch(`${API_BASE}/api/form-links/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בביטול הקישור'))
}

async function publicRequest(path: string, body: object): Promise<Response> {
  try {
    return await fetch(`${API_BASE}/api/public-forms/${path}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer'
    })
  } catch {
    throw new Error('לא ניתן להתחבר לשרת. בדקו את החיבור ונסו שוב.')
  }
}

export async function openPublicForm(token: string): Promise<OpenPublicForm> {
  const response = await publicRequest('open', { token })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בטעינת הטופס'))
  return response.json()
}

export async function submitSecondSignature(token: string, signature: string, signerName: string): Promise<void> {
  const response = await publicRequest('submit-signature', { token, signature, signerName })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בשמירת החתימה'))
}

export async function submitPublicForm(token: string, formType: PublicFormType, data: ConsentData | ReferralData): Promise<void> {
  const response = await publicRequest('submit', { token, form_type: formType, data })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בשליחת הטופס'))
}
