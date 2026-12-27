import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Navbar from '../components/Navbar'
import { getStoredUser } from '../services/authService'
import {
  getDashboardUsers, getWeeklyActivity, type ActivityMetric, type DashboardActivity,
  type DashboardUser, type WeeklyActivity, type DashboardMeeting
} from '../services/dashboardService'
import { formTypes } from '../services/formLinkService'
import { parseParticipants } from '../utils/participants'
import logo from '../assets/uziel-logo.png'

const activityMetrics: { key: ActivityMetric; title: string }[] = [
  { key: 'meetings', title: 'פגישות שהשתתפתי בהן' },
  { key: 'forms', title: 'קישורים לטפסים ששלחתי' },
  { key: 'lesson_plans', title: 'מערכי שיעור שהוספתי' },
  { key: 'pupil_updates', title: 'עדכונים בטבלת התלמידים' }
]

const pupilFieldNames: Record<string, string> = {
  name: 'שם תלמיד/ה',
  class: 'כיתה',
  Integration: 'מענים',
  Diagnosis: 'אבחנה',
  Educationalresponse: 'מענה חינוכי',
  Emotionalresponse: 'מענה רגשי',
  Otherresponse: 'מענה נוסף',
  Notes: 'הערות'
}

const linkStatuses = {
  pending: 'ממתין להחזרה',
  used: 'הוחזר',
  revoked: 'בוטל',
  expired: 'פג תוקף',
  superseded: 'החתימה הושלמה'
}

function formatActivityDate(value: string) {
  return new Date(value).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })
}

function ActivityCard({ metric, weeks, activity, onBarClick }: {
  metric: { key: ActivityMetric; title: string }
  weeks: string[]
  activity: WeeklyActivity[]
  onBarClick: (week: string, count: number) => void
}) {
  const currentWeek = weeks[weeks.length - 1]
  const countForWeek = (week: string) =>
    activity.find(item => item.week_start === week && item.metric === metric.key)?.count ?? 0
  const counts = weeks.map(countForWeek)
  const maximum = Math.max(...counts, 1)
  const currentCount = currentWeek ? countForWeek(currentWeek) : 0
  const previousCount = weeks.length > 1 ? countForWeek(weeks[weeks.length - 2]) : 0

  return <article className="activity-card">
    <div className="activity-card-heading">
      <h3>{metric.title}</h3>
      <div>
        <strong className="activity-current-count">{currentCount}</strong>
        <span>השבוע</span>
      </div>
    </div>
    <p className="activity-comparison">בשבוע הקודם: {previousCount}</p>
    <div className="activity-chart" role="img" aria-label={`${metric.title}: ${counts.join(', ')} בשמונת השבועות האחרונים, מהישן לחדש`}>
      {weeks.map((week, index) => {
        const count = counts[index]
        const isCurrent = index === weeks.length - 1
        const date = new Date(`${week}T12:00:00`)
        const label = isCurrent ? 'השבוע' : date.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' })
        return <div className={`activity-week${isCurrent ? ' current' : ''}`} key={week}>
          <span className="activity-week-count">{count}</span>
          <button
            type="button"
            className="activity-bar-track"
            aria-label={`${metric.title}, ${isCurrent ? 'השבוע הנוכחי' : date.toLocaleDateString('he-IL')}: ${count} פריטים`}
            onClick={() => onBarClick(week, count)}
          >
            <div className="activity-bar" style={{ height: count ? `${Math.max(8, count / maximum * 100)}%` : '0%' }} />
          </button>
          <span className="activity-week-label">{label}</span>
        </div>
      })}
    </div>
  </article>
}

