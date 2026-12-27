import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import Navbar from '../components/Navbar'
import { consentFields } from '../utils/consentFields'
import { getPupils } from '../services/pupilService'
import { getConsent, listConsents, saveSchoolReferral } from '../services/consentService'
import { createFormLink, createSecondSignatureLink, listFormLinks, listUnreturnedFormLinks, revokeFormLink, formTypes, isSecureFormConnection, type FormLink, type FormType, type UnreturnedFormLink } from '../services/formLinkService'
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
import SchoolReferralFields from '../components/SchoolReferralFields'
import { newSchoolReferralData, schoolAbilities, schoolBehaviors, schoolPersonalFields, schoolQuestions, type SchoolReferralData } from '../utils/schoolReferralFields'
import { downloadSchoolReferralPdf, makeSchoolReferralPdf } from '../utils/schoolReferralPdf'

function SchoolReferralDocument({ data }: { data: SchoolReferralData }) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    let objectUrl = ''
    makeSchoolReferralPdf(data).then(bytes => {
      if (active) {
        objectUrl = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }))
        setUrl(objectUrl)
      }
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : 'שגיאה בהצגת הטופס') })
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [data])
  return <div className="consent-preview">
    {error && <p className="form-error" role="alert">{error}</p>}
    {url && <iframe title="תצוגה מקדימה של שאלון בית הספר" src={url} style={{ width: '100%', height: '75vh', border: 0 }} />}
    <details><summary>פרטי השאלון בטקסט</summary>
      <dl>
        <div><dt>תלמיד/ה</dt><dd>{data.pupilName} — {data.className}</dd></div>
        <div><dt>תאריך</dt><dd>{data.date}</dd></div>
        {schoolPersonalFields.map((label, index) => <div key={label}><dt>{label}</dt><dd>{data.personal[index] || '—'}</dd></div>)}
        {schoolQuestions.map((label, index) => <div key={label}><dt>{label}</dt><dd>{data.answers[index] || '—'}</dd></div>)}
        {[...schoolBehaviors, ...schoolAbilities].map((label, index) => <div key={label}>
          <dt>{label === 'אחר' && data.otherBehavior ? `אחר: ${data.otherBehavior}` : label}</dt>
          <dd>דירוג: {data.ratings[index] || '—'}; הערות: {data.notes[index] || '—'}</dd>
        </div>)}
        <div><dt>חתימה</dt><dd>{data.signature ? 'נחתם' : 'לא נחתם'}</dd></div>
      </dl>
    </details>
  </div>
}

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
          <div><dt>שם האם</dt><dd>{data.motherName || (data.motherSignature ? 'יש לבדוק באזור החתימה' : 'לא צוין')}</dd></div>
          <div><dt>חתימת האם</dt><dd>{data.motherSignature ? 'נחתם' : 'לא נחתם'}</dd></div>
          <div><dt>שם האב</dt><dd>{data.fatherName || (data.fatherSignature ? 'יש לבדוק באזור החתימה' : 'לא צוין')}</dd></div>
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

