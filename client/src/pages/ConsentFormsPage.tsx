import { useEffect, useRef, useState } from 'react'
import Navbar from '../components/Navbar'
import { consentFields } from '../utils/consentFields'
import { getPupils } from '../services/pupilService'
import { getConsent, listConsents } from '../services/consentService'
import { createFormLink, listFormLinks, revokeFormLink, formTypes, isSecureFormConnection, type FormLink, type FormType } from '../services/formLinkService'
import type { Pupil } from '../types/Pupil'
import type { ConsentData, ConsentForm, ConsentSummary } from '../types/ConsentForm'
import templateImage from '../assets/consent-template.png'
import { exportConsentPdf, renderConsentOverlay } from '../utils/consentPdf'
import { exportReferralPdf, renderReferralOverlays } from '../utils/referralPdf'
import { personalFields, questionFields, familyFields, type ReferralData } from '../utils/referralFields'
import referralPage1 from '../assets/therapy-referral-page-1.png'
import referralPage2 from '../assets/therapy-referral-page-2.png'
import referralPage3 from '../assets/therapy-referral-page-3.png'
import referralPage4 from '../assets/therapy-referral-page-4.png'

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

function ReferralDocument({ data }: { data: ReferralData }) {
  const [overlays, setOverlays] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    renderReferralOverlays(data).then(canvases => {
      if (active) setOverlays(canvases.map(canvas => canvas.toDataURL('image/png')))
    }).catch(err => {
      if (active) setError(err instanceof Error ? err.message : 'שגיאה בהצגת הטופס')
    })
    return () => { active = false }
  }, [data])
  return <div className="consent-preview">
    {error && <p className="form-error" role="alert">{error}</p>}
    {[referralPage1, referralPage2, referralPage3, referralPage4].map((image, index) =>
      <div className="consent-document" key={image}>
        <img src={image} alt={`תצוגה מקדימה של שאלון ההפניה, עמוד ${index + 1}`} />
        {overlays[index] && <img className="consent-overlay" src={overlays[index]} alt="" />}
      </div>)}
    <details><summary>פרטי השאלון בטקסט</summary>
      <dl>
        <div><dt>תלמיד/ה</dt><dd>{data.pupilName} — {data.className}</dd></div>
        {[...personalFields, ...questionFields].map(field => <div key={field.key}><dt>{field.label}</dt><dd>{data[field.key]}</dd></div>)}
        <div><dt>מצב משפחתי</dt><dd>{data.familyStatus}</dd></div>
        {data.family.map((member, index) => <div key={index}>
          <dt>{index === 0 ? 'אב' : index === 1 ? 'אם' : `אח/ות ${index - 1}`}</dt>
          <dd>{familyFields.map(field => `${field.label}: ${member[field.key] || '—'}`).join(' | ')}</dd>
        </div>)}
        <div><dt>חתימת האם</dt><dd>{data.motherSignature ? 'נחתם' : 'לא נחתם'}</dd></div>
        <div><dt>חתימת האב</dt><dd>{data.fatherSignature ? 'נחתם' : 'לא נחתם'}</dd></div>
      </dl>
    </details>
  </div>
}

function ConsentDialog({ selected, busy, error, onClose, onExport }: {
  selected: ConsentForm
  busy: boolean
  error: string
  onClose: () => void
  onExport: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    dialog.showModal()
    return () => { dialog.close() }
  }, [])

  return (
    <dialog ref={dialogRef} className="consent-dialog" aria-labelledby="consent-dialog-title"
      onCancel={event => { event.preventDefault(); onClose() }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}>
      <div className="consent-dialog-header">
        <h2 id="consent-dialog-title">טופס שמור</h2>
        <button type="button" onClick={onClose}>סגירה</button>
      </div>
      <p>טופס חתום אינו ניתן לעריכה. לתיקון יש ליצור קישור חדש ולחתום מחדש.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={onExport}>ייצוא ל-PDF</button>
      {selected.form_type === 'psychological-intervention'
        ? <ConsentDocument key={selected.id} data={selected.data} />
        : <ReferralDocument key={selected.id} data={selected.data} />}
    </dialog>
  )
}

