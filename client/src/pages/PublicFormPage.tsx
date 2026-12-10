import { useEffect, useState, type FormEvent } from 'react'
import ConsentFormFields from '../components/ConsentFormFields'
import { newConsentData } from '../utils/consentFields'
import { isSecureFormConnection, openPublicForm, submitPublicForm } from '../services/formLinkService'
import type { ConsentData } from '../types/ConsentForm'
import { renderConsentOverlay } from '../utils/consentPdf'

export default function PublicFormPage() {
  const [token] = useState(() => window.location.hash.slice(1))
  const [secure] = useState(isSecureFormConnection)
  const [data, setData] = useState<ConsentData | null>(null)
  const [loading, setLoading] = useState(!!token && secure)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState(!secure ? 'לא ניתן למלא את הטופס בחיבור לא מאובטח. יש לפנות לצוות בית הספר.' :
    token ? '' : 'הקישור אינו תקין. יש לפנות לצוות בית הספר לקבלת קישור חדש.')

  useEffect(() => {
    let active = true
    if (!token || !secure) return () => { active = false }
    openPublicForm(token).then(form => {
      if (!active) return
      if (form.form_type !== 'psychological-intervention') throw new Error('סוג הטופס אינו נתמך')
      setData(newConsentData(form.pupil_name, form.class_name))
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'שגיאה בטעינת הטופס')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, secure])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!data || busy) return
    if ((!data.motherSignature && !data.fatherSignature) ||
      Boolean(data.motherName.trim()) !== Boolean(data.motherSignature) ||
      Boolean(data.fatherName.trim()) !== Boolean(data.fatherSignature)) {
      setError('יש למלא שם ולחתום עבור הורה אחד לפחות; לכל שם הורה יש לצרף חתימה.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await renderConsentOverlay(data)
      await submitPublicForm(token, data)
      setSent(true)
      setData(null)
      window.history.replaceState(window.history.state, '', window.location.pathname)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשליחת הטופס. נסו שוב.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="page consent-page" dir="rtl">
    <main className="consent-content">
      <h1>טופס בקשה להתערבות פסיכולוג/ית</h1>
      {loading && <p>טוען את הטופס...</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {sent && <p role="status">הטופס נשלח בהצלחה לבית הספר. תודה!</p>}
      {data && !sent && <form className="consent-form" onSubmit={submit}>
        <p>אם שם התלמיד או הכיתה אינם נכונים, יש לפנות לצוות בית הספר לקבלת קישור חדש.</p>
        <fieldset disabled={busy}>
          <ConsentFormFields data={data} onChange={setData} />
          <button type="submit">{busy ? 'שולח...' : 'שליחת הטופס לבית הספר'}</button>
        </fieldset>
      </form>}
    </main>
  </div>
}