function ConsentDialog({ selected, busy, error, secondLink, secondLinkNotice, onClose, onExport, onCreateSecondLink, onCopySecondLink }: {
  selected: ConsentForm
  busy: boolean
  error: string
  secondLink: string
  secondLinkNotice: string
  onClose: () => void
  onExport: () => void
  onCreateSecondLink: () => void
  onCopySecondLink: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const missingSignature = selected.form_type !== 'school-therapy-referral' &&
    Boolean(selected.data.motherSignature) !== Boolean(selected.data.fatherSignature)
  const incompleteReferral = selected.form_type === 'therapy-referral' &&
    selected.data.familyStatus === 'גרושים' && missingSignature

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
      <p>{selected.form_type === 'school-therapy-referral' ? 'טופס שמור אינו ניתן לעריכה. לתיקון יש למלא טופס חדש.' : 'טופס חתום אינו ניתן לעריכה. לתיקון יש ליצור קישור חדש ולחתום מחדש.'}</p>
      {incompleteReferral && <p role="status">הטופס אינו שלם: נדרשת חתימת ההורה השני.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" disabled={busy} onClick={onExport}>{incompleteReferral ? 'ייצוא טופס חלקי ל-PDF' : 'ייצוא ל-PDF'}</button>
      {missingSignature && <section>
        <p>ניתן לשלוח להורה השני קישור חד־פעמי להוספת שמו, אם חסר, וחתימתו. כל מי שמחזיק בקישור יוכל לראות את כל פרטי הטופס החתום, ללא אימות זהות. יש לשלוח אותו רק להורה המתאים.</p>
        <button type="button" disabled={busy} onClick={onCreateSecondLink}>יצירת קישור לחתימת ההורה השני</button>
        {secondLink && <div>
          <label>קישור לחתימת ההורה השני
            <input type="text" dir="ltr" readOnly value={secondLink} onFocus={event => event.currentTarget.select()} />
          </label>
          <button type="button" onClick={onCopySecondLink}>העתקת הקישור</button>
          <p>הקישור תקף לשבעה ימים ומוצג רק כעת.</p>
        </div>}
        {secondLinkNotice && <p role="status">{secondLinkNotice}</p>}
      </section>}
      {selected.form_type === 'psychological-intervention'
        ? <ConsentDocument key={selected.id} data={selected.data} />
        : selected.form_type === 'therapy-referral'
          ? <ReferralDocument key={selected.id} data={selected.data} />
          : <SchoolReferralDocument key={selected.id} data={selected.data} />}
    </dialog>
  )
}

export default function ConsentFormsPage() {
  const [searchParams] = useSearchParams()
  const [pupils, setPupils] = useState<Pupil[]>([])
  const [pupilId, setPupilId] = useState('')
  const [pupilSearch, setPupilSearch] = useState('')
  const [pupilListOpen, setPupilListOpen] = useState(false)
  const [activePupilIndex, setActivePupilIndex] = useState(-1)
  const [formType, setFormType] = useState<FormType>('psychological-intervention')
  const [summaries, setSummaries] = useState<ConsentSummary[]>([])
  const [links, setLinks] = useState<FormLink[]>([])
  const [unreturnedLinks, setUnreturnedLinks] = useState<UnreturnedFormLink[]>([])
  const [unreturnedLoading, setUnreturnedLoading] = useState(true)
  const [unreturnedError, setUnreturnedError] = useState('')
  const [generatedLink, setGeneratedLink] = useState('')
  const [secondLink, setSecondLink] = useState('')
  const [secondLinkNotice, setSecondLinkNotice] = useState('')
  const [notice, setNotice] = useState('')
  const [selected, setSelected] = useState<ConsentForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [exportError, setExportError] = useState('')
  const [schoolForm, setSchoolForm] = useState<SchoolReferralData | null>(null)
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
    getPupils().then(result => {
      if (!active) return
      setPupils(result)
      const requestedPupilId = searchParams.get('pupil_id')
      if (requestedPupilId) {
        const requestedPupil = result.find(pupil => pupil.id === requestedPupilId)
        if (requestedPupil) {
          choosePupil(requestedPupil.id)
          setPupilSearch(requestedPupil.name)
        }
      }
    })
      .catch(() => { if (active) setError('שגיאה בטעינת התלמידים') })
    return () => { active = false }
  }, [searchParams])

  useEffect(() => {
    let active = true
    listUnreturnedFormLinks()
      .then(result => { if (active) setUnreturnedLinks(result) })
      .catch(err => { if (active) setUnreturnedError(err instanceof Error ? err.message : 'שגיאה בטעינת הטפסים שטרם הוחזרו') })
      .finally(() => { if (active) setUnreturnedLoading(false) })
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
            const requestedLinkId = searchParams.get('link_id')
            if (requestedLinkId) {
              window.requestAnimationFrame(() => {
                document.getElementById(`form-link-${requestedLinkId}`)?.scrollIntoView({ block: 'center' })
              })
            }
          }
        })
        .catch(() => { if (active) setError('שגיאה בטעינת הטפסים והקישורים') })
        .finally(() => { if (active) setLoading(false) })
    }
    return () => { active = false }
  }, [pupilId, searchParams])

  function choosePupil(id: string) {
    setPupilId(id)
    setSummaries([])
    setLinks([])
    setGeneratedLink('')
    setNotice('')
    setSelected(null)
    setSecondLink('')
    setSecondLinkNotice('')
    setSchoolForm(null)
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

  async function refreshUnreturnedLinks() {
    setUnreturnedLoading(true)
    setUnreturnedError('')
    try {
      setUnreturnedLinks(await listUnreturnedFormLinks())
    } catch (err) {
      setUnreturnedError(err instanceof Error ? err.message : 'שגיאה בטעינת הטפסים שטרם הוחזרו')
    } finally {
      setUnreturnedLoading(false)
    }
  }

  async function generateLink() {
    if (formType === 'school-therapy-referral') return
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
      if (selectedPupil) {
        setUnreturnedLinks(previous => [
          { ...metadata, status: 'pending', pupil_name: selectedPupil.name, class_name: selectedPupil.className },
          ...previous.filter(item => item.id !== metadata.id)
        ])
      }
      setGeneratedLink(`${window.location.origin}/forms/fill#${token}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה ביצירת הקישור')
    } finally {
      setBusy(false)
    }
  }

  async function submitSchoolForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!schoolForm || busy) return
    setBusy(true)
    setError('')
    try {
      await makeSchoolReferralPdf(schoolForm)
      await saveSchoolReferral(pupilId, schoolForm)
      setSchoolForm(null)
      setNotice('הטופס נשמר בהצלחה.')
      try {
        setSummaries(await listConsents(pupilId))
      } catch {
        setError('הטופס נשמר, אך טעינת רשימת הטפסים נכשלה. ניתן לרענן אותה.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'שגיאה בשמירת הטופס')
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

  async function generateSecondLink() {
    if (!selected || selected.form_type === 'school-therapy-referral') return
    if (!isSecureFormConnection()) {
      setExportError('אפשר ליצור קישור להורים רק מאתר מאובטח (HTTPS).')
      return
    }
    setBusy(true)
    setExportError('')
    setSecondLinkNotice('')
    setSecondLink('')
    try {
      const link = await createSecondSignatureLink(selected.id)
      const { token, ...metadata } = link
      setLinks(previous => [metadata, ...previous])
      setSecondLink(`${window.location.origin}/forms/fill#${token}`)
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'שגיאה ביצירת הקישור')
    } finally {
      setBusy(false)
    }
  }

  async function copySecondLink() {
    try {
      await navigator.clipboard.writeText(secondLink)
      setSecondLinkNotice('הקישור הועתק. יש לשלוח אותו רק להורה השני.')
    } catch {
      setExportError('לא ניתן להעתיק אוטומטית. אפשר לסמן ולהעתיק את הקישור מהשדה.')
    }
  }

  async function refresh() {
    setBusy(true)
    setError('')
    try {
      const [forms, formLinks] = await Promise.all([listConsents(pupilId), listFormLinks(pupilId)])
      setSummaries(forms)
      setLinks(formLinks)
      void refreshUnreturnedLinks()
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
      setUnreturnedLinks(previous => previous.filter(link => link.id !== id))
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
    setSecondLink('')
    setSecondLinkNotice('')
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
    setSecondLink('')
    setSecondLinkNotice('')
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
      else if (selected.form_type === 'therapy-referral') await exportReferralPdf(selected.data)
      else downloadSchoolReferralPdf(await makeSchoolReferralPdf(selected.data))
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
          <select value={formType} disabled={busy || !!schoolForm} onChange={event => {
            const type = formTypes.find(item => item.id === event.target.value)
            if (type) {
              setFormType(type.id)
              setGeneratedLink('')
              setNotice('')
              setSchoolForm(null)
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
            value={pupilSearch} disabled={busy || !!schoolForm} placeholder="הקלידו שם תלמיד/ה"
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
        <section className="unreturned-forms" aria-labelledby="unreturned-forms-title">
          <div className="unreturned-forms-heading">
            <h2 id="unreturned-forms-title">טפסים שנשלחו וטרם הוחזרו</h2>
            <button type="button" disabled={unreturnedLoading} onClick={refreshUnreturnedLinks}>רענון</button>
          </div>
          {unreturnedLoading ? <p role="status">טוען מעקב טפסים...</p>
            : unreturnedError ? <p className="form-error" role="alert">{unreturnedError}</p>
              : unreturnedLinks.length === 0 ? <p>אין טפסים שממתינים להחזרה.</p>
                : <ul>{unreturnedLinks.map(link => <li className="form-pending-warning" role="status" key={link.id}>
                  טופס {formTypes.find(type => type.id === link.form_type)?.name ?? 'טופס'} לתלמיד/ה {link.pupil_name} נשלח וטרם הוחזר.
                  {link.status === 'expired' && ' הקישור פג תוקף.'}
                  {' נוצר '}{new Date(link.created_at).toLocaleString('he-IL')}.
                </li>)}</ul>}
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        {pupilId && <>
          {formType === 'school-therapy-referral' ? <section className="consent-list">
            {!schoolForm
              ? <button type="button" disabled={busy || loading || !selectedPupil}
                  onClick={() => selectedPupil && setSchoolForm(newSchoolReferralData(selectedPupil.name, selectedPupil.className))}>מילוי טופס</button>
              : <form className="consent-form" onSubmit={submitSchoolForm}>
                  <fieldset disabled={busy}>
                    <SchoolReferralFields data={schoolForm} onChange={setSchoolForm} />
                    <button type="submit">{busy ? 'שומר...' : 'שמירת הטופס'}</button>
                    <button type="button" onClick={() => setSchoolForm(null)}>ביטול</button>
                  </fieldset>
                </form>}
          </section> : <section className="consent-list">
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
                const status = { used: 'נשלח', revoked: 'בוטל', expired: 'פג תוקף', pending: 'נשלח — ממתין להחזרה', superseded: 'הטופס כבר נחתם' }[link.status]
                return <li key={link.id} id={`form-link-${link.id}`}>
                  {link.consent_form_id ? 'חתימת הורה נוסף' : 'מילוי טופס חדש'} — נוצר {new Date(link.created_at).toLocaleString('he-IL')} — {status} — תוקף עד {new Date(link.expires_at).toLocaleString('he-IL')}
                  {link.status === 'pending' && <button type="button" disabled={busy} onClick={() => revoke(link.id)}>ביטול קישור</button>}
                </li>
              })}</ul>}
          </section>}
          <div className="consent-list">
            <h2>טפסים שהתקבלו</h2>
            <button type="button" disabled={busy || loading} onClick={refresh}>רענון</button>
            {loading ? <p>טוען טפסים...</p> : !summaries.some(item => item.form_type === formType) ? <p>אין טפסים שמורים לתלמיד/ה.</p> :
              <ul>{summaries.filter(item => item.form_type === formType).map(item => <li key={item.id}>
                <button type="button" disabled={busy} onClick={event => openForm(item.id, event.currentTarget)}>הצגת טופס מתאריך {item.date} (נשמר {new Date(item.created_at).toLocaleString('he-IL')})</button>
                {item.form_type !== 'school-therapy-referral' && (item.has_mother_signature !== item.has_father_signature
                  ? <span> — {item.requires_both ? 'ממתין לחתימת ההורה השני' : 'חתום בידי הורה אחד'}</span>
                  : item.has_mother_signature && item.has_father_signature ? <span> — חתום בידי שני ההורים</span> : null)}
              </li>)}</ul>}
          </div>
          {selected && <ConsentDialog selected={selected} busy={busy} error={exportError}
            secondLink={secondLink} secondLinkNotice={secondLinkNotice} onCreateSecondLink={generateSecondLink}
            onCopySecondLink={copySecondLink} onClose={closeForm} onExport={exportPdf} />}
        </>}
      </main>
    </div>
  )
}