export default function ConsentFormsPage() {
  const [pupils, setPupils] = useState<Pupil[]>([])
  const [pupilId, setPupilId] = useState('')
  const [pupilSearch, setPupilSearch] = useState('')
  const [pupilListOpen, setPupilListOpen] = useState(false)
  const [activePupilIndex, setActivePupilIndex] = useState(-1)
  const [formType, setFormType] = useState<FormType>('psychological-intervention')
  const [summaries, setSummaries] = useState<ConsentSummary[]>([])
  const [links, setLinks] = useState<FormLink[]>([])
  const [generatedLink, setGeneratedLink] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<ConsentForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [exportError, setExportError] = useState('')
  const formButtonRef = useRef<HTMLButtonElement | null>(null)
  const pupilListRef = useRef<HTMLUListElement>(null)
  const search = pupilSearch.trim().toLocaleLowerCase('he')
  const visiblePupils = pupils.filter(pupil => pupil.name.toLocaleLowerCase('he').includes(search))
  const selectedPupil = pupils.find(pupil => pupil.id === pupilId)

  useEffect(() => {
    if (pupilListOpen && activePupilIndex >= 0) {
      pupilListRef.current?.children[activePupilIndex]?.scrollIntoView({ block: 'nearest' })
    }
  }, [activePupilIndex, pupilListOpen])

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

  function searchPupils(value: string) {
    setPupilSearch(value)
    setPupilListOpen(true)
    setActivePupilIndex(-1)
    if (pupilId) choosePupil('')
  }

  function selectPupil(pupil: Pupil) {
    choosePupil(pupil.id)
    setPupilSearch(pupil.name)
    setPupilListOpen(false)
    setActivePupilIndex(-1)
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

  async function openForm(id: string, button: HTMLButtonElement) {
    formButtonRef.current = button
    setBusy(true)
    setError('')
    setExportError('')
    try {
      const form = await getConsent(id)
      setSelected(form)
    } catch {
      setError('שגיאה בטעינת הטופס')
    } finally {
      setBusy(false)
    }
  }

  function closeForm() {
    setSelected(null)
    requestAnimationFrame(() => {
      if (formButtonRef.current?.isConnected) formButtonRef.current.focus()
    })
  }

  async function exportPdf() {
    if (!selected) return
    setBusy(true)
    setExportError('')
    try {
      if (selected.form_type === 'psychological-intervention') await exportConsentPdf(selected.data)
      else await exportReferralPdf(selected.data)
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'שגיאה ביצירת קובץ ה-PDF')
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
            if (type) {
              setFormType(type.id)
              setGeneratedLink('')
              setNotice('')
            }
          }}>
            {formTypes.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </label>
        <div className="pupil-search" onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setPupilListOpen(false)
            setActivePupilIndex(-1)
          }
        }}>
          <label htmlFor="pupil-search">בחירת תלמיד/ה</label>
          <input id="pupil-search" type="search" role="combobox" autoComplete="off"
            aria-autocomplete="list" aria-expanded={pupilListOpen} aria-controls={pupilListOpen ? 'pupil-options' : undefined}
            aria-activedescendant={pupilListOpen && activePupilIndex >= 0 ? `pupil-option-${visiblePupils[activePupilIndex]?.id}` : undefined}
            value={pupilSearch} disabled={busy} placeholder="הקלידו שם תלמיד/ה"
            onFocus={() => setPupilListOpen(true)}
            onClick={() => setPupilListOpen(true)}
            onChange={event => searchPupils(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                setPupilListOpen(true)
                if (visiblePupils.length) {
                  setActivePupilIndex(index => event.key === 'ArrowDown'
                    ? Math.min(index + 1, visiblePupils.length - 1)
                    : index <= 0 ? visiblePupils.length - 1 : index - 1)
                }
              } else if (event.key === 'Enter' && pupilListOpen && activePupilIndex >= 0) {
                event.preventDefault()
                selectPupil(visiblePupils[activePupilIndex])
              } else if (event.key === 'Escape' && pupilListOpen) {
                event.preventDefault()
                setPupilListOpen(false)
                setActivePupilIndex(-1)
              }
            }} />
          {selectedPupil && <p className="pupil-selected" role="status">נבחר/ה: {selectedPupil.name} – {selectedPupil.className}</p>}
          {pupilListOpen && <div className="pupil-options">
            <ul id="pupil-options" role="listbox" ref={pupilListRef} aria-label="תלמידים מתאימים">
              {visiblePupils.map((pupil, index) => <li key={pupil.id} role="presentation">
                <button id={`pupil-option-${pupil.id}`} role="option" aria-selected={index === activePupilIndex}
                  type="button" tabIndex={-1} onMouseDown={event => event.preventDefault()}
                  onClick={() => selectPupil(pupil)}>{pupil.name} – {pupil.className}</button>
              </li>)}
            </ul>
            {visiblePupils.length === 0 && <p role="status">לא נמצאו תלמידים</p>}
          </div>}
        </div>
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
            {loading ? <p>טוען קישורים...</p> : !links.some(link => link.form_type === formType) ? <p>לא נוצרו קישורים לתלמיד/ה.</p> :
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
            {loading ? <p>טוען טפסים...</p> : !summaries.some(item => item.form_type === formType) ? <p>אין טפסים שמורים לתלמיד/ה.</p> :
              <ul>{summaries.filter(item => item.form_type === formType).map(item => <li key={item.id}>
                <button type="button" disabled={busy} onClick={event => openForm(item.id, event.currentTarget)}>הצגת טופס מתאריך {item.date} (נשמר {new Date(item.created_at).toLocaleString('he-IL')})</button>
              </li>)}</ul>}
          </div>
          {selected && <ConsentDialog selected={selected} busy={busy} error={exportError}
            onClose={closeForm} onExport={exportPdf} />}
        </>}
      </main>
    </div>
  )
}
