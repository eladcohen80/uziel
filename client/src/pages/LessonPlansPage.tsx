import { type FormEvent, useEffect, useMemo, useState } from 'react'
import Navbar from '../components/Navbar'
import { LessonFileUpload } from '../components/LessonFileUpload'
import { createLessonPlan, deleteLessonPlan, getLessonPlans } from '../services/lessonPlanService'
import type { LessonPlan, NewLessonPlan } from '../types/LessonPlan'
import SortableTh from '../components/SortableTh'
import { useTableSort } from '../hooks/useTableSort'
import { CLASSES, classLabel, classSortIndex } from '../utils/grades'

type UploadedLessonFile = Pick<
  NewLessonPlan,
  'fileUrl' | 'fileName' | 'fileType' | 'publicId' | 'cloudinaryVersion' | 'cloudinarySignature'
>
type LessonPlanSortKey = 'subject' | 'class_name' | 'uploaded_at' | 'uploaded_by'

function formatUploadDate(value: string) {
  return new Date(value).toLocaleDateString('he-IL')
}

export default function LessonPlansPage() {
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[]>([])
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
  const { sortColumn, sortDir, toggleSort } = useTableSort<LessonPlanSortKey>('uploaded_at', 'desc')

  const filteredLessonPlans = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('he')
    return lessonPlans.filter(plan =>
      [plan.subject, plan.class_name, plan.file_name, plan.uploaded_by, formatUploadDate(plan.uploaded_at)]
        .some(value => value.toLocaleLowerCase('he').includes(query))
    )
  }, [lessonPlans, search])

  const sortedLessonPlans = useMemo(() => [...filteredLessonPlans].sort((a, b) => {
    let comparison = 0
    if (sortColumn === 'uploaded_at') {
      comparison = new Date(a.uploaded_at).getTime() - new Date(b.uploaded_at).getTime()
    } else if (sortColumn === 'class_name') {
      comparison = classSortIndex(a.class_name) - classSortIndex(b.class_name)
        || a.class_name.localeCompare(b.class_name, 'he')
    } else {
      comparison = a[sortColumn].localeCompare(b[sortColumn], 'he')
    }
    return sortDir === 'asc' ? comparison : -comparison
  }), [filteredLessonPlans, sortColumn, sortDir])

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

  return (
    <div className="page lesson-plans-page">
      <Navbar searchValue={search} onSearchChange={setSearch} searchPlaceholder="חיפוש מערכי שיעור..." />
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
        <h2 id="lesson-plan-list-title">מערכי שיעור קיימים</h2>
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
        {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
        {loading ? (
          <p>טוען מערכי שיעור...</p>
        ) : (
          <div className="table-wrap">
            <table className="lesson-plans-table">
              <thead>
                <tr>
                  <SortableTh label="נושא" column="subject" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                  <SortableTh label="כיתה" column="class_name" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                  <SortableTh label="תאריך העלאה" column="uploaded_at" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                  <SortableTh label="הועלה על ידי" column="uploaded_by" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                  <th scope="col">קובץ</th>
                  <th scope="col">פעולות</th>
                </tr>
              </thead>
              <tbody>
                {sortedLessonPlans.map(plan => (
                  <tr key={plan.id}>
                    <td data-label="נושא">{plan.subject}</td>
                    <td data-label="כיתה">{classLabel(plan.class_name)}</td>
                    <td data-label="תאריך העלאה">{formatUploadDate(plan.uploaded_at)}</td>
                    <td data-label="הועלה על ידי">{plan.uploaded_by}</td>
                    <td data-label="קובץ">
                      <a href={plan.file_url} target="_blank" rel="noreferrer">{plan.file_name}</a>
                    </td>
                    <td data-label="פעולות">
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
                    </td>
                  </tr>
                ))}
                {sortedLessonPlans.length === 0 && (
                  <tr>
                    <td colSpan={6} className="empty">
                      {search.trim() ? 'לא נמצאו מערכי שיעור מתאימים לחיפוש' : 'אין מערכי שיעור להצגה'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
