import { API_BASE } from './config'
import { clearPupilsFilterStorage } from '../hooks/usePupilsFilter'
import { clearFileCache } from '../utils/fileCache'

const API_URL = `${API_BASE}/api/auth`

export type AuthUser = {
  user_id: number
  user_name: string
  email: string
  role: string
}

type AuthResponse = { token: string; user: AuthUser }

async function post(path: string, body: object): Promise<AuthResponse> {
  const response = await fetch(`${API_URL}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'שגיאה בשרת')
  }
  return data
}

function saveSession({ token, user }: AuthResponse) {
  clearFileCache()
  localStorage.setItem('token', token)
  localStorage.setItem('user', JSON.stringify(user))
}

export async function login(email: string, password: string) {
  saveSession(await post('login', { email, password }))
}

export async function register(user_name: string, email: string, password: string, teacher_id: string) {
  saveSession(await post('register', { user_name, email, password, teacher_id }))
}

async function postMessage(path: string, body: object): Promise<string> {
  const response = await fetch(`${API_URL}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || 'שגיאה בשרת')
  }
  return data.message
}

export function forgotPassword(email: string) {
  return postMessage('forgot-password', { email })
}

export function resetPassword(token: string, password: string) {
  return postMessage('reset-password', { token, password })
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem('user')
  if (!raw) return null
  try {
    return JSON.parse(raw) as AuthUser
  } catch {
    return null
  }
}

export function logout() {
  clearFileCache()
  localStorage.removeItem('token')
  localStorage.removeItem('user')
  clearPupilsFilterStorage()
}
