import { useRef, useState } from 'react'
import SignaturePad from './SignaturePad'
import { familyFields, newFamilyMember, personalFields, questionFields, type FamilyMember, type ReferralData } from '../utils/referralFields'
import type { SignerNameInput } from '../types/ConsentForm'

export default function ReferralFormFields({ data, onChange, readOnly = false, signerName }: {
  data: ReferralData; onChange: (data: ReferralData) => void; readOnly?: boolean; signerName?: SignerNameInput
}) {
  const [padVersion, setPadVersion] = useState(0)
  const [siblingCount, setSiblingCount] = useState(() => data.family.slice(2).reduce(
    (count, member, index) => familyFields.some(field => member[field.key].trim()) ? index + 1 : count, 0
  ))
  const siblingNameRefs = useRef<(HTMLInputElement | null)[]>([])
  function change(patch: Partial<ReferralData>) {
    if (data.motherSignature || data.fatherSignature) setPadVersion(version => version + 1)
    onChange({ ...data, ...patch, motherSignature: '', fatherSignature: '' })
  }
  function changeFamily(index: number, key: keyof FamilyMember, value: string) {
    change({ family: data.family.map((member, i) => i === index ? { ...member, [key]: value } : member) })
  }
  function removeSibling(index: number) {
    change({ family: [...data.family.filter((_, i) => i !== index), newFamilyMember()] })
    setSiblingCount(count => count - 1)
  }
  function addSibling() {
    setSiblingCount(count => count + 1)
    requestAnimationFrame(() => siblingNameRefs.current[siblingCount]?.focus())
  }
  return <>
    {!readOnly && <p>יש למלא את הפרטים לפני החתימה. שינוי פרטים לאחר חתימה ינקה את החתימות.</p>}
    <p>התלמיד/ה שנבחר/ה: {data.pupilName} — כיתה {data.className}</p>
    {!readOnly && <p>יש לוודא שהשם הפרטי ושם המשפחה חולקו נכון ולתקנם במידת הצורך.</p>}
    <h2>פרטים אישיים</h2>
    <div className="consent-fields">{personalFields.map(field => <label key={field.key}>
      {field.label}
      <input type={'type' in field ? field.type : 'text'} value={signerName?.field === field.key ? signerName.value : data[field.key]}
        disabled={readOnly && !(signerName?.field === field.key && signerName.editable)}
        required={('required' in field && field.required) || (readOnly && signerName?.field === field.key && signerName.editable)}
        maxLength={'type' in field && field.type === 'date' ? undefined : 250}
        onChange={event => signerName?.field === field.key ? signerName.onChange(event.target.value) : change({ [field.key]: event.target.value })} />
    </label>)}</div>
    <h2>רקע משפחתי</h2>
    {data.family.slice(0, 2 + siblingCount).map((member, index) => <fieldset className="referral-family" key={index}>
      <legend>{index === 0 ? 'אב' : index === 1 ? 'אם' : `אח/ות ${index - 1}`}</legend>
      <div className="consent-fields">{familyFields.map(field => <label key={field.key}>{field.label}
        <input value={member[field.key]} maxLength={250} disabled={readOnly}
          ref={index >= 2 && field.key === 'name' ? input => { siblingNameRefs.current[index - 2] = input } : undefined}
          onChange={event => changeFamily(index, field.key, event.target.value)} />
      </label>)}</div>
      {!readOnly && index >= 2 && <button type="button" onClick={() => removeSibling(index)}>הסרת אח/ות {index - 1}</button>}
    </fieldset>)}
    {!readOnly && <><button type="button" disabled={siblingCount >= 8} onClick={addSibling}>
      הוספת אח/ות
    </button>
    <p>אפשר להוסיף עד שמונה אחים ואחיות.</p></>}
    <label>מצב משפחתי
      <select required disabled={readOnly} value={data.familyStatus} onChange={event => change({ familyStatus: event.target.value })}>
        <option value="">יש לבחור</option>
        {['נשואים', 'גרושים', 'פרודים', 'אחר'].map(status => <option key={status}>{status}</option>)}
      </select>
    </label>
    <h2>שאלון ההפניה</h2>
    {questionFields.filter(field => data.familyStatus === 'גרושים' || (field.key !== 'custody' && field.key !== 'visitation'))
      .map(field => <label className="referral-question" key={field.key}>{field.label}
      <textarea rows={3} maxLength={2500} value={data[field.key]} disabled={readOnly}
        onChange={event => change({ [field.key]: event.target.value })} />
    </label>)}
    <h2>לתשומת לבכם</h2>
    <p>הקבלה לטיפול מותנית בהתאמת ההפניה ובזמינות המטפלים; ייתכן זמן המתנה. הטיפול והדרכת ההורים מחייבים הגעה סדירה ובזמן של שני ההורים, לפחות פעם בחודש. אי הגעה סדירה עלולה לגרום להפסקת הטיפול.</p>
    <p>יש להעביר בנפרד אבחונים או סיכומי טיפול רלוונטיים; לא ניתן לצרף קבצים בטופס זה.</p>
    <p>נדרשת חתימת הורה אחד לפחות. להורים גרושים נדרשות שתי חתימות להשלמת הטופס; אפשר להוסיף את החתימה השנייה בהמשך. חתימה על המסך אינה מאמתת את זהות החותם.</p>
    {readOnly ? <div className="consent-fields">
      {(['motherSignature', 'fatherSignature'] as const).map(key => data[key] &&
        <div key={key}>{key === 'motherSignature' ? 'חתימת האם' : 'חתימת האב'}
          <img src={data[key]} alt={key === 'motherSignature' ? 'חתימת האם' : 'חתימת האב'} style={{ display: 'block', maxWidth: '240px' }} />
        </div>)}
    </div> : <div className="consent-fields" key={padVersion}>
      <SignaturePad label="חתימת האם" signed={!!data.motherSignature} onChange={value => onChange({ ...data, motherSignature: value })} />
      <SignaturePad label="חתימת האב" signed={!!data.fatherSignature} onChange={value => onChange({ ...data, fatherSignature: value })} />
    </div>}
  </>
}
