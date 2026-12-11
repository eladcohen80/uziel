import { authFetch } from './api'
import { API_BASE } from './config'
import type { ConsentData } from '../types/ConsentForm'
import type { ReferralData } from '../utils/referralFields'

export const formTypes = [
  { id: 'psychological-intervention', name: 'בקשה להתערבות פסיכולוג/ית' },
  { id: 'therapy-referral', name: 'שאלון הפניה לטיפול פסיכולוגי והדרכת הורים' }
] as const
export type FormType = typeof formTypes[number]['id']
export type FormLink = {
  id: string
  form_type: FormType
  pupil_id: string
  created_at: string
  expires_at: string
  used_at: string | null
  revoked_at: string | null
  status: 'pending' | 'used' | 'revoked' | 'expired'
}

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

export async function createFormLink(pupilId: string, formType: FormType): Promise<FormLink & { token: string }> {
  const response = await authFetch(`${API_BASE}/api/form-links`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pupil_id: pupilId, form_type: formType })
  })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה ביצירת הקישור'))
  return response.json()
}

export async function listFormLinks(pupilId: string): Promise<FormLink[]> {
  const response = await authFetch(`${API_BASE}/api/form-links/pupil/${encodeURIComponent(pupilId)}`)
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בטעינת הקישורים'))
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

export async function openPublicForm(token: string): Promise<{ form_type: FormType; pupil_name: string; class_name: string }> {
  const response = await publicRequest('open', { token })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בטעינת הטופס'))
  return response.json()
}

export async function submitPublicForm(token: string, formType: FormType, data: ConsentData | ReferralData): Promise<void> {
  const response = await publicRequest('submit', { token, form_type: formType, data })
  if (!response.ok) throw new Error(await errorMessage(response, 'שגיאה בשליחת הטופס'))
}
