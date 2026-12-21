import { type FormEvent, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Navbar from '../components/Navbar'
import { LessonFileUpload } from '../components/LessonFileUpload'
import { createLessonPlan, deleteLessonPlan, getLessonPlans } from '../services/lessonPlanService'
import type { LessonPlan, NewLessonPlan } from '../types/LessonPlan'
import { CLASSES, classLabel } from '../utils/grades'

type UploadedLessonFile = Pick<
  NewLessonPlan,
  'fileUrl' | 'fileName' | 'fileType' | 'publicId' | 'cloudinaryVersion' | 'cloudinarySignature'
>
function formatUploadDate(value: string) {
  return new Date(value).toLocaleDateString('he-IL')
}

function lessonCountLabel(count: number) {
  return count === 1 ? 'מערך שיעור אחד' : `${count} מערכי שיעור`
}

export default function LessonPlansPage() {
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([])
  const [searchParams, setSearchParams] = useSearchParams()
  const [subject, setSubject] = useState('')
  const [className, setClassName] = useState('')
  const [uploadedFile, setUploadedFile] = useState<UploadedLessonFile | null>(null)
  const [isAddFormOpen, setIsAddFormOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const requestedClass = searchParams.get('class')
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
        [plan.subject, plan.file_name, plan.uploaded_by, formatUploadDate(plan.uploaded_at)]
          .some(value => value.toLocaleLowerCase('he').includes(query)))
    )
  }, [classCards, lessonPlans, search])

  const visibleLessonPlans = useMemo(() => {
    if (!selectedClass) return []
    const query = search.trim().toLocaleLowerCase('he')
    return lessonPlans
      .filter(plan => plan.class_name === selectedClass &&
        [plan.subject, plan.file_name, plan.uploaded_by, formatUploadDate(plan.uploaded_at)]
          .some(value => value.toLocaleLowerCase('he').includes(query)))
      .sort((a, b) => new Date(b.uploaded_at).getTime() - new Date(a.uploaded_at).getTime())
  }, [lessonPlans, search, selectedClass])

  useEffect(() => {
    let active = true
    getLessonPlans()
      .then(plans => {
        if (active) setLessonPlans(plans)
      })
      .catch(() => {
        if (active) setLoadError('טעינת מערכי השיעור נכשלה')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!uploadedFile) return

    setError('')
    setSaving(true)
    try {
      const saved = await createLessonPlan({ subject, className, ...uploadedFile })
      setLessonPlans(current => [saved, ...current])
      setSubject('')
      setClassName('')
      setUploadedFile(null)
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

  function showClasses() {
    const nextSearchParams = new URLSearchParams(searchParams)
    nextSearchParams.delete('class')
    setSearchParams(nextSearchParams, { replace: true })
  }

  return (
    <div className="page lesson-plans-page">
      <Navbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={selectedClass ? 'חיפוש במערכי השיעור...' : 'חיפוש כיתה או מערך שיעור...'}
      />
      <h1>מערכי שיעור</h1>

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
          <label>
            כיתה
            <select value={className} onChange={event => setClassName(event.target.value)} required>
              <option value="">בחירת כיתה</option>
              {CLASSES.map(name => <option key={name} value={name}>{classLabel(name)}</option>)}
            </select>
          </label>
          <div>
            <span className="lesson-plan-file-label">קובץ מערך השיעור</span>
            <LessonFileUpload
              onUploadSuccess={file => setUploadedFile(file)}
              onUploadStateChange={uploading => {
                if (uploading) setError('')
              }}
            />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" disabled={!uploadedFile || !subject.trim() || !className || saving}>
            {saving ? 'שומר...' : 'שמירת מערך שיעור'}
          </button>
        </form>
      )}

      <section aria-labelledby="lesson-plan-list-title">
        <div className="lesson-plan-section-heading">
          {selectedClass && (
            <button type="button" className="lesson-plan-back-button" onClick={showClasses}>
              חזרה לכיתות
            </button>
          )}
          <h2 id="lesson-plan-list-title">
            {selectedClass ? `מערכי שיעור - ${classLabel(selectedClass)}` : 'מערכי שיעור לפי כיתה'}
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
                    <a href={plan.file_url} target="_blank" rel="noreferrer">{plan.file_name}</a>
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
    </div>
  )
}
