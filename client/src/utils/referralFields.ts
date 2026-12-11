export const personalFields = [
  { key: 'date', label: 'תאריך מילוי השאלון', type: 'date', required: true },
  { key: 'firstName', label: 'שם פרטי', required: true },
  { key: 'lastName', label: 'שם משפחה', required: true },
  { key: 'identityNumber', label: 'תעודת זהות', required: true },
  { key: 'birthDate', label: 'תאריך לידה', type: 'date', required: true },
  { key: 'birthCountry', label: 'ארץ לידה' },
  { key: 'address', label: 'כתובת' },
  { key: 'fatherName', label: 'שם האב' },
  { key: 'fatherPhone', label: 'סלולרי האב', type: 'tel' },
  { key: 'motherName', label: 'שם האם' },
  { key: 'motherPhone', label: 'סלולרי האם', type: 'tel' },
  { key: 'school', label: 'שם בית הספר', required: true },
  { key: 'counselor', label: 'שם יועצת בית הספר' }
] as const

export const questionFields = [
  { key: 'custody', label: 'במידה וההורים גרושים, עם מי גר הילד?' },
  { key: 'visitation', label: 'מהם הסדרי הראייה?' },
  { key: 'relationship', label: 'תארו את הקשר שלכם עם הילד' },
  { key: 'referrer', label: 'מי הגורם המפנה?' },
  { key: 'difficulty', label: 'תארו את הקושי או הבעיה שבעקבותיהם אתם פונים לטיפול' },
  { key: 'awareness', label: 'האם הילד מודע לבעיה?' },
  { key: 'cause', label: 'ממה לדעתכם נובעת הבעיה?' },
  { key: 'since', label: 'ממתי הינכם מודעים לבעיה?' },
  { key: 'intensity', label: 'האם קיים שוני בעוצמתה?' },
  { key: 'welfare', label: 'האם הינכם מטופלים בלשכת הרווחה?' },
  { key: 'socialWorker', label: 'שם העובד/ת הסוציאלי/ת' },
  { key: 'committee', label: 'האם התקיימה ועדת החלטה או תכנון טיפול?' },
  { key: 'committeeRecommendations', label: 'מהן המלצות הוועדה?' },
  { key: 'youthWorker', label: 'האם יש מעורבות עו״ס לחוק נוער?' },
  { key: 'youthWorkerReason', label: 'על איזה רקע יש מעורבות עו״ס לחוק נוער?' },
  { key: 'peerRelations', label: 'תארו את מערכת היחסים עם ילדים אחרים' },
  { key: 'friends', label: 'האם קיימים חברים לילד/ה?' },
  { key: 'visitsHome', label: 'האם החברים מגיעים הביתה?' },
  { key: 'familyChanges', label: 'האם היו שינויים מהותיים במשפחה?' },
  { key: 'mood', label: 'כיצד הייתם מתארים את מצב הרוח של הילד/ה?' },
  { key: 'behavior', label: 'תארו את התנהגות הילד/ה בבית' },
  { key: 'currentTreatment', label: 'האם ההורים או הילד/ה נמצאים בטיפול פסיכולוגי או מעקב פסיכיאטרי נוסף? פרטו' },
  { key: 'pastAssessment', label: 'האם התקיים בעבר אבחון פסיכולוגי או חינוכי? פרטו את האבחון וההמלצות' },
  { key: 'pastTreatment', label: 'האם היו טיפולים פסיכולוגיים או פסיכיאטריים בעבר? פרטו' },
  { key: 'medications', label: 'האם הילד/ה מקבל/ת תרופות? פרטו' },
  { key: 'health', label: 'מצב בריאותי: מחלות כרוניות, ניתוחים, אשפוזים ותאונות' },
  { key: 'treatmentType', label: 'באיזה סוג טיפול אתם מעוניינים?' },
  { key: 'treatmentFocus', label: 'באילו נושאים כדאי להתמקד בטיפול?' },
  { key: 'guidanceFocus', label: 'באילו נושאים כדאי להתמקד בהדרכה?' },
  { key: 'expectations', label: 'מהן ציפיותיכם מהטיפול?' }
] as const

export const familyFields = [
  { key: 'name', label: 'שם' }, { key: 'birthYear', label: 'שנת לידה' },
  { key: 'gender', label: 'מין' }, { key: 'education', label: 'מסגרת לימודית' },
  { key: 'identity', label: 'מספר זהות' }, { key: 'employment', label: 'תעסוקה' },
  { key: 'notes', label: 'הערות' }
] as const
export type FamilyMember = Record<typeof familyFields[number]['key'], string>
export type ReferralData = Record<typeof personalFields[number]['key'] | typeof questionFields[number]['key'] |
  'pupilName' | 'className' | 'familyStatus' | 'motherSignature' | 'fatherSignature', string> & { family: FamilyMember[] }

export function newFamilyMember(): FamilyMember {
  return { name: '', birthYear: '', gender: '', education: '', identity: '', employment: '', notes: '' }
}

export function newReferralData(pupilName: string, className: string): ReferralData {
  const empty = Object.fromEntries([...personalFields, ...questionFields].map(field => [field.key, '']))
  const [firstName = '', ...lastName] = pupilName.trim().split(/\s+/)
  return {
    ...empty, pupilName, className, firstName, lastName: lastName.join(' '),
    familyStatus: '', motherSignature: '', fatherSignature: '',
    family: Array.from({ length: 10 }, newFamilyMember)
  } as ReferralData
}
