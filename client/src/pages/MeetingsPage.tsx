import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import * as XLSX from 'xlsx'
import Navbar from '../components/Navbar'
import { deleteMeeting, getAllMeetings } from '../services/meetingService'
import { getPupils } from '../services/pupilService'
import type { Meeting } from '../types/Meeting'
import type { Pupil } from '../types/Pupil'
import { classLabel, classSortIndex } from '../utils/grades'
import { parseParticipants } from '../utils/participants'

function formatMeetingDate(date: string): string {
  return new Date(date).toLocaleDateString('he-IL')
}

function meetingCountLabel(count: number): string {
  return count === 1 ? 'פגישה אחת' : `${count} פגישות`
}

export default function MeetingsPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [pupils, setPupils] = useState<Pupil[]>([])
  const [pupilsById, setPupilsById] = useState<Record<string, Pupil>>({})
  const selectedClass = searchParams.get('class')
  const [selectedPupilIds, setSelectedPupilIds] = useState<Set<string>>(() => new Set())
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [deleteError, setDeleteError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const query = search.trim().toLocaleLowerCase('he')
  const selectedPupilsInClass = useMemo(
    () => new Set([...selectedPupilIds].filter(id => pupilsById[id]?.className === selectedClass)),
    [selectedPupilIds, pupilsById, selectedClass]
  )

  const filteredMeetings = useMemo(() => meetings.filter(meeting => {
    const pupil = pupilsById[meeting.pupil_id]
    return [
      pupil?.name,
      pupil?.className,
      meeting.date,
      formatMeetingDate(meeting.date),
      meeting.subject,
      meeting.summary,
      meeting.recommendation,
      ...parseParticipants(meeting.participants)
    ].some(value => value?.toLocaleLowerCase('he').includes(query))
  }), [meetings, pupilsById, query])

  const sortedMeetings = useMemo(
    () => [...filteredMeetings].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [filteredMeetings]
  )

  const meetingsByPupil = useMemo(() => {
    const grouped: Record<string, Meeting[]> = {}
    for (const meeting of sortedMeetings) {
      if (!grouped[meeting.pupil_id]) grouped[meeting.pupil_id] = []
      grouped[meeting.pupil_id].push(meeting)
    }
    return grouped
  }, [sortedMeetings])

  const filteredPupils = useMemo(() => {
    const pupilIdsWithMatchingMeetings = new Set(filteredMeetings.map(meeting => meeting.pupil_id))
    return pupils
      .filter(pupil =>
        !query
        || pupil.name.toLocaleLowerCase('he').includes(query)
        || pupil.className.toLocaleLowerCase('he').includes(query)
        || pupilIdsWithMatchingMeetings.has(pupil.id)
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'he'))
  }, [filteredMeetings, pupils, query])

  const classes = useMemo(() => [...new Set(filteredPupils.map(pupil => pupil.className))]
    .sort((a, b) => classSortIndex(a) - classSortIndex(b) || a.localeCompare(b, 'he')),
  [filteredPupils])

  const meetingCountsByClass = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const meeting of meetings) {
      const className = pupilsById[meeting.pupil_id]?.className
      if (className) counts[className] = (counts[className] ?? 0) + 1
    }
    return counts
  }, [meetings, pupilsById])

  const pupilsInSelectedClass = useMemo(
    () => filteredPupils.filter(pupil => pupil.className === selectedClass),
    [filteredPupils, selectedClass]
  )

  useEffect(() => {
    let active = true
    Promise.all([getAllMeetings(), getPupils()])
      .then(([allMeetings, allPupils]) => {
        if (!active) return
        setMeetings(allMeetings)
        setPupils(allPupils)
        setPupilsById(Object.fromEntries(allPupils.map(pupil => [pupil.id, pupil])))
      })
      .catch(() => {
        if (active) setError('שגיאה בטעינת הפגישות')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const exportToExcel = useCallback(() => {
    const headers = ['שם התלמיד', 'כיתה', 'תאריך', 'נושא הפגישה', 'משתתפים', 'סיכום', 'המלצות']
    const rows = sortedMeetings.filter(meeting => {
      if (selectedClass === null) return true
      return pupilsById[meeting.pupil_id]?.className === selectedClass
        && (selectedPupilsInClass.size === 0 || selectedPupilsInClass.has(meeting.pupil_id))
    }).map(meeting => {
      const pupil = pupilsById[meeting.pupil_id]
      return [
        pupil?.name ?? 'לא ידוע',
        pupil ? classLabel(pupil.className) : 'לא ידועה',
        formatMeetingDate(meeting.date),
        meeting.subject,
        parseParticipants(meeting.participants).join(', '),
        meeting.summary,
        meeting.recommendation
      ]
    })
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows])
    worksheet['!cols'] = headers.map((header, col) => ({
      wch: Math.min(48, Math.max(header.length, ...rows.map(row => String(row[col] ?? '').length)) + 2)
    }))
    const workbook = XLSX.utils.book_new()
    workbook.Workbook = { Views: [{ RTL: true }] }
    XLSX.utils.book_append_sheet(workbook, worksheet, 'פגישות')
    XLSX.writeFile(workbook, 'פגישות.xlsx')
  }, [sortedMeetings, pupilsById, selectedClass, selectedPupilsInClass])

  function togglePupilSelection(pupilId: string, checked: boolean) {
    setSelectedPupilIds(current => {
      const next = new Set(current)
      if (checked) next.add(pupilId)
      else next.delete(pupilId)
      return next
    })
  }

  function openMeeting(meeting: Meeting) {
    setDeleteError('')
    setSelectedMeeting(meeting)
  }

  async function handleDeleteMeeting(meeting: Meeting) {
    if (!window.confirm(`למחוק את הפגישה מתאריך ${formatMeetingDate(meeting.date)}?`)) return

    setDeleteError('')
    setDeleting(true)
    try {
      await deleteMeeting(meeting.id)
      setMeetings(current => current.filter(item => item.id !== meeting.id))
      setSelectedMeeting(null)
    } catch {
      setDeleteError('שגיאה במחיקת הפגישה')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="page meetings-page">
      <Navbar searchValue={search} onSearchChange={setSearch} searchPlaceholder="חיפוש פגישות..." onExport={exportToExcel} />
      <h1>פגישות</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? (
        <p>טוען פגישות...</p>
      ) : selectedClass === null ? (
        <section aria-label="בחירת כיתה" className="meeting-card-grid meeting-class-grid">
          {classes.map(className => {
            const pupilCount = filteredPupils.filter(pupil => pupil.className === className).length
            const meetingCount = meetingCountsByClass[className] ?? 0
            return (
              <button
                type="button"
                key={className}
                className="meeting-class-card"
                onClick={() => {
                  setSelectedPupilIds(new Set())
                  setSearchParams({ class: className })
                }}
              >
                <span className="meeting-class-name">{classLabel(className)}</span>
                <span className="lesson-plan-count meeting-class-count">{pupilCount} תלמידים</span>
                <span className="meeting-class-meeting-count">{meetingCountLabel(meetingCount)}</span>
              </button>
            )
          })}
          {classes.length === 0 && (
            <p className="meeting-empty">
              {query ? 'לא נמצאו תלמידים או פגישות מתאימים לחיפוש' : 'אין תלמידים להצגה'}
            </p>
          )}
        </section>
      ) : (
        <section aria-label={`תלמידי ${classLabel(selectedClass)}`}>
          <div className="meeting-class-heading">
            <button type="button" className="meeting-back-button" onClick={() => {
              setSelectedPupilIds(new Set())
              setSearchParams({})
            }}>
              חזרה לכיתות
            </button>
            <h2>{classLabel(selectedClass)}</h2>
          </div>
          <div className="meeting-export-selection">
            {selectedPupilsInClass.size > 0 ? (
              <>
                <span role="status">נבחרו לייצוא {selectedPupilsInClass.size} תלמידים</span>
                <button type="button" onClick={() => setSelectedPupilIds(new Set())}>ביטול הבחירה</button>
              </>
            ) : (
              <span>אפשר לבחור תלמידים לייצוא, או לייצא את כל הכיתה.</span>
            )}
          </div>
          <div className="meeting-card-grid meeting-pupil-grid">
            {pupilsInSelectedClass.map(pupil => {
              const pupilMeetings = meetingsByPupil[pupil.id] ?? []
              return (
                <article className="meeting-pupil-card" key={pupil.id}>
                  <div className="meeting-pupil-heading">
                    <label className="meeting-export-pupil" title="בחירה לייצוא">
                      <input
                        type="checkbox"
                        aria-label={`בחירת ${pupil.name} לייצוא`}
                        checked={selectedPupilsInClass.has(pupil.id)}
                        onChange={event => togglePupilSelection(pupil.id, event.target.checked)}
                      />
                    </label>
                    <h3>{pupil.name}</h3>
                    <button
                      type="button"
                      className="meeting-add-button"
                      aria-label={`הוספת פגישה עבור ${pupil.name}`}
                      title="הוספת פגישה"
                      onClick={() => navigate(`/meetingForm?pupil_id=${encodeURIComponent(pupil.id)}`, { state: { returnTo: '/meetings', returnClass: selectedClass } })}
                    >
                      +
                    </button>
                  </div>
                  {pupilMeetings.length > 0 ? (
                    <ul className="meeting-links">
                      {pupilMeetings.map(meeting => (
                        <li key={meeting.id}>
                          <button type="button" className="meeting-link" onClick={() => openMeeting(meeting)}>
                            {formatMeetingDate(meeting.date)} · {meeting.subject}
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="meeting-no-records">אין פגישות להצגה</p>
                  )}
                </article>
              )
            })}
            {pupilsInSelectedClass.length === 0 && (
              <p className="meeting-empty">
                {query ? 'לא נמצאו תלמידים או פגישות מתאימים לחיפוש בכיתה זו' : 'אין תלמידים להצגה בכיתה זו'}
              </p>
            )}
          </div>
        </section>
      )}
      {selectedMeeting && (
        <div className="modal-overlay" onClick={() => {
          if (!deleting) setSelectedMeeting(null)
        }}>
          <section className="pupil-card meeting-details-card" role="dialog" aria-modal="true" aria-labelledby="meeting-details-title" onClick={event => event.stopPropagation()}>
            <h2 id="meeting-details-title">פרטי פגישה</h2>
            <dl>
              <div><dt>שם התלמיד</dt><dd>{pupilsById[selectedMeeting.pupil_id]?.name ?? 'לא ידוע'}</dd></div>
              <div><dt>כיתה</dt><dd>{pupilsById[selectedMeeting.pupil_id] ? classLabel(pupilsById[selectedMeeting.pupil_id].className) : 'לא ידועה'}</dd></div>
              <div><dt>תאריך</dt><dd>{formatMeetingDate(selectedMeeting.date)}</dd></div>
              <div><dt>נושא הפגישה</dt><dd>{selectedMeeting.subject}</dd></div>
              <div><dt>משתתפים</dt><dd>{parseParticipants(selectedMeeting.participants).join(', ') || 'לא צוינו'}</dd></div>
              <div><dt>סיכום</dt><dd>{selectedMeeting.summary}</dd></div>
              <div><dt>המלצות</dt><dd>{selectedMeeting.recommendation || 'לא צוינו'}</dd></div>
            </dl>
            {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
            <div className="pupil-card-actions">
              <button type="button" disabled={deleting} onClick={() => navigate(`/meetingForm/${selectedMeeting.id}`, { state: { returnTo: '/meetings', returnClass: selectedClass } })}>עריכה</button>
              <button type="button" className="danger" disabled={deleting} onClick={() => handleDeleteMeeting(selectedMeeting)}>
                {deleting ? 'מוחק...' : 'מחק פגישה'}
              </button>
              <button type="button" disabled={deleting} onClick={() => setSelectedMeeting(null)}>סגירה</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
