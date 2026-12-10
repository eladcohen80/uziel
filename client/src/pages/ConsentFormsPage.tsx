import { useEffect, useState } from 'react'
import Navbar from '../components/Navbar'
import { consentFields } from '../utils/consentFields'
import { getPupils } from '../services/pupilService'
import { getConsent, listConsents } from '../services/consentService'
import { createFormLink, listFormLinks, revokeFormLink, formTypes, isSecureFormConnection, type FormLink, type FormType } from '../services/formLinkService'
import type { Pupil } from '../types/Pupil'
import type { ConsentData, ConsentForm, ConsentSummary } from '../types/ConsentForm'
import templateImage from '../assets/consent-template.png'
import { exportConsentPdf, renderConsentOverlay } from '../utils/consentPdf'

function ConsentDocument({ data }: { data: ConsentData }) {
  const [overlay, setOverlay] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    renderConsentOverlay(data).then(canvas => {
      if (active) setOverlay(canvas.toDataURL('image/png'))
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'שגיאה בהצגת הטופס')
    })
    return () => { active = false }
  }, [data])
  return (
    <div className="consent-preview">
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="consent-document">
        <img src={templateImage} alt="תצוגה מקדימה של טופס הבקשה המקורי" />
        {overlay && <img className="consent-overlay" src={overlay} alt="" />}
      </div>
      <details>
        <summary>פרטי הטופס בטקסט</summary>
        <dl>{consentFields.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{data[field.key]}</dd></div>)}
          <div><dt>מצב משפחתי</dt><dd>{data.familyStatus === 'אחר' ? data.familyStatusOther : data.familyStatus}</dd></div>
          <div><dt>שם האם</dt><dd>{data.motherName || 'לא צוין'}</dd></div>
          <div><dt>חתימת האם</dt><dd>{data.motherSignature ? 'נחתם' : 'לא נחתם'}</dd></div>
          <div><dt>שם האב</dt><dd>{data.fatherName || 'לא צוין'}</dd></div>
          <div><dt>חתימת האב</dt><dd>{data.fatherSignature ? 'נחתם' : 'לא נחתם'}</dd></div>
        </dl>
      </details>
    </div>
  )
}

