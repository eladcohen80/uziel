# React + TypeScript + Vite

## טופס בקשה להתערבות פסיכולוגית

בתפריט "טפסים" בוחרים סוג טופס ותלמיד ויוצרים קישור להורים. רשימת התלמידים המתאימים נפתחת בהקלדת שם וניתן לבחור ממנה גם באמצעות החצים ו-Enter; משתמש רגיל רואה את תלמידי כיתתו, ואדמין וסופר־יוזר רואים את כל הכיתות. הקישור חד־פעמי ותקף לשבעה ימים; מעתיקים ושולחים אותו להורים באופן עצמאי. הקישור מוצג רק בעת יצירתו ואפשר לבטל אותו כל עוד לא נוצל. כל מי שמחזיק בקישור יכול לראות את שם התלמיד וכיתתו ולשלוח את הטופס, ולכן יש להעבירו להורים בלבד. הקישור עצמו אינו מאמת את זהות ההורה. יש להשתמש ב-HTTPS לאתר ולשרת בפריסה, ולמסור להורים קישור לדומיין הציבורי של האתר ולא לכתובת מקומית.

ההורים פותחים את הקישור ללא חשבון, ממלאים את הטופס וחותמים על המסך. יש למלא שם וחתימה של הורה אחד לפחות; אפשר למלא מראש גם את שם ההורה השני. שינוי פרט בטופס מנקה את החתימות; לאחר השליחה הטופס אינו ניתן לעריכה, וכדי לתקן אותו יש ליצור קישור חדש ולחתום שוב. החתימה על המסך אינה מאמתת את זהות החותם. בדף הטפסים אפשר לרענן ולראות את מצב הקישורים ואת הטפסים שהתקבלו.

לאחר קבלת טופס שנחתם בידי הורה אחד, ניתן לפתוח אותו וליצור קישור נפרד להוספת חתימת ההורה השני. הקישור חד־פעמי ותקף לשבעה ימים; כל מי שמחזיק בו יכול לראות את כל הטופס החתום, ולכן יש להעבירו רק להורה המתאים. ההורה השני יכול למלא את שמו אם השדה ריק ולהוסיף חתימה; שאר הפרטים, כולל שם שכבר מולא, נעולים. הקישור אינו מאמת את זהות החותם. לאחר השליחה השם והחתימה נשמרים באותו טופס ומופיעים בתצוגה ובייצוא.

ניתן לבחור גם בשאלון הפניה לטיפול פסיכולוגי והדרכת הורים. השאלון נשמר תחת התלמיד ומיוצא על גבי ארבעת עמודי ה-PDF המקורי. להורים גרושים נדרשות שתי חתימות להשלמת השאלון, אך אפשר לשלוח אותו לאחר החתימה הראשונה ולהוסיף את השנייה בקישור נפרד. עד להוספתה הטופס מסומן כחלקי. אחרת נדרשת לפחות חתימה אחת. אבחונים וסיכומי טיפול רלוונטיים יש להעביר בנפרד, ולא ניתן להעלות אותם דרך השאלון.

בשאלון אפשר להוסיף עד שמונה אחים ואחיות לפי הצורך. השאלות על מגורי הילד והסדרי הראייה מוצגות ונשלחות רק כאשר נבחר המצב המשפחתי "גרושים".

הנתונים נשמרים במסד הנתונים ומשויכים לתלמיד; הרשאות הגישה זהות להרשאות הגישה לתלמיד. מחיקת התלמיד מוחקת גם את טפסיו. קובץ PDF נוצר במכשיר רק בלחיצה על "ייצוא ל-PDF", ולא נשמר במסד הנתונים. הייצוא משתמש בתבנית ה-PDF המקורית עם שכבת פרטים וחתימות. אם פרט ארוך מדי למקום המיועד לו בתבנית, יש לקצר אותו לפני השמירה או הייצוא.

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
