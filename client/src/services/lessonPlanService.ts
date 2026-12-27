import { authFetch } from './api'
import { API_BASE } from './config'
import type { LessonPlan, NewLessonPlan } from '../types/LessonPlan'

const API_URL = `${API_BASE}/api/lesson-plans`

export function getLessonPlanFileDownloadUrl(planId: string, publicId: string): string {
  return `${API_URL}/${encodeURIComponent(planId)}/download?publicId=${encodeURIComponent(publicId)}`
}

export async function getLessonPlans(): Promise<LessonPlan[]> {
  const response = await authFetch(API_URL)
  if (!response.ok) {
    throw new Error('טעינת מערכי השיעור נכשלה')
  }
  return response.json()
}

export async function createLessonPlan(lessonPlan: NewLessonPlan): Promise<LessonPlan> {
  const response = await authFetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lessonPlan)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'שמירת מערך השיעור נכשלה')
  }
  return data
}

export async function deleteLessonPlan(id: string): Promise<void> {
  const response = await authFetch(`${API_URL}/${id}`, { method: 'DELETE' })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'מחיקת מערך השיעור נכשלה')
  }
}

export async function deleteLessonPlanFile(id: string, publicId: string): Promise<void> {
  const response = await authFetch(`${API_URL}/${id}/files`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ publicId })
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'מחיקת הקובץ נכשלה')
  }
}

export async function addLessonPlanFile(
  id: string,
  file: NewLessonPlan['files'][number]
): Promise<LessonPlan['files'][number]> {
  const response = await authFetch(`${API_URL}/${id}/files`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(file)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'הוספת הקובץ נכשלה')
  }
  return data
}
