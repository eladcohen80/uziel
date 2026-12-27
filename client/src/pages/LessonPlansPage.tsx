import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Navbar from '../components/Navbar'
import { LessonFileUpload } from '../components/LessonFileUpload'
import {
  createLessonPlan,
  addLessonPlanFile,
  deleteLessonPlan,
  deleteLessonPlanFile,
  getLessonPlans,
  getLessonPlanFileDownloadUrl
} from '../services/lessonPlanService'
import { authFetch } from '../services/api'
import type { LessonPlan, LessonPlanUploadFile } from '../types/LessonPlan'
import { CLASSES, classLabel } from '../utils/grades'
import { getCachedFile } from '../utils/fileCache'

function formatUploadDate(value: string) {
  return new Date(value).toLocaleDateString('he-IL')
}

function lessonCountLabel(count: number) {
  return count === 1 ? 'מערך שיעור אחד' : `${count} מערכי שיעור`
}

function isPdfFile(file: LessonPlan['files'][number]) {
  return file.file_type.toLowerCase() === 'pdf' ||
    file.file_name.toLowerCase().endsWith('.pdf')
}

export default function LessonPlansPage() {
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([])
  const [searchParams, setSearchParams] = useSearchParams()
  const [subject, setSubject] = useState('')
  const [uploadedFiles, setUploadedFiles] = useState<LessonPlanUploadFile[]>([])
  const [isAddFormOpen, setIsAddFormOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [deletingFileKey, setDeletingFileKey] = useState<string | null>(null)
  const [addingFilePlanId, setAddingFilePlanId] = useState<string | null>(null)
  const [selectedPlan, setSelectedPlan] = useState<LessonPlan | null>(null)
  const [preview, setPreview] = useState<{ fileName: string; url: string; file: LessonPlan['files'][number] } | null>(null)
  const [previewError, setPreviewError] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const requestedClass = searchParams.get('class')
  const requestedPlanId = searchParams.get('plan')
  const selectedClass = requestedClass && CLASSES.includes(requestedClass) ? requestedClass : null

  const classCards = useMemo(() => CLASSES.map(name => ({
    name,
    count: lessonPlans.filter(plan => plan.class_name === name).length
  })), [lessonPlans])

  const visibleClassCards = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('he')
    if (!query) return classCards
    return classCards.filter(card =>
      classLabel(card.name).toLocaleLowerCase('he').includes(query) ||
      lessonPlans.some(plan => plan.class_name === card.name &&
        [plan.subject, ...plan.files.map(file => file.file_name), plan.uploaded_by, formatUploadDate(plan.uploaded_at)]
          .some(value => value.toLocaleLowerCase('he').includes(query)))
    )
  }, [classCards, lessonPlans, search])

  const visibleLessonPlans = useMemo(() => {
    if (!selectedClass) return []
    const query = search.trim().toLocaleLowerCase('he')
    return lessonPlans
      .filter(plan => plan.class_name === selectedClass &&
        [plan.subject, ...plan.files.map(file => file.file_name), plan.uploaded_by, formatUploadDate(plan.uploaded_at)]
          .some(value => value.toLocaleLowerCase('he').includes(query)))
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
  }, [lessonPlans, search, selectedClass])

  useEffect(() => {
    let active = true
    getLessonPlans()
      .then(plans => {
        if (active) {
          setLessonPlans(plans)
          if (requestedPlanId) {
            setSelectedPlan(plans.find(plan => plan.id === requestedPlanId) ?? null)
          }
        }
      })
      .catch(() => {
        if (active) setLoadError('טעינת מערכי השיעור נכשלה')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [requestedPlanId])

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (uploadedFiles.length === 0 || !selectedClass) return

    setError('')
    setSaving(true)
    try {
      const saved = await createLessonPlan({ subject, className: selectedClass, files: uploadedFiles })
      setLessonPlans(current => [saved, ...current])
      setSubject('')
      setUploadedFiles([])
      setIsAddFormOpen(false)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'שמירת מערך השיעור נכשלה')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(plan: LessonPlan) {
    if (!window.confirm(`למחוק את מערך השיעור "${plan.subject}"? הקובץ יימחק לצמיתות.`)) return

    setDeleteError('')
    setDeletingId(plan.id)
    try {
      await deleteLessonPlan(plan.id)
      setLessonPlans(current => current.filter(item => item.id !== plan.id))
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : 'מחיקת מערך השיעור נכשלה')
    } finally {
      setDeletingId(null)
    }
  }

  async function handleDeleteFile(plan: LessonPlan, publicId: string, fileName: string) {
    if (!window.confirm(`להסיר את הקובץ "${fileName}"? הקובץ יימחק לצמיתות.`)) return

    const fileKey = `${plan.id}:${publicId}`
    setDeleteError('')
    setDeletingFileKey(fileKey)
    try {
      await deleteLessonPlanFile(plan.id, publicId)
      setLessonPlans(current => current
        .map(item => item.id === plan.id
          ? {
              ...item,
              files: item.files.filter(file => file.public_id !== publicId)
            }
          : item)
        .filter(item => item.files.length > 0))
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : 'מחיקת הקובץ נכשלה')
    } finally {
      setDeletingFileKey(null)
    }
  }

  async function handleAddFile(plan: LessonPlan, file: LessonPlanUploadFile) {
    setAddingFilePlanId(plan.id)
    setDeleteError('')
    try {
      const savedFile = await addLessonPlanFile(plan.id, file)
      setLessonPlans(current => current.map(item => item.id === plan.id
        ? { ...item, files: [...item.files, savedFile] }
        : item))
    } catch (addFailure) {
      setDeleteError(addFailure instanceof Error ? addFailure.message : 'הוספת הקובץ נכשלה')
    } finally {
      setAddingFilePlanId(null)
    }
  }

  async function previewFile(planId: string, file: LessonPlan['files'][number]) {
    if (!isPdfFile(file)) {
      setPreviewError('תצוגה מקדימה זמינה רק לקובצי PDF.')
      return
    }
    setPreviewError('')
    setPreviewLoading(true)
    try {
      const downloadUrl = getLessonPlanFileDownloadUrl(planId, file.public_id)
      const blob = await getCachedFile(downloadUrl, url => authFetch(url, {}, false))
      const objectUrl = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      setPreview({ fileName: file.file_name, url: objectUrl, file })
    } catch (previewFailure) {
      setPreviewError(previewFailure instanceof Error ? previewFailure.message : 'לא ניתן להציג את הקובץ')
    } finally {
      setPreviewLoading(false)
    }
  }

  function closePreview() {
    if (preview) URL.revokeObjectURL(preview.url)
    setPreview(null)
    setPreviewError('')
  }

  async function downloadFile(planId: string, file: LessonPlan['files'][number]) {
    setPreviewError('')
    try {
      const downloadUrl = getLessonPlanFileDownloadUrl(planId, file.public_id)
      await getCachedFile(downloadUrl, url => authFetch(url, {}, false)).then(blob => {
        const objectUrl = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = objectUrl
        anchor.download = file.file_name
        document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
      })
    } catch (downloadFailure) {
      setPreviewError(downloadFailure instanceof Error ? downloadFailure.message : 'הורדת הקובץ נכשלה')
    }
  }

  function showClasses() {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.delete('class')
    setSearchParams(nextSearchParams, { replace: true })
    setIsAddFormOpen(false)
  }

  return (
    <div className="page lesson-plans-page">
      <Navbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={selectedClass ? 'חיפוש במערכי השיעור...' : 'חיפוש כיתה או מערך שיעור...'}
      />
      <h1>מערכי שיעור</h1>

      {selectedClass && (
        <>
          <button
            type="button"
            className="lesson-plan-add-button"
            aria-expanded={isAddFormOpen}
            aria-controls="lesson-plan-add-form"
            onClick={() => setIsAddFormOpen(open => !open)}
          >
            {isAddFormOpen ? 'סגירת הטופס' : 'הוספת מערך שיעור חדש'}
          </button>
          {isAddFormOpen && (
            <form id="lesson-plan-add-form" className="form lesson-plan-form" onSubmit={handleSave}>
              <h2>העלאת מערך שיעור חדש</h2>
              <p>המערך ישויך לכיתה {classLabel(selectedClass)}</p>
              <label>
                נושא
                <input
                  type="text"
                  value={subject}
                  onChange={event => setSubject(event.target.value)}
                  maxLength={200}
                  required
                />
              </label>
              <div>
                <span className="lesson-plan-file-label">קובץ מערך השיעור</span>
                <LessonFileUpload
                  onUploadSuccess={file => setUploadedFiles(current => [...current, file])}
                  selectLabel="הוסף קובץ"
                  uploadingLabel="מוסיף קבצים..."
                  onUploadStateChange={uploading => {
                    if (uploading) setError('')
                  }}
                />
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              {uploadedFiles.length > 0 && (
                <div className="lesson-plan-selected-files">
                  {uploadedFiles.map((file, index) => (
                    <span key={`${file.publicId}-${index}`}>
                      {file.fileName}
                      <button
                        type="button"
                        aria-label={`הסרת ${file.fileName}`}
                        onClick={() => setUploadedFiles(current => current.filter((_, fileIndex) => fileIndex !== index))}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <button type="submit" disabled={uploadedFiles.length === 0 || !subject.trim() || saving}>
                {saving ? 'שומר...' : 'שמירת מערך שיעור'}
              </button>
            </form>
          )}
        </>
      )}

      <section aria-labelledby="lesson-plan-list-title">
        <div className="lesson-plan-section-heading">
          {selectedClass && (
            <button type="button" className="lesson-plan-back-button" onClick={showClasses}>
              חזרה לכיתות
            </button>
          )}
          <h2 id="lesson-plan-list-title">
            {selectedClass ? `מערכי שיעור - ${classLabel(selectedClass)}` : ''}
          </h2>
        </div>
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        {loading ? (
          <p>טוען מערכי שיעור...</p>
        ) : selectedClass ? (
          visibleLessonPlans.length > 0 ? (
            <div className="lesson-plan-card-grid">
              {visibleLessonPlans.map(plan => (
                <article className="lesson-plan-card" key={plan.id}>
                  <h3>{plan.subject}</h3>
                  <p className="lesson-plan-card-date">נוצר בתאריך {formatUploadDate(plan.uploaded_at)}</p>
                  <div className="lesson-plan-card-actions">
                    <div className="lesson-plan-card-files">
                      {plan.files.map((file, index) => (
                        <div className="lesson-plan-card-file" key={`${file.public_id}-${index}`}>
                          <a href={file.file_url} target="_blank" rel="noreferrer">
                            {file.file_name}
                          </a>
                          {isPdfFile(file) && (
                            <button
                              type="button"
                              className="lesson-plan-file-preview"
                              disabled={previewLoading}
                              onClick={() => { void previewFile(plan.id, file) }}
                            >
                              תצוגה מקדימה
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => { void downloadFile(plan.id, file) }}
                          >
                            הורדת קובץ
                          </button>
                          {plan.can_delete && (
                            <button
                              type="button"
                              className="danger lesson-plan-file-delete"
                              disabled={deletingFileKey !== null || deletingId !== null}
                              onClick={() => handleDeleteFile(plan, file.public_id, file.file_name)}
                            >
                              {deletingFileKey === `${plan.id}:${file.public_id}` ? 'מסיר...' : 'הסרה'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {plan.can_delete && (
                      <div className="lesson-plan-add-file">
                        <LessonFileUpload
                          onUploadSuccess={file => { void handleAddFile(plan, file) }}
                          selectLabel="הוסף קובץ"
                          uploadingLabel="מוסיף קבצים..."
                          onUploadStateChange={uploading => {
                            if (uploading) setAddingFilePlanId(plan.id)
                            else if (addingFilePlanId === plan.id) setAddingFilePlanId(null)
                          }}
                        />
                      </div>
                    )}
                    {plan.can_delete && (
                      <button
                        type="button"
                        className="danger"
                        onClick={() => handleDelete(plan)}
                        disabled={deletingId !== null}
                      >
                        {deletingId === plan.id ? 'מוחק...' : 'מחיקה'}
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="lesson-plan-empty">
              {search.trim() ? 'לא נמצאו מערכי שיעור מתאימים לחיפוש' : 'אין מערכי שיעור לכיתה זו'}
            </p>
          )
        ) : visibleClassCards.length > 0 ? (
          <div className="lesson-plan-class-grid">
            {visibleClassCards.map(card => (
              <button
                type="button"
                className="lesson-plan-class-card"
                key={card.name}
                onClick={() => setSearchParams({ class: card.name })}
              >
                <span className="lesson-plan-class-icon" aria-hidden="true">📚</span>
                <span className="lesson-plan-class-name">{classLabel(card.name)}</span>
                <span className="lesson-plan-count">{lessonCountLabel(card.count)}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="lesson-plan-empty">לא נמצאו כיתות או מערכי שיעור מתאימים לחיפוש</p>
        )}
      </section>
      {selectedPlan && (
        <div className="modal-overlay" onClick={() => setSelectedPlan(null)}>
          <section className="pupil-card lesson-plan-details-card" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <h2>{selectedPlan.subject}</h2>
            <dl>
              <div><dt>כיתה</dt><dd>{classLabel(selectedPlan.class_name)}</dd></div>
              <div><dt>תאריך הוספה</dt><dd>{formatUploadDate(selectedPlan.uploaded_at)}</dd></div>
              <div><dt>קבצים</dt><dd>
                {selectedPlan.files.map(file => (
                  <div className="lesson-plan-details-file" key={file.public_id}>
                    <a href={file.file_url} target="_blank" rel="noreferrer">{file.file_name}</a>
                    <div className="lesson-plan-details-file-actions">
                      {isPdfFile(file) && (
                        <button type="button" disabled={previewLoading} onClick={() => { void previewFile(selectedPlan.id, file) }}>תצוגה מקדימה</button>
                      )}
                      <button type="button" onClick={() => { void downloadFile(selectedPlan.id, file) }}>הורדת קובץ</button>
                    </div>
                  </div>
                ))}
              </dd></div>
            </dl>
            <div className="pupil-card-actions">
              <button type="button" onClick={() => setSelectedPlan(null)}>סגירה</button>
            </div>
          </section>
        </div>
      )}
      {preview && (
        <div className="modal-overlay modal-top" onClick={closePreview}>
          <section className="pupil-card lesson-plan-preview-card" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <div className="lesson-plan-preview-heading">
              <h2>{preview.fileName}</h2>
              <button type="button" onClick={closePreview}>סגירה</button>
            </div>
            <iframe title={`תצוגה מקדימה של ${preview.fileName}`} src={preview.url} />
          </section>
        </div>
      )}
      {previewError && (
        <div className="lesson-plan-preview-error" role="alert">{previewError}</div>
      )}
    </div>
  )
}
