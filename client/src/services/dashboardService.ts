import { authFetch } from './api'
import { API_BASE } from './config'
import type { FormType } from './formLinkService'

export type ActivityMetric = 'meetings' | 'forms' | 'lesson_plans' | 'pupil_updates'

export type WeeklyActivity = {
  week_start: string
  metric: ActivityMetric
  count: number
}

export type DashboardFormLink = {
  id: string
  week_start: string
  pupil_id: string
  created_at: string
  form_type: FormType
  pupil_name: string
  class_name: string
  second_signature: boolean
  status: 'pending' | 'used' | 'revoked' | 'expired' | 'superseded'
}

export type DashboardPupilChange = {
  id: string
  week_start: string
  pupil_id: string
  occurred_at: string
  action: 'created' | 'updated'
  changed_fields: string[]
  pupil_name: string
  class_name: string
}

export type DashboardMeeting = {
  id: string
  week_start: string
  date: string
  subject: string
  participants: string[] | string
  summary: string
  recommendation: string
  pupil_id: string
  pupil_name: string
  class_name: string
}

export type DashboardLessonPlan = {
  id: string
  week_start: string
  subject: string
  class_name: string
  uploaded_at: string
  files: { file_url: string; file_name: string; file_type: string }[]
}

export type DashboardActivity = {
  weeks: WeeklyActivity[]
  forms_sent: DashboardFormLink[]
  pupil_changes: DashboardPupilChange[]
  meetings: DashboardMeeting[]
  lesson_plans: DashboardLessonPlan[]
}

export type DashboardUser = {
  user_id: number
  user_name: string
  role: string
}

export async function getWeeklyActivity(userId?: number): Promise<DashboardActivity> {
  const query = userId === undefined ? '' : `?user_id=${encodeURIComponent(String(userId))}`
  const response = await authFetch(`${API_BASE}/api/dashboard/activity${query}`)
  if (!response.ok) {
    const body: { error?: string; error_stage?: string; error_code?: string } = await response.json().catch(() => ({}))
    const fallback = response.status === 404
      ? 'נתיב הדשבורד לא נמצא בשרת; יש להפעיל או לפרוס את גרסת השרת העדכנית'
      : 'שגיאה בטעינת הפעילות השבועית'
    const stages: Record<string, string> = {
      'user-lookup': 'בדיקת משתמש',
      'weekly-summary': 'חישוב נתוני הגרפים',
      'forms-list': 'טעינת קישורים שנשלחו',
      'pupil-changes': 'טעינת עדכוני תלמידים'
    }
    const stage = body.error_stage ? ` — ${stages[body.error_stage] ?? body.error_stage}` : ''
    const code = body.error_code ? `, DB ${body.error_code}` : ''
    throw new Error(`${body.error || fallback}${stage} (HTTP ${response.status}${code})`)
  }
  return response.json()
}

export async function getDashboardUsers(): Promise<DashboardUser[]> {
  const response = await authFetch(`${API_BASE}/api/dashboard/users`)
  if (!response.ok) {
    const body: { error?: string } = await response.json().catch(() => ({}))
    throw new Error(body.error || 'שגיאה בטעינת המשתמשים')
  }
  return response.json()
}
