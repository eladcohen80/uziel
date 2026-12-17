import { authFetch } from './api'
import { API_BASE } from './config'
import type { LessonPlan, NewLessonPlan } from '../types/LessonPlan'

const API_URL = `${API_BASE}/api/lesson-plans`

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