export default function ConsentFormsPage() {
  const [pupils, setPupils] = useState<Pupil[]>([])
  const [pupilId, setPupilId] = useState('')
  const [formType, setFormType] = useState<FormType>('psychological-intervention')
  const [summaries, setSummaries] = useState<ConsentSummary[]>([])
  const [links, setLinks] = useState<FormLink[]>([])
  const [generatedLink, setGeneratedLink] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<ConsentForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getPupils().then(result => { if (active) setPupils(result) })
      .catch(() => { if (active) setError('שגיאה בטעינת התלמידים') })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    if (pupilId) {
      Promise.all([listConsents(pupilId), listFormLinks(pupilId)])
        .then(([forms, formLinks]) => {
          if (active) {
            setSummaries(forms)
            setLinks(formLinks)
          }
        })
        .catch(() => { if (active) setError('שגיאה בטעינת הטפסים והקישורים') })
        .finally(() => { if (active) setLoading(false) })
    }
    return () => { active = false }
  }, [pupilId])

  function choosePupil(id: string) {
    setPupilId(id)
    setSummaries([])
    setLinks([])
    setGeneratedLink('')
    setNotice('')
    setSelected(null)
    setLoading(!!id)
    setError('')
  }

  async function generateLink() {
    if (!isSecureFormConnection()) {
      setError('אפשר ליצור קישור להורים רק מאתר מאובטח (HTTPS).')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    setGeneratedLink('')
    try {
      const link = await createFormLink(pupilId, formType)
      const { token, ...metadata } = link
      setLinks(previous => [metadata, ...previous])
      setGeneratedLink(`${window.location.origin}/forms/fill#${token}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה ביצירת הקישור')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(generatedLink)
      setNotice('הקישור הועתק. אפשר לשלוח אותו להורים.')
    } catch {
      setError('לא ניתן להעתיק אוטומטית. אפשר לסמן ולהעתיק את הקישור מהשדה.')
    }
  }

  async function refresh() {
    setBusy(true)
    setError('')
    try {
      const [forms, formLinks] = await Promise.all([listConsents(pupilId), listFormLinks(pupilId)])
      setSummaries(forms)
      setLinks(formLinks)
    } catch {
      setError('שגיאה בטעינת הטפסים והקישורים')
    } finally {
      setBusy(false)
    }
  }

  async function revoke(id: string) {
    setBusy(true)
    setError('')
    try {
      await revokeFormLink(id)
      setLinks(await listFormLinks(pupilId))
      setGeneratedLink('')
      setNotice('הקישור בוטל.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בביטול הקישור')
    } finally {
      setBusy(false)
    }
  }

  async function openForm(id: string) {
    setBusy(true)
    setError('')
    try {
      const form = await getConsent(id)
      setSelected(form)
    } catch {
      setError('שגיאה בטעינת הטופס')
    } finally {
      setBusy(false)
    }
  }

  async function exportPdf() {
    if (!selected) return
    setBusy(true)
    setError('')
    try {
      await exportConsentPdf(selected.data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה ביצירת קובץ ה-PDF')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page consent-page" dir="rtl">
      <Navbar />
      <main className="consent-content">
        <h1>טפסים</h1>
        <label>בחירת טופס
          <select value={formType} disabled={busy} onChange={event => {
            const type = formTypes.find(item => item.id === event.target.value)
            if (type) setFormType(type.id)
          }}>
            {formTypes.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </label>
        <label>בחירת תלמיד/ה
          <select value={pupilId} disabled={busy} onChange={event => choosePupil(event.target.value)}>
            <option value="">יש לבחור תלמיד/ה</option>
            {pupils.map(pupil => <option key={pupil.id} value={pupil.id}>{pupil.name} – {pupil.className}</option>)}
          </select>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {pupilId && <>
          <section className="consent-list">
            <h2>קישור להורים</h2>
            <p>הקישור חד־פעמי ותקף לשבעה ימים. כל מי שמחזיק בקישור יוכל לראות את שם התלמיד וכיתתו ולשלוח את הטופס; יש לשלוח אותו להורים בלבד.</p>
            {['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
              <p>כתובת מקומית מיועדת לבדיקה בלבד ואינה זמינה להורים ממכשיר אחר. יש ליצור קישורים מהאתר הציבורי.</p>}
            <button type="button" disabled={busy || loading} onClick={generateLink}>יצירת קישור</button>
            {generatedLink && <div>
              <label>הקישור להורים
                <input type="text" dir="ltr" readOnly value={generatedLink} onFocus={event => event.currentTarget.select()} />
              </label>
              <button type="button" onClick={copyLink}>העתקת הקישור</button>
              <p>הקישור מוצג רק כעת; לאחר סגירת הדף ניתן ליצור קישור חדש.</p>
            </div>}
            <h3>קישורים שנוצרו</h3>
            {loading ? <p>טוען קישורים...</p> : links.length === 0 ? <p>לא נוצרו קישורים לתלמיד/ה.</p> :
              <ul>{links.filter(link => link.form_type === formType).map(link => {
                const status = { used: 'נשלח', revoked: 'בוטל', expired: 'פג תוקף', pending: 'ממתין לשליחה' }[link.status]
                return <li key={link.id}>
                  נוצר {new Date(link.created_at).toLocaleString('he-IL')} — {status} — תוקף עד {new Date(link.expires_at).toLocaleString('he-IL')}
                  {link.status === 'pending' && <button type="button" disabled={busy} onClick={() => revoke(link.id)}>ביטול קישור</button>}
                </li>
              })}</ul>}
          </section>
          <div className="consent-list">
            <h2>טפסים שהתקבלו</h2>
            <button type="button" disabled={busy || loading} onClick={refresh}>רענון</button>
            {loading ? <p>טוען טפסים...</p> : summaries.length === 0 ? <p>אין טפסים שמורים לתלמיד/ה.</p> :
              <ul>{summaries.map(item => <li key={item.id}>
                <button type="button" disabled={busy} onClick={() => openForm(item.id)}>הצגת טופס מתאריך {item.date} (נשמר {new Date(item.created_at).toLocaleString('he-IL')})</button>
              </li>)}</ul>}
          </div>
          {selected && <section>
            <h2>טופס שמור</h2>
            <p>טופס חתום אינו ניתן לעריכה. לתיקון יש ליצור טופס חדש ולחתום מחדש.</p>
            <button type="button" disabled={busy} onClick={exportPdf}>ייצוא ל-PDF</button>
            <ConsentDocument key={selected.id} data={selected.data} />
          </section>}
        </>}
      </main>
    </div>
  )
}
