import { useEffect, useState } from 'react'
import Navbar from '../components/Navbar'
import { getStoredUser } from '../services/authService'
import {
  getDashboardUsers, getWeeklyActivity, type ActivityMetric, type DashboardActivity,
  type DashboardUser, type WeeklyActivity
} from '../services/dashboardService'
import { formTypes } from '../services/formLinkService'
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

function ActivityCard({ metric, weeks, activity }: {
  metric: { key: ActivityMetric; title: string }
  weeks: string[]
  activity: WeeklyActivity[]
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
          <div className="activity-bar-track">
            <div className="activity-bar" style={{ height: count ? `${Math.max(8, count / maximum * 100)}%` : '0%' }} />
          </div>
          <span className="activity-week-label">{label}</span>
        </div>
      })}
    </div>
  </article>
}

export default function Homepage() {
  const user = getStoredUser()
  const isAdmin = user?.role === 'admin'
  const ownUserId = String(user?.user_id ?? '')
  const [selectedUserId, setSelectedUserId] = useState(ownUserId)
  const [users, setUsers] = useState<DashboardUser[]>([])
  const [userError, setUserError] = useState('')
  const [activity, setActivity] = useState<DashboardActivity | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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
        <h1>מיפוי מענים לתלמידים</h1>
        <h2 className="home-subtitle">בי"ס עוזיאל - קרית שמונה</h2>
        <p className="subtitle">
          שלום{user?.user_name ? ` ${user.user_name}` : ''}, ברוכים הבאים למערכת מיפוי המענים לתלמידים.
          <br />
          כאן תוכלו למלא ולעקוב אחר המענים השונים הניתנים לתלמידים בבית הספר.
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
                {visibleMetrics.map(metric => <ActivityCard key={metric.key} metric={metric} weeks={weeks} activity={weeklyActivity} />)}
                <p className="activity-note">קישורי טפסים נספרים לפי הקישורים שיצרת. מעקב אחר עדכוני תלמידים מתחיל ממועד הפעלת המעקב.</p>
              </div>
              {isAdmin && activity && <div className="activity-details-grid">
                <article className="activity-details-card">
                  <h3>קישורי טפסים שנשלחו</h3>
                  {!activity.forms_sent.length ? <p>לא נוצרו קישורים בשמונת השבועות האחרונים.</p> :
                    <ul>{activity.forms_sent.map(link => <li key={link.id}>
                      <strong>{formTypes.find(type => type.id === link.form_type)?.name ?? 'טופס'}</strong>
                      {' — '}{link.second_signature ? 'חתימת הורה נוסף' : 'מילוי חדש'}
                      {' לתלמיד/ה '}{link.pupil_name} ({link.class_name})
                      {' — '}{formatActivityDate(link.created_at)}
                      {' — '}{linkStatuses[link.status]}
                    </li>)}</ul>}
                </article>
                <article className="activity-details-card">
                  <h3>שינויים בטבלת התלמידים</h3>
                  {!activity.pupil_changes.length ? <p>לא נרשמו שינויים בשמונת השבועות האחרונים.</p> :
                    <ul>{activity.pupil_changes.map(change => <li key={change.id}>
                      <strong>{change.action === 'created' ? 'נוסף/ה תלמיד/ה' : 'עודכן כרטיס תלמיד/ה'}</strong>
                      {' — '}{change.pupil_name} ({change.class_name})
                      {' — '}{formatActivityDate(change.occurred_at)}
                      <div>שדות: {change.changed_fields.map(field => pupilFieldNames[field] ?? field).join(', ') || 'לא זוהו שדות ששונו'}</div>
                    </li>)}</ul>}
                </article>
                <p className="activity-note">הרשימות מציגות עד 100 פעולות אחרונות בכל סוג, מתוך שמונת השבועות המוצגים.</p>
              </div>}
            </>}
      </section>
    </div>
  )
}
