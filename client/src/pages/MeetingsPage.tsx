import { useEffect, useState } from 'react'
import Navbar from '../components/Navbar'
import { getAllMeetings } from '../services/meetingService'
import { getPupils } from '../services/pupilService'
import type { Meeting } from '../types/Meeting'
import type { Pupil } from '../types/Pupil'
import { classLabel } from '../utils/grades'
import { parseParticipants } from '../utils/participants'

function formatMeetingDate(date: string): string {
  return new Date(date).toLocaleDateString('he-IL')
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [pupilsById, setPupilsById] = useState<Record<string, Pupil>>({})
  const [selectedMeeting, setSelectedMeeting] = useState<Meeting | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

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

  return (
    <div className="page meetings-page">
      <Navbar />
      <h1>פגישות</h1>
      {error && <p className="form-error" role="alert">{error}</p>}
      {loading ? (
        <p>טוען פגישות...</p>
      ) : (
        <div className="table-wrap meetings-table-wrap">
          <table className="meetings-table">
            <thead>
              <tr>
                <th scope="col">שם התלמיד</th>
                <th scope="col">כיתה</th>
                <th scope="col">תאריך</th>
                <th scope="col">נושא הפגישה</th>
                <th scope="col">פרטים</th>
              </tr>
            </thead>
            <tbody>
              {meetings.map(meeting => {
                const pupil = pupilsById[meeting.pupil_id]
                return (
                  <tr key={meeting.id}>
                    <td data-label="שם התלמיד">{pupil?.name ?? 'לא ידוע'}</td>
                    <td data-label="כיתה">{pupil ? classLabel(pupil.className) : 'לא ידועה'}</td>
                    <td data-label="תאריך">{formatMeetingDate(meeting.date)}</td>
                    <td data-label="נושא הפגישה">{meeting.subject}</td>
                    <td data-label="פרטים">
                      <button type="button" onClick={() => setSelectedMeeting(meeting)}>הצגת פרטים</button>
                    </td>
                  </tr>
                )
              })}
              {meetings.length === 0 && (
                <tr><td colSpan={5} className="empty">אין פגישות להצגה</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {selectedMeeting && (
        <div className="modal-overlay" onClick={() => setSelectedMeeting(null)}>
          <section className="pupil-card" role="dialog" aria-modal="true" aria-labelledby="meeting-details-title" onClick={event => event.stopPropagation()}>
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
