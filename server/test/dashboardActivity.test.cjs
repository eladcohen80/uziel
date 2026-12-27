const { test, before } = require('node:test')
const assert = require('node:assert/strict')
const { PGlite } = require('@electric-sql/pglite')

const db = new PGlite()
const dbPath = require.resolve('../dist/db.js')
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: { __esModule: true, default: async (parts, ...values) => {
    let query = parts[0]
    for (let i = 0; i < values.length; i++) query += `$${i + 1}` + parts[i + 1]
    return (await db.query(query, values)).rows
  } }
}
const { getWeeklyActivity, listDashboardUsers } = require('../dist/controllers/dashboardController.js')
const { createPupil, updatePupil } = require('../dist/controllers/pupilController.js')

const userId = 7
const otherUserId = 8
const planId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const pupilId = '66666666-6666-4666-8666-666666666666'
const otherPupilId = '77777777-7777-4777-8777-777777777777'

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    setHeader() {},
    json(body) { this.body = body; return this }
  }
}

before(async () => {
  await db.exec(`
    CREATE TABLE meetings (
      id UUID PRIMARY KEY,
      date DATE NOT NULL,
      subject TEXT NOT NULL,
      participants TEXT NOT NULL,
      summary TEXT NOT NULL,
      recommendation TEXT NOT NULL,
      pupil_id UUID NOT NULL
    );
    CREATE TABLE teachers (id UUID PRIMARY KEY, name TEXT NOT NULL, user_id INTEGER);
    CREATE TABLE users (user_id INTEGER PRIMARY KEY, user_name TEXT NOT NULL, role TEXT NOT NULL);
    CREATE TABLE form_links (
      id UUID PRIMARY KEY, created_by INTEGER, pupil_id UUID, created_at TIMESTAMPTZ NOT NULL, form_type TEXT,
      pupil_name TEXT, class_name TEXT, consent_form_id UUID, signature_field TEXT,
      used_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ, expires_at TIMESTAMPTZ
    );
    CREATE TABLE consent_forms (id UUID PRIMARY KEY, data JSONB NOT NULL);
    CREATE TABLE lesson_plans (
      id UUID PRIMARY KEY,
      plan_id UUID,
      subject TEXT,
      class_name TEXT,
      file_url TEXT,
      file_name TEXT,
      file_type TEXT,
      uploaded_by INTEGER,
      uploaded_at TIMESTAMPTZ NOT NULL
    );
    CREATE TABLE pupil_update_activity (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), user_id INTEGER, pupil_id UUID, action TEXT DEFAULT 'updated',
      changed_fields TEXT[] DEFAULT ARRAY[]::text[], occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE TABLE pupils (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), name TEXT, startYearGrade1 INTEGER, class_suffix TEXT,
      Integration TEXT, Diagnosis TEXT, Educationalresponse TEXT, Emotionalresponse TEXT,
      Otherresponse TEXT, Notes TEXT, avatar_url TEXT
    );
    CREATE TABLE pupils_view (id UUID, name TEXT, class_name TEXT);
    INSERT INTO users VALUES (7, 'משתמשת בדיקה', 'user'), (8, 'משתמש אחר', 'user'), (9, 'אדמין נוסף', 'admin');
    INSERT INTO pupils VALUES ('${pupilId}', 'תלמידה', 2025, '1', '', '', '', '', '', '');
    INSERT INTO pupils VALUES ('${otherPupilId}', 'תלמיד אחר', 2025, '1', '', '', '', '', '', '');
    INSERT INTO pupils_view VALUES ('${pupilId}', 'תלמידה', 'א1');
    INSERT INTO pupils_view VALUES ('${otherPupilId}', 'תלמיד אחר', 'א1');
    INSERT INTO teachers VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'דנה ישראלי', ${userId});
    INSERT INTO meetings VALUES
      ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', current_date, 'מעקב', 'מחנכ/ת- דנה ישראלי', 'סיכום', 'המלצה', '${pupilId}'),
      ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', current_date, 'פגישה אחרת', 'מחנכ/ת- מורה אחרת', 'סיכום', 'המלצה', '${otherPupilId}');
    INSERT INTO form_links VALUES
      ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', ${userId}, '${pupilId}', now(), 'psychological-intervention', 'תלמידה', 'א1', NULL, NULL, NULL, NULL, now() + interval '7 days'),
      ('ffffffff-ffff-4fff-8fff-ffffffffffff', ${otherUserId}, '${otherPupilId}', now(), 'therapy-referral', 'תלמיד אחר', 'א1', NULL, NULL, NULL, NULL, now() + interval '7 days');
    INSERT INTO lesson_plans VALUES
      ('11111111-1111-4111-8111-111111111111', '${planId}', 'מערך', 'א1', 'https://example.com/a.pdf', 'a.pdf', 'pdf', ${userId}, now()),
      ('22222222-2222-4222-8222-222222222222', '${planId}', 'מערך', 'א1', 'https://example.com/b.pdf', 'b.pdf', 'pdf', ${userId}, now()),
      ('33333333-3333-4333-8333-333333333333', NULL, 'מערך אחר', 'א1', 'https://example.com/c.pdf', 'c.pdf', 'pdf', ${otherUserId}, now()),
      ('88888888-8888-4888-8888-888888888888', NULL, 'מערך אדמין', 'א1', 'https://example.com/d.pdf', 'd.pdf', 'pdf', 9, now());
    INSERT INTO pupil_update_activity (id, user_id, pupil_id, action, changed_fields, occurred_at) VALUES
      ('44444444-4444-4444-8444-444444444444', ${userId}, '${pupilId}', 'updated', ARRAY['Notes'], now()),
      ('55555555-5555-4555-8555-555555555555', ${otherUserId}, '${otherPupilId}', 'updated', ARRAY['Diagnosis'], now());
  `)
})

