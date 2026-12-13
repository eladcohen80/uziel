import { useEffect, useState, type FormEvent } from 'react'
import ConsentFormFields from '../components/ConsentFormFields'
import ReferralFormFields from '../components/ReferralFormFields'
import SignaturePad from '../components/SignaturePad'
import { newConsentData } from '../utils/consentFields'
import { isSecureFormConnection, openPublicForm, submitPublicForm, submitSecondSignature, type SignatureField } from '../services/formLinkService'
import type { ConsentData } from '../types/ConsentForm'
import { renderConsentOverlay } from '../utils/consentPdf'
import { newReferralData, type ReferralData } from '../utils/referralFields'
import { renderReferralOverlays } from '../utils/referralPdf'
import { formTypes } from '../services/formLinkService'

type PublicForm = { formType: 'psychological-intervention'; data: ConsentData } |
  { formType: 'therapy-referral'; data: ReferralData }

export default function PublicFormPage() {
  const [token] = useState(() => window.location.hash.slice(1))
  const [secure] = useState(isSecureFormConnection)
  const [form, setForm] = useState<PublicForm | null>(null)
  const [signatureField, setSignatureField] = useState<SignatureField | null>(null)
  const [signature, setSignature] = useState('')
  const [signatureVersion, setSignatureVersion] = useState(0)
  const [signerName, setSignerName] = useState('')
  const [signerNameEditable, setSignerNameEditable] = useState(false)
  const [loading, setLoading] = useState(!!token && secure)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [awaitingSecondSignature, setAwaitingSecondSignature] = useState(false)
  const [error, setError] = useState(!secure ? 'לא ניתן למלא את הטופס בחיבור לא מאובטח. יש לפנות לצוות בית הספר.' :
    token ? '' : 'הקישור אינו תקין. יש לפנות לצוות בית הספר לקבלת קישור חדש.')

  useEffect(() => {
    let active = true
    if (!token || !secure) return () => { active = false }
    openPublicForm(token).then(form => {
      if (!active) return
      if (form.mode === 'second-signature') {
        setSignatureField(form.signature_field)
        const name = form.data[form.signature_field === 'motherSignature' ? 'motherName' : 'fatherName']
        setSignerName(name)
        setSignerNameEditable(!name.trim())
        if (form.form_type === 'psychological-intervention') {
          setForm({ formType: form.form_type, data: form.data })
        } else {
          setForm({ formType: form.form_type, data: form.data })
        }
      } else if (form.form_type === 'psychological-intervention') {
        setForm({ formType: form.form_type, data: newConsentData(form.pupil_name, form.class_name) })
      } else if (form.form_type === 'therapy-referral') {
        setForm({ formType: form.form_type, data: newReferralData(form.pupil_name, form.class_name) })
      } else {
        throw new Error('סוג הטופס אינו נתמך')
      }
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'שגיאה בטעינת הטופס')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [token, secure])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!form || busy) return
    const data = form.data
    if (signatureField) {
      if (!signerName.trim()) {
        setError('יש למלא את שם ההורה החותם.')
        return
      }
      if (!signature) {
        setError('יש לחתום לפני שליחת הטופס.')
        return
      }
      setBusy(true)
      setError('')
      try {
        const nameField = signatureField === 'motherSignature' ? 'motherName' : 'fatherName'
        if (form.formType === 'psychological-intervention') {
          await renderConsentOverlay({ ...form.data, [nameField]: signerName, [signatureField]: signature })
        } else {
          await renderReferralOverlays({ ...form.data, [nameField]: signerName, [signatureField]: signature })
        }
        await submitSecondSignature(token, signature, signerName)
        setSent(true)
        setForm(null)
        setSignature('')
        window.history.replaceState(window.history.state, '', window.location.pathname)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'שגיאה בשמירת החתימה. נסו שוב.')
      } finally {
        setBusy(false)
      }
      return
    }
    if (form.formType === 'psychological-intervention' && ((!data.motherSignature && !data.fatherSignature) ||
      (data.motherSignature && !data.motherName.trim()) ||
      (data.fatherSignature && !data.fatherName.trim()))) {
      setError('יש למלא שם ולחתום עבור הורה אחד לפחות; לכל חתימה יש לציין שם.')
      return
    }
    if (form.formType === 'therapy-referral' && !data.motherSignature && !data.fatherSignature) {
      setError('יש לצרף חתימת הורה אחד לפחות.')
      return
    }
    setBusy(true)
    setError('')
    try {
      if (form.formType === 'psychological-intervention') {
        await renderConsentOverlay(form.data)
        await submitPublicForm(token, form.formType, form.data)
      } else {
        const submission = form.data.familyStatus === 'גרושים'
          ? form.data : { ...form.data, custody: '', visitation: '' }
        await renderReferralOverlays(submission)
        await submitPublicForm(token, form.formType, submission)
        setAwaitingSecondSignature(submission.familyStatus === 'גרושים' &&
          (!submission.motherSignature || !submission.fatherSignature))
      }
      setSent(true)
      setForm(null)
      window.history.replaceState(window.history.state, '', window.location.pathname)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשליחת הטופס. נסו שוב.')
    } finally {
      setBusy(false)
    }
  }

  const signerNameInput = signatureField ? {
    field: signatureField === 'motherSignature' ? 'motherName' as const : 'fatherName' as const,
    value: signerName,
    editable: signerNameEditable,
    onChange: (value: string) => {
      setSignerName(value)
      if (signature) {
        setSignature('')
        setSignatureVersion(version => version + 1)
      }
    }
  } : undefined

  return <div className="page consent-page" dir="rtl">
    <main className="consent-content">
      <h1>{formTypes.find(type => type.id === form?.formType)?.name ?? 'טופס להורים'}</h1>
      {loading && <p>טוען את הטופס...</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {sent && <p role="status">{signatureField ? 'החתימה נוספה לטופס ונשלחה לבית הספר. תודה!' :
        awaitingSecondSignature ? 'הטופס נשלח לבית הספר אך אינו שלם עד לחתימת ההורה השני. צוות בית הספר יוכל לשלוח לו קישור נפרד.' :
          'הטופס נשלח לבית הספר. אם נדרשת חתימה נוספת, צוות בית הספר יוכל לשלוח קישור להורה השני.'}</p>}
      {form && !sent && <form className="consent-form" onSubmit={submit}>
        {signatureField
          ? <p>הטופס מולא ונחתם על ידי ההורה הראשון. יש לקרוא אותו לפני החתימה. אפשר למלא את שם ההורה החותם אם הוא חסר; יתר הפרטים נעולים. שינוי השם לאחר החתימה ינקה את החתימה. חתימה על המסך אינה מאמתת את זהות החותם.</p>
          : <p>אם שם התלמיד או הכיתה אינם נכונים, יש לפנות לצוות בית הספר לקבלת קישור חדש.</p>}
        <fieldset disabled={busy}>
          <fieldset>
            {form.formType === 'psychological-intervention'
              ? <ConsentFormFields data={form.data} readOnly={!!signatureField} signerName={signerNameInput} onChange={data => setForm({ formType: form.formType, data })} />
              : <ReferralFormFields data={form.data} readOnly={!!signatureField} signerName={signerNameInput} onChange={data => setForm({ formType: form.formType, data })} />}
          </fieldset>
          {signatureField && <>
            <p>יש למלא את שם ההורה החותם ולחתום.</p>
            <SignaturePad key={signatureVersion} label={signatureField === 'motherSignature' ? 'חתימת האם' : 'חתימת האב'}
              signed={!!signature} onChange={setSignature} />
          </>}
          <button type="submit">{busy ? 'שולח...' : signatureField ? 'שליחת החתימה' : 'שליחת הטופס לבית הספר'}</button>
        </fieldset>
      </form>}
    </main>
  </div>
}
