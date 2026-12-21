import type { Meeting } from "../types/Meeting";
import { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { getMeetingById, createMeeting, updateMeeting } from "../services/meetingService";
import { getPupilById } from "../services/pupilService";
import { getTeachers } from "../services/teacherService";
import { parseParticipants } from "../utils/participants";

const EMPTY_MEETING: Meeting = {
    id: "",
    date: "",
    subject: "",
    participants: [],
    summary: "",
    recommendation: "",
    pupil_id: ""
}

const participantOptions = ['יועצת - אורטל כהן', 'מחנכ/ת', 'מנהלת- שפרה אדלר', 'פסיכולוג', 'אבא', 'אמא'];
// אפשרויות שלצידן תיבת טקסט להזנת שם המשתתף
const nameInputOptions = ['פסיכולוג', 'אבא', 'אמא'];
const EDUCATOR_OPTION = 'מחנכ/ת';

// מפריד בין האופציה לשם המשתתף, למשל: "אבא- דוד"
function withName(option: string, name: string) {
    return `${option}- ${name}`;
}

export default function MeetingForm() {
    const { id } = useParams<{ id: string }>();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const location = useLocation();
    const returnToMeetings = location.state
        && typeof location.state === 'object'
        && 'returnTo' in location.state
        && location.state.returnTo === '/meetings';
    const returnClass = returnToMeetings
        && 'returnClass' in location.state
        && typeof location.state.returnClass === 'string'
        ? location.state.returnClass
        : '';
    const returnPath = returnToMeetings
        ? `/meetings${returnClass ? `?class=${encodeURIComponent(returnClass)}` : ''}`
        : '/pupiles';
    // ביצירת פגישה חדשה אפשר להעביר pupil_id ב-query string (למשל מכפתור בכרטיס תלמיד)
    const [meeting, setMeeting] = useState<Meeting>({ ...EMPTY_MEETING, pupil_id: searchParams.get('pupil_id') ?? '' });
    const [pupilName, setPupilName] = useState('');
    const [error, setError] = useState('');
    const [selectedParticipants, setSelectedParticipants] = useState<string[]>([]);
    const [otherSelected, setOtherSelected] = useState(false);
    const [otherText, setOtherText] = useState('');
    // שם המחנכ/ת נשלף מטבלת הצוות לפי כיתת התלמיד
    const [educatorName, setEducatorName] = useState('');
    const [participantNames, setParticipantNames] = useState<Record<string, string>>({});
    useEffect(() => {
        if (id) {
            getMeetingById(id).then(meeting => {
                setMeeting(meeting);
                const participants = parseParticipants(meeting.participants);
                // משתתפים שאינם ברשימה הקבועה נטענים לשדה "אחר"
                const selected: string[] = [];
                const names: Record<string, string> = {};
                const others: string[] = [];
                let savedEducatorName = '';
                for (const p of participants) {
                    if (participantOptions.includes(p)) {
                        selected.push(p);
                        continue;
                    }
                    // ערך שנשמר עם שם, למשל "אבא- דוד" או "מחנכ/ת- שרה"
                    const option = [EDUCATOR_OPTION, ...nameInputOptions].find(o => p.startsWith(`${o}-`));
                    if (option) {
                        selected.push(option);
                        const name = p.slice(option.length + 1).trim();
                        if (option === EDUCATOR_OPTION) {
                            savedEducatorName = name;
                        } else {
                            names[option] = name;
                        }
                    } else {
                        others.push(p);
                    }
                }
                setSelectedParticipants(selected);
                setParticipantNames(names);
                // שם המחנכ/ת שנשמר בפגישה נשמר כפי שהוא; השליפה מטבלת הצוות תעדכן אותו רק אם נמצא מחנך לכיתה
                if (savedEducatorName) setEducatorName(savedEducatorName);
                if (others.length > 0) {
                    setOtherSelected(true);
                    setOtherText(others.join(', '));
                }
            })
            .catch(() => setError("שגיאה בטעינת הפגישה"));
        }
    }, [id])

    // שם התלמיד מוצג בטופס במקום המזהה (לקריאה בלבד)
    useEffect(() => {
        if (!meeting.pupil_id) return;
        getPupilById(meeting.pupil_id)
            .then(pupil => {
                setPupilName(pupil.name);
                // המחנכ/ת הוא איש הצוות שמשויך לכיתת התלמיד וללא תפקיד (position=null)
                return getTeachers().then(teachers => {
                    const educator = teachers.find(t => t.grade === pupil.className && !t.position);
                    // לא מנקים שם מחנכ/ת שנטען מהפגישה אם לא נמצא מחנך מעודכן לכיתה
                    if (educator) setEducatorName(educator.name);
                });
            })
            .catch(() => setError("שגיאה בטעינת התלמיד"));
    }, [meeting.pupil_id])

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!meeting.pupil_id) {
            setError("חסר תלמיד - יש להוסיף פגישה מטבלת התלמידים");
            return;
        }

        // שמות המשתתפים והטקסט החופשי של "אחר" מתווספים לרשימת המשתתפים
        const finalParticipants = selectedParticipants.map(option => {
            if (option === EDUCATOR_OPTION && educatorName) {
                return withName(option, educatorName);
            }
            const name = participantNames[option]?.trim();
            return name ? withName(option, name) : option;
        });
        if (otherSelected && otherText.trim() !== '') {
            finalParticipants.push(otherText.trim());
        }

        if (finalParticipants.length === 0) {
            setError("יש לבחור לפחות משתתף אחד");
            return;
        }

        const meetingDataToSend = { ...meeting, participants: finalParticipants };
        try {
            if (id) {
                await updateMeeting(id, meetingDataToSend);
                navigate(returnPath, { state: { meetingSaved: true } });
            } else {
                await createMeeting(meetingDataToSend);
                navigate(returnPath, { state: { meetingSaved: true } });
            }
        } catch {
            setError("שגיאה בשמירת הפגישה");
        }
    };

    function toggleParticipant(option: string) {
        setSelectedParticipants(prev =>
            prev.includes(option) ? prev.filter(p => p !== option) : [...prev, option]
        );
    }
    const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const { name, value } = e.target;
        setMeeting(prev => ({ ...prev, [name]: value }));
    }
    return (
        <form className="form form-wide" onSubmit={handleSubmit}>
            {/* עמודה ימנית: פרטי הפגישה */}
            <div className="form-column">
                <label>
                    שם התלמיד:
                    <input type="text" value={pupilName} readOnly />
                </label>
                <label>
                    תאריך:
                    <input type="date" name="date" value={meeting.date ? meeting.date.slice(0, 10) : ''} onChange={handleChange} required />
                </label>
                <label>
                    נושא:
                    <input type="text" name="subject" value={meeting.subject} onChange={handleChange} required />
                </label>
            </div>
            {/* עמודה שמאלית: משתתפים */}
            <fieldset className="form-radios">
                <legend>משתתפים:</legend>
                {participantOptions.map(option => (
                    <label key={option}>
                        <input type="checkbox" checked={selectedParticipants.includes(option)} onChange={() => toggleParticipant(option)} />
                        {option === EDUCATOR_OPTION && educatorName ? withName(option, educatorName) : option}
                        {nameInputOptions.includes(option) && selectedParticipants.includes(option) && (
                            <input
                                type="text"
                                placeholder="אנא ציין שם..."
                                value={participantNames[option] ?? ''}
                                onChange={(e) => setParticipantNames(prev => ({ ...prev, [option]: e.target.value }))}
                            />
                        )}
                    </label>
                ))}
                <label>
                    <input type="checkbox" checked={otherSelected} onChange={e => setOtherSelected(e.target.checked)} />
                    אחר...
                </label>
                {otherSelected && (
                    <input
                        type="text"
                        placeholder="אנא ציין..."
                        value={otherText}
                        onChange={(e) => setOtherText(e.target.value)}
                    />
                )}
            </fieldset>
            {/* שורה תחתונה: סיכום מימין, המלצות משמאל */}
            <label>
                סיכום:
                <textarea name="summary" value={meeting.summary} onChange={handleChange} required />
            </label>
            <label>
                המלצות:
                <textarea name="recommendation" value={meeting.recommendation} onChange={handleChange} />
            </label>
            {error && <p className="form-error">{error}</p>}
            <div className="form-actions">
                <button type="submit">שמירה</button>
                <button type="button" onClick={() => navigate(returnPath)}>סגירה</button>
            </div>
        </form>
    );
}