test('weekly activity is scoped to the logged-in user and groups lesson plan files', async () => {
  const res = response()
  await getWeeklyActivity({ user: { user_id: userId, role: 'user' }, query: {} }, res)

  assert.equal(res.statusCode, 200)
  assert.equal(res.body.weeks.length, 24)
  assert.equal(res.body.forms_sent.length, 1)
  assert.equal(res.body.pupil_changes.length, 1)
  const currentWeek = res.body.weeks[res.body.weeks.length - 1].week_start
  assert.equal(new Date(`${currentWeek}T12:00:00`).getDay(), 6)
  const currentCounts = Object.fromEntries(
    res.body.weeks.filter(row => row.week_start === currentWeek).map(row => [row.metric, row.count])
  )
  assert.deepEqual(currentCounts, {
    forms: 1,
    meetings: 1,
    pupil_updates: 1
  })
})

test('weekly activity requires an authenticated user', async () => {
  const res = response()
  await getWeeklyActivity({}, res)
  assert.equal(res.statusCode, 401)
})

test('participant matching handles both text and text-array database values', async () => {
  const result = await db.query(`
    SELECT
      position('דנה ישראלי' IN 'מחנכ/ת- דנה ישראלי'::text) > 0 AS text_match,
      position('דנה ישראלי' IN ARRAY['מחנכ/ת- דנה ישראלי']::text) > 0 AS array_match
  `)
  assert.equal(result.rows[0].text_match, true)
  assert.equal(result.rows[0].array_match, true)
})

test('pupil edits are attributed to the user who saved them', async () => {
  const res = response()
  await updatePupil({
    user: { user_id: userId, role: 'user', grade: 'א1' },
    params: { id: pupilId },
    body: {
      name: 'תלמידה מעודכנת', Integration: '', Diagnosis: '', Educationalresponse: '',
      Emotionalresponse: '', Otherresponse: '', Notes: ''
    }
  }, res)

  assert.equal(res.statusCode, 200)
  const logs = await db.query('SELECT user_id, pupil_id, action, changed_fields FROM pupil_update_activity WHERE pupil_id = $1 ORDER BY occurred_at DESC', [pupilId])
  assert.equal(logs.rows.length, 2)
  assert.equal(logs.rows[0].user_id, userId)
  assert.equal(logs.rows[0].action, 'updated')
  assert.ok(logs.rows[0].changed_fields.includes('name'))
})

test('new pupils are logged with the user and fields that were added', async () => {
  const res = response()
  await createPupil({
    user: { user_id: userId, role: 'user', grade: 'א1' },
    body: {
      name: 'תלמיד חדש', Integration: 'שעות שילוב', Diagnosis: 'אבחנה',
      Educationalresponse: 'חינוכי', Emotionalresponse: 'רגשי', Otherresponse: 'נוסף', Notes: 'הערה'
    }
  }, res)

  assert.equal(res.statusCode, 201)
  const logs = await db.query(
    'SELECT action, changed_fields FROM pupil_update_activity WHERE pupil_id = $1',
    [res.body.id]
  )
  assert.equal(logs.rows[0].action, 'created')
  assert.ok(logs.rows[0].changed_fields.includes('Diagnosis'))
})

test('only admins may view another users activity and details', async () => {
  const forbidden = response()
  await getWeeklyActivity({
    user: { user_id: userId, role: 'user' },
    query: { user_id: String(otherUserId) }
  }, forbidden)
  assert.equal(forbidden.statusCode, 403)

  const adminView = response()
  await getWeeklyActivity({
    user: { user_id: userId, role: 'admin' },
    query: { user_id: String(otherUserId) }
  }, adminView)
  assert.equal(adminView.statusCode, 200)
  assert.equal(adminView.body.weeks.length, 24)
  assert.ok(adminView.body.weeks.every(row => row.metric !== 'lesson_plans'))
  assert.equal(adminView.body.forms_sent.length, 1)
  assert.equal(adminView.body.forms_sent[0].pupil_name, 'תלמיד אחר')
  assert.equal(adminView.body.pupil_changes.length, 1)
  assert.equal(adminView.body.pupil_changes[0].changed_fields[0], 'Diagnosis')

  const adminUserView = response()
  await getWeeklyActivity({
    user: { user_id: userId, role: 'admin' },
    query: { user_id: '9' }
  }, adminUserView)
  assert.equal(adminUserView.statusCode, 200)
  assert.equal(adminUserView.body.weeks.length, 32)
  assert.equal(adminUserView.body.weeks.find(row =>
    row.metric === 'lesson_plans' && row.week_start === adminUserView.body.weeks.at(-1).week_start
  ).count, 1)
})

test('the dashboard user list is admin-only', async () => {
  const forbidden = response()
  await listDashboardUsers({ user: { user_id: userId, role: 'superuser' } }, forbidden)
  assert.equal(forbidden.statusCode, 403)

  const allowed = response()
  await listDashboardUsers({ user: { user_id: userId, role: 'admin' } }, allowed)
  assert.equal(allowed.statusCode, 200)
  assert.equal(allowed.body.length, 3)
})
