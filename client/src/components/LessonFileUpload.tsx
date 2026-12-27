import React, { useState } from 'react'
import { authFetch } from '../services/api'
import { API_BASE } from '../services/config'

interface LessonFileUploadProps {
  onUploadSuccess: (fileData: {
    fileUrl: string
    fileName: string
    fileType: string
    publicId: string
    cloudinaryVersion: number
    cloudinarySignature: string
  }) => void
  onUploadStateChange?: (isUploading: boolean) => void
  selectLabel?: string
  uploadingLabel?: string
}

interface CloudinarySignature {
  signature: string
  timestamp: number
  folder: string
  type: 'authenticated'
  uploadPreset: string
  cloudName: string
  apiKey: string
  error?: string
}

interface CloudinaryUploadResponse {
  secure_url?: string
  public_id?: string
  version?: number
  signature?: string
  error?: {
    message?: string
  }
}

const MAX_FILE_SIZE = 10 * 1024 * 1024
const ALLOWED_EXTENSIONS = ['.ppt', '.pptx', '.doc', '.docx', '.pdf']

export const LessonFileUpload: React.FC<LessonFileUploadProps> = ({
  onUploadSuccess,
  onUploadStateChange,
  selectLabel = 'בחר מצגות או מסמכים',
  uploadingLabel = 'מעלה קבצים...',
}) => {
  const [isUploading, setIsUploading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [uploadedFileNames, setUploadedFileNames] = useState<string[]>([])

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget
    const files = Array.from(input.files ?? [])
    if (files.length === 0) return

    for (const file of files) {
      const fileExtension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
      if (!ALLOWED_EXTENSIONS.includes(fileExtension)) {
        setErrorMessage('ניתן להעלות רק מצגות, מסמכי וורד או קובצי פי-די-אף.')
        input.value = ''
        return
      }

      if (file.size > MAX_FILE_SIZE) {
        setErrorMessage(`הקובץ "${file.name}" גדול מ-10 מגה-בייט.`)
        input.value = ''
        return
      }
    }

    setErrorMessage('')
    setIsUploading(true)
    onUploadStateChange?.(true)
    const names: string[] = []

    try {
      for (const file of files) {
        const fileExtension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
        const signatureResponse = await authFetch(`${API_BASE}/api/lesson-plans/upload-signature`)
        const signatureData: CloudinarySignature | null = await signatureResponse.json().catch(() => null)
        if (!signatureResponse.ok) {
          if (signatureResponse.status === 401 || signatureResponse.status === 403) {
            throw new Error('אין הרשאה להעלאת קובץ.')
          }
          if (signatureResponse.status === 404) {
            throw new Error('שרת ה-API עדיין לא עודכן לתמיכה בהעלאת מערכי שיעור. יש לפרוס מחדש את השרת.')
          }
          throw new Error(signatureData?.error || 'לא ניתן לקבל אישור להעלאת קובץ.')
        }

        if (
          !signatureData?.signature ||
          !signatureData.timestamp ||
          !signatureData.folder ||
          signatureData.type !== 'authenticated' ||
          signatureData.uploadPreset !== 'uziel_preset' ||
          !signatureData.cloudName ||
          !signatureData.apiKey
        ) {
          throw new Error('שרת החתימה לא מעודכן. יש לפרוס מחדש גם את השרת.')
        }

        const formData = new FormData()
        formData.append('file', file)
        formData.append('api_key', signatureData.apiKey)
        formData.append('timestamp', signatureData.timestamp.toString())
        formData.append('signature', signatureData.signature)
        formData.append('folder', signatureData.folder)
        formData.append('upload_preset', signatureData.uploadPreset)
        formData.append('type', signatureData.type)

        const cloudinaryResponse = await fetch(
          `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/raw/upload`,
          { method: 'POST', body: formData }
        )
        const cloudinaryData: CloudinaryUploadResponse = await cloudinaryResponse.json()
        if (!cloudinaryResponse.ok) {
          const message = cloudinaryData.error?.message
          throw new Error(message ? `שגיאה בשרת האחסון: ${message}` : `העלאת הקובץ נכשלה (שגיאה ${cloudinaryResponse.status}).`)
        }
        if (!cloudinaryData.secure_url || !cloudinaryData.public_id ||
          typeof cloudinaryData.version !== 'number' || !Number.isInteger(cloudinaryData.version) ||
          !cloudinaryData.signature) {
          throw new Error('לא התקבלו פרטי הקובץ הדרושים לשמירה.')
        }

        names.push(file.name)
        onUploadSuccess({
          fileUrl: cloudinaryData.secure_url,
          fileName: file.name,
          fileType: fileExtension.replace('.', ''),
          publicId: cloudinaryData.public_id,
          cloudinaryVersion: cloudinaryData.version,
          cloudinarySignature: cloudinaryData.signature,
        })
      }
      setUploadedFileNames(current => [...current, ...names])
    } catch (error) {
      console.error('Lesson file upload failed', error)
      setErrorMessage(error instanceof Error ? error.message : 'שגיאה בהעלאת הקובץ.')
    } finally {
      setIsUploading(false)
      onUploadStateChange?.(false)
      input.value = ''
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <label style={{ cursor: 'pointer', color: '#2563eb', textDecoration: 'underline' }}>
        {isUploading ? uploadingLabel : selectLabel}
        <input
          type="file"
          multiple
          accept=".ppt,.pptx,.doc,.docx,.pdf"
          onChange={handleFileChange}
          disabled={isUploading}
          style={{ display: 'none' }}
        />
      </label>

      {uploadedFileNames.map(name => (
        <span key={name} style={{ color: '#16a34a', fontSize: '0.9rem' }}>
          הועלה בהצלחה: {name}
        </span>
      ))}

      {errorMessage && (
        <span role="alert" style={{ color: '#dc2626', fontSize: '0.9rem' }}>
          {errorMessage}
        </span>
      )}
    </div>
  )
}