export default function Homepage() {
  const navigate = useNavigate()
  const user = getStoredUser()
  const isAdmin = user?.role === 'admin'
  const ownUserId = String(user?.user_id ?? '')
  const [selectedUserId, setSelectedUserId] = useState(ownUserId)
  const [users, setUsers] = useState<DashboardUser[]>([])
  const [userError, setUserError] = useState('')
  const [activity, setActivity] = useState<DashboardActivity | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedBar, setSelectedBar] = useState<{ metric: ActivityMetric; week: string } | null>(null)
  const [selectedMeeting, setSelectedMeeting] = useState<DashboardMeeting | null>(null)

  useEffect(() => {
    let active = true
    if (!isAdmin) return () => { active = false }
    getDashboardUsers()
      .then(result => { if (active) setUsers(result) })
      .catch(err => { if (active) setUserError(err instanceof Error ? err.message : 'שגיאה בטעינת המשתמשים') })
    return () => { active = false }
  }, [isAdmin])

  useEffect(() => {
    let active = true
    const targetUserId = isAdmin ? Number(selectedUserId || ownUserId) : undefined
    getWeeklyActivity(targetUserId)
      .then(result => { if (active) setActivity(result) })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'שגיאה בטעינת הפעילות השבועית') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [isAdmin, ownUserId, selectedUserId])

  const weeklyActivity = activity?.weeks ?? []
  const weeks = [...new Set(weeklyActivity.map(item => item.week_start))]
  const selectedUser = users.find(item => String(item.user_id) === selectedUserId)
  const selectedUserRole = selectedUserId === ownUserId ? user?.role : selectedUser?.role
  const canViewLessonPlans = selectedUserRole === 'admin'
  const visibleMetrics = canViewLessonPlans ? activityMetrics : activityMetrics.filter(metric => metric.key !== 'lesson_plans')
  const selectedUserName = selectedUser?.user_name ??
    (selectedUserId === ownUserId ? user?.user_name : undefined) ?? 'המשתמש הנבחר'

  return (
    <div className="page home-page">
      <Navbar />
      <header className="home-header">
        <div className="home-title-row">
          <h1>מיפוי מענים לתלמידים</h1>
          <h2 className="home-subtitle">בי"ס עוזיאל - קרית שמונה</h2>
        </div>
        <p className="subtitle">
          שלום{user?.user_name ? ` ${user.user_name}` : ''}, כאן אפשר למלא ולעקוב אחר המענים לתלמידים בבית הספר.
        </p>
        <img className="home-logo" src={logo} alt='ביה"ס ממ"ד עוזיאל - תורנ"י מדעי' />
      </header>
      <section className="home-dashboard" aria-labelledby="activity-dashboard-title">
        <div className="activity-dashboard-heading">
          <div>
            <h2 id="activity-dashboard-title">{isAdmin && selectedUserId !== ownUserId ? `פעילות שבועית — ${selectedUserName}` : 'הפעילות השבועית שלי'}</h2>
            <p>השבוע הנוכחי לעומת שבעת השבועות שקדמו לו</p>
          </div>
          <span className="activity-current-key"><span /> השבוע הנוכחי</span>
        </div>
        {isAdmin && <label className="activity-user-picker">הצגת פעילות של משתמש/ת
          <select value={selectedUserId} onChange={event => {
            setSelectedUserId(event.target.value)
            setLoading(true)
            setError('')
            setActivity(null)
          }}>
            <option value={ownUserId}>הפעילות שלי — {user?.user_name ?? ''}</option>
            {users.filter(item => String(item.user_id) !== ownUserId).map(item =>
              <option key={item.user_id} value={item.user_id}>{item.user_name}</option>)}
          </select>
        </label>}
        {userError && isAdmin && <p className="form-error" role="alert">{userError}</p>}
        {loading ? <p role="status">טוען פעילות שבועית...</p>
          : error ? <p className="form-error" role="alert">{error}</p>
            : <>
              <div className="activity-grid">
                {visibleMetrics.map(metric => <ActivityCard
                  key={metric.key}
                  metric={metric}
                  weeks={weeks}
                  activity={weeklyActivity}
                  onBarClick={(week) => setSelectedBar({ metric: metric.key, week })}
                />)}
                <p className="activity-note">קישורי טפסים נספרים לפי הקישורים שיצרת. מעקב אחר עדכוני תלמידים מתחיל ממועד הפעלת המעקב.</p>
              </div>
            </>}
      </section>
      {selectedBar && activity && (() => {
        const metricTitle = activityMetrics.find(item => item.key === selectedBar.metric)?.title ?? 'פעילות'
        const weekDate = new Date(`${selectedBar.week}T12:00:00`)
        const weekLabel = weekDate.toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' })
        return (
          <div className="modal-overlay" onClick={() => setSelectedBar(null)}>
            <section className="pupil-card activity-list-card" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
              <h2>{metricTitle}</h2>
              <p className="activity-list-week">שבוע שהתחיל ב־{weekLabel}</p>
              {selectedBar.metric === 'meetings' && (
                (activity.meetings ?? []).filter(item => item.week_start === selectedBar.week).length
                  ? <ul className="activity-list">
                    {(activity.meetings ?? []).filter(item => item.week_start === selectedBar.week).map(meeting =>
                      <li key={meeting.id}>
                        <button type="button" onClick={() => setSelectedMeeting(meeting)}>
                          <strong>{meeting.subject}</strong>
                          <span>{meeting.pupil_name} ({meeting.class_name}) — {formatActivityDate(meeting.date)}</span>
                        </button>
                      </li>)}
                  </ul>
                  : <p>אין פגישות בשבוע זה.</p>
              )}
              {selectedBar.metric === 'forms' && (
                activity.forms_sent.filter(item => item.week_start === selectedBar.week).length
                  ? <ul className="activity-list">
                    {activity.forms_sent.filter(item => item.week_start === selectedBar.week).map(link =>
                      <li key={link.id}>
                        <button type="button" onClick={() => navigate(`/forms?pupil_id=${encodeURIComponent(link.pupil_id)}&link_id=${encodeURIComponent(link.id)}`)}>
                          <strong>{formTypes.find(type => type.id === link.form_type)?.name ?? 'טופס'}</strong>
                          <span>{link.pupil_name} ({link.class_name}) — {formatActivityDate(link.created_at)} — {linkStatuses[link.status]}</span>
                        </button>
                      </li>)}
                  </ul>
                  : <p>לא נשלחו קישורי טפסים בשבוע זה.</p>
              )}
              {selectedBar.metric === 'lesson_plans' && (
                (activity.lesson_plans ?? []).filter(item => item.week_start === selectedBar.week).length
                  ? <ul className="activity-list">
                    {(activity.lesson_plans ?? []).filter(item => item.week_start === selectedBar.week).map(plan =>
                      <li key={plan.id}>
                        <button type="button" onClick={() => navigate(`/lesson-plans?class=${encodeURIComponent(plan.class_name)}&plan=${encodeURIComponent(plan.id)}`)}>
                          <strong>{plan.subject}</strong>
                          <span>כיתה {plan.class_name} — {formatActivityDate(plan.uploaded_at)}</span>
                        </button>
                      </li>)}
                  </ul>
                  : <p>לא הוספו מערכי שיעור בשבוע זה.</p>
              )}
              {selectedBar.metric === 'pupil_updates' && (
                activity.pupil_changes.filter(item => item.week_start === selectedBar.week).length
                  ? <ul className="activity-list">
                    {activity.pupil_changes.filter(item => item.week_start === selectedBar.week).map(change =>
                      <li key={change.id}>
                        <button type="button" onClick={() => navigate(`/pupilForm/${change.pupil_id}`)}>
                          <strong>{change.action === 'created' ? 'נוסף/ה תלמיד/ה' : 'עודכן כרטיס תלמיד/ה'} — {change.pupil_name}</strong>
                          <span>כיתה {change.class_name} — {formatActivityDate(change.occurred_at)}</span>
                          <span>שדות: {change.changed_fields.map(field => pupilFieldNames[field] ?? field).join(', ') || 'לא זוהו שדות ששונו'}</span>
                        </button>
                      </li>)}
                  </ul>
                  : <p>לא נרשמו עדכוני תלמידים בשבוע זה.</p>
              )}
              <div className="pupil-card-actions">
                <button type="button" onClick={() => setSelectedBar(null)}>סגירה</button>
              </div>
            </section>
          </div>
        )
      })()}
      {selectedMeeting && (
        <div className="modal-overlay modal-top" onClick={() => setSelectedMeeting(null)}>
          <section className="pupil-card meeting-details-card" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}>
            <h2>פרטי פגישה</h2>
            <dl>
              <div><dt>שם התלמיד</dt><dd>{selectedMeeting.pupil_name}</dd></div>
              <div><dt>כיתה</dt><dd>{selectedMeeting.class_name}</dd></div>
              <div><dt>תאריך</dt><dd>{formatActivityDate(selectedMeeting.date)}</dd></div>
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
