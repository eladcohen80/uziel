import { useState } from 'react'
import SignaturePad from './SignaturePad'
import type { ConsentData, SignerNameInput } from '../types/ConsentForm'
import { consentFields } from '../utils/consentFields'

export default function ConsentFormFields({ data, onChange, readOnly = false, signerName }: {
  data: ConsentData
  onChange: (value: ConsentData) => void
  readOnly?: boolean
  signerName?: SignerNameInput
}) {
  const [padVersion, setPadVersion] = useState(0)

  function changeField(key: keyof ConsentData, value: string) {
    if (data.motherSignature || data.fatherSignature) setPadVersion(version => version + 1)
    onChange({ ...data, [key]: value, motherSignature: '', fatherSignature: '' })
  }

  return <>
    {!readOnly && <p>יש למלא את הפרטים לפני החתימה. שינוי פרטים לאחר חתימה ינקה את החתימות.</p>}
    <div className="consent-fields">{consentFields.map(field => <label key={field.key}>
      {field.label}
      <input type={field.type ?? 'text'} value={data[field.key]} maxLength={field.type === 'date' ? undefined : 250}
        disabled={readOnly} readOnly={field.key === 'pupilName' || field.key === 'className'}
        onChange={event => changeField(field.key, event.target.value)} required />
    </label>)}</div>
    <label>מצב משפחתי
      <select required disabled={readOnly} value={data.familyStatus} onChange={event => changeField('familyStatus', event.target.value)}>
        <option value="">יש לבחור</option>
        {['נשואים', 'פרודים', 'גרושים', 'חד הורי', 'אחר'].map(status => <option key={status} value={status}>{status}</option>)}
      </select>
    </label>
    {data.familyStatus === 'אחר' && <label>פירוט מצב משפחתי
      <input required disabled={readOnly} maxLength={250} value={data.familyStatusOther} onChange={event => changeField('familyStatusOther', event.target.value)} />
    </label>}
    <div className="consent-statement">
      <p>אנו מאשרים לפסיכולוג/ית {data.psychologist || '_______________'} לבצע התערבות פסיכולוגית מסוג תצפית / שיחה עם בננו / בתנו על תפקודו במסגרת החינוכית.</p>
      <p>אנו מודעים לכך שבמידת הצורך על פי שיקול דעתו של הפסיכולוג יהיה עלינו להגיע לפגישה על מנת לקבל את סיכום ההתערבות והמלצתו המקצועית להמשך טיפול.</p>
    </div>
    {!readOnly && <p>נדרשת חתימה של הורה אחד לפחות. אפשר למלא גם את שם ההורה השני מראש ולצרף את חתימתו בהמשך. חתימה על המסך אינה מאמתת את זהות החותם.</p>}
    <div className="consent-fields">
      {(['motherName', 'fatherName'] as const).map(field => <label key={field}>{field === 'motherName' ? 'שם האם' : 'שם האב'}
        <input maxLength={250} disabled={readOnly && !(signerName?.field === field && signerName.editable)}
          required={readOnly && signerName?.field === field && signerName.editable}
          value={signerName?.field === field ? signerName.value : data[field]}
          onChange={event => signerName?.field === field ? signerName.onChange(event.target.value) : changeField(field, event.target.value)} />
      </label>)}
    </div>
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
