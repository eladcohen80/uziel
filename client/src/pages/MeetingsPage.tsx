import { useCallback, useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import Navbar from '../components/Navbar'
import SortableTh from '../components/SortableTh'
import { useTableSort } from '../hooks/useTableSort'
import { getAllMeetings } from '../services/meetingService'
import { getPupils } from '../services/pupilService'
import type { Meeting } from '../types/Meeting'
import type { Pupil } from '../types/Pupil'
import { classLabel, classSortIndex } from '../utils/grades'
import { parseParticipants } from '../utils/participants'

type MeetingSortKey = 'name' | 'className' | 'date' | 'subject'

function formatMeetingDate(date: string): string {
  return new Date(date).toLocaleDateString('he-IL')
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [pupilsById, setPupilsById] = useState<Record<string, Pupil>>({})
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null)
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const { sortColumn, sortDir, toggleSort } = useTableSort<MeetingSortKey>('date', 'desc')
  const query = search.trim().toLocaleLowerCase('he')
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
  const sortedMeetings = useMemo(() => [...filteredMeetings].sort((a, b) => {
    const aPupil = pupilsById[a.pupil_id]
    const bPupil = pupilsById[b.pupil_id]
    let comparison = 0
    if (sortColumn === 'date') {
      comparison = new Date(a.date).getTime() - new Date(b.date).getTime()
    } else if (sortColumn === 'name') {
      comparison = (aPupil?.name ?? '').localeCompare(bPupil?.name ?? '', 'he')
    } else if (sortColumn === 'subject') {
      comparison = a.subject.localeCompare(b.subject, 'he')
    } else {
      comparison = classSortIndex(aPupil?.className ?? '') - classSortIndex(bPupil?.className ?? '')
        || (aPupil?.className ?? '').localeCompare(bPupil?.className ?? '', 'he')
    }
    return sortDir === 'asc' ? comparison : -comparison
  }), [filteredMeetings, pupilsById, sortColumn, sortDir])

  useEffect(() => {
    let active = true
    Promise.all([getAllMeetings(), getPupils()])
      .then(([allMeetings, pupils]) => {
        if (!active) return
        setMeetings([...allMeetings].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()))
        setPupilsById(Object.fromEntries(pupils.map(pupil => [pupil.id, pupil])))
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
    const rows = sortedMeetings.map(meeting => {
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
  }, [sortedMeetings, pupilsById])

  function openMeeting(meeting: Meeting) {
    setSelectedMeeting(meeting)
  }

  return (
    <div className="page meetings-page">
      <Navbar />
      <h1>פגישות</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? (
        <p>טוען פגישות...</p>
      ) : (
        <>
        <div className="meetings-toolbar">
          <label>
            חיפוש:
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="שם, כיתה, תאריך, נושא או פרטים..."
            />
          </label>
          <button type="button" onClick={exportToExcel} disabled={sortedMeetings.length === 0}>ייצוא לאקסל</button>
        </div>
        <div className="table-wrap meetings-table-wrap">
          <table className="meetings-table">
            <thead>
              <tr>
                <SortableTh label="שם התלמיד" column="name" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="כיתה" column="className" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="תאריך" column="date" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="נושא הפגישה" column="subject" sortColumn={sortColumn} sortDir={sortDir} onSort={toggleSort} />
                <th scope="col">פרטים</th>
              </tr>
            </thead>
            <tbody>
              {sortedMeetings.map(meeting => {
                const pupil = pupilsById[meeting.pupil_id]
                return (
                  <tr
                    key={meeting.id}
                    className="meeting-row"
                    tabIndex={0}
                    aria-label={`פרטי פגישה: ${pupil?.name ?? 'לא ידוע'}, ${formatMeetingDate(meeting.date)}`}
                    onClick={() => openMeeting(meeting)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        openMeeting(meeting)
                      }
                    }}
                  >
                    <td data-label="שם התלמיד">{pupil?.name ?? 'לא ידוע'}</td>
                    <td data-label="כיתה">{pupil ? classLabel(pupil.className) : 'לא ידועה'}</td>
                    <td data-label="תאריך">{formatMeetingDate(meeting.date)}</td>
                    <td data-label="נושא הפגישה">{meeting.subject}</td>
                    <td data-label="פרטים">
                      <button type="button" className="meetings-details-button" onClick={event => {
                        event.stopPropagation()
                        openMeeting(meeting)
                      }}>הצגת פרטים</button>
                    </td>
                  </tr>
                )
              })}
              {sortedMeetings.length === 0 && (
                <tr><td colSpan={5} className="empty">{query ? 'לא נמצאו פגישות מתאימות לחיפוש' : 'אין פגישות להצגה'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        </>
      )}
      {selectedMeeting && (
        <div className="modal-overlay" onClick={() => setSelectedMeeting(null)}>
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
            <div className="pupil-card-actions">
              <button type="button" onClick={() => setSelectedMeeting(null)}>סגירה</button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
