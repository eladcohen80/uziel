import { useState } from 'react'
import SignaturePad from './SignaturePad'
import { schoolAbilities, schoolBehaviors, schoolPersonalFields, schoolQuestions, type SchoolReferralData } from '../utils/schoolReferralFields'

export default function SchoolReferralFields({ data, onChange }: { data: SchoolReferralData; onChange: (data: SchoolReferralData) => void }) {
  const [signatureVersion, setSignatureVersion] = useState(0)
  function change(patch: Partial<SchoolReferralData>) {
    if (data.signature) setSignatureVersion(version => version + 1)
    onChange({ ...data, ...patch, signature: '' })
  }
  function changeList(key: 'personal' | 'answers' | 'ratings' | 'notes', index: number, value: string) {
    change({ [key]: data[key].map((item, i) => i === index ? value : item) })
  }
  return <>
    <p>תלמיד/ה: {data.pupilName} — כיתה {data.className}</p>
    <label>תאריך מילוי
      <input type="date" required value={data.date} onChange={event => change({ date: event.target.value })} />
    </label>
    <h2>פרטי ההפניה והתלמיד/ה</h2>
    <div className="consent-fields">{schoolPersonalFields.map((label, index) => <label key={label}>{label}
      {index === 5
        ? <select value={data.personal[index]} onChange={event => changeList('personal', index, event.target.value)}>
            <option value="">יש לבחור</option><option value="ז">זכר</option><option value="נ">נקבה</option>
          </select>
        : <input type={index === 2 || index === 4 ? 'date' : 'text'} maxLength={250}
            value={data.personal[index]} onChange={event => changeList('personal', index, event.target.value)} />}
    </label>)}</div>
    <h2>שאלון ההפניה</h2>
    {schoolQuestions.map((label, index) => <label className="referral-question" key={label}>{label}
      {index === 11 || index === 20
        ? <select value={data.answers[index]} onChange={event => changeList('answers', index, event.target.value)}>
            <option value="">יש לבחור</option>
            {(index === 11 ? ['כן', 'לא'] : ['רמת כיתה', 'מעל רמת כיתה', 'מתחת לרמת כיתה', 'משמעותית מתחת לרמת כיתה']).map(value => <option key={value}>{value}</option>)}
          </select>
        : <textarea rows={3} maxLength={2500} value={data.answers[index]}
            onChange={event => changeList('answers', index, event.target.value)} />}
    </label>)}
    {[schoolBehaviors, schoolAbilities].map((group, groupIndex) => <section key={groupIndex}>
      <h2>{groupIndex === 0 ? 'תופעות והתנהגויות' : 'תפקוד ביחס לבני הגיל'}</h2>
      <p>דירוג מ־1 (בכלל לא) עד 7 (מאפיין ביותר); אפשר להשאיר ללא דירוג.</p>
      {group.map((label, i) => {
        const index = i + (groupIndex ? schoolBehaviors.length : 0)
        return <fieldset className="school-rating-question" key={label}>
          <legend>{label}</legend>
          {index === schoolBehaviors.length - 1 && <label>פירוט אחר
            <input maxLength={100} value={data.otherBehavior} onChange={event => change({ otherBehavior: event.target.value })} />
          </label>}
          <label>דירוג
            <select value={data.ratings[index]} onChange={event => changeList('ratings', index, event.target.value)}>
              <option value="">לא דורג</option>
              {[1, 2, 3, 4, 5, 6, 7].map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>פירוט והערות
            <input maxLength={250} value={data.notes[index]} onChange={event => changeList('notes', index, event.target.value)} />
          </label>
        </fieldset>
      })}
    </section>)}
    <h2>חתימת ממלא הטופס</h2>
    <p>שינוי פרטים לאחר חתימה ינקה את החתימה.</p>
    <SignaturePad key={signatureVersion} label="חתימה" signed={!!data.signature} onChange={signature => onChange({ ...data, signature })} />
  </>
}
