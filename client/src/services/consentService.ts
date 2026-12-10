import { authFetch } from './api'
import { API_BASE } from './config'
import type { ConsentForm, ConsentSummary } from '../types/ConsentForm'

const url = `${API_BASE}/api/consent-forms`

export async function listConsents(pupilId: string): Promise<ConsentSummary[]> {
  const response = await authFetch(`${url}/pupil/${encodeURIComponent(pupilId)}`)
  if (!response.ok) throw new Error('Failed to load forms')
  return response.json()
}

export async function getConsent(id: string): Promise<ConsentForm> {
  const response = await authFetch(`${url}/${encodeURIComponent(id)}`)
  if (!response.ok) throw new Error('Failed to load form')
  return response.json()
}

