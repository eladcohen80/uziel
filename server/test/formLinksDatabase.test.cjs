const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { PGlite } = require('@electric-sql/pglite')
const { PNG } = require('pngjs')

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
const { createFormLink, getPupilFormLinks, revokeFormLink, openPublicForm, submitPublicForm } = require('../dist/controllers/formLinkController.js')
const { getPupils } = require('../dist/controllers/pupilController.js')
const { getConsent } = require('../dist/controllers/consentController.js')
const { referralFields, familyFields, validReferralData } = require('../dist/controllers/referralValidation.js')
const pupilId = '11111111-1111-4111-8111-111111111111'
const otherPupilId = '22222222-2222-4222-8222-222222222222'
const staff = { user_id: 1, role: 'user', grade: 'א1' }

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this },
    setHeader() {},
    json(body) { this.body = body; return this }
  }
}

function consent() {
  const image = new PNG({ width: 480, height: 140 })
  image.data[3] = 255
  return {
    date: '2026-01-01', pupilName: 'תלמיד בדיקה', identityNumber: '123456789',
    birthDate: '2019-01-01', parentNames: 'הורים', address: 'כתובת', className: 'א1',
    school: 'בית ספר', educator: 'מחנכת', psychologist: 'פסיכולוגית', familyStatus: 'נשואים',
    familyStatusOther: '', motherName: 'אם', fatherName: '',
    motherSignature: 'data:image/png;base64,' + PNG.sync.write(image).toString('base64'), fatherSignature: ''
  }
}

function referral() {
  const data = Object.fromEntries(referralFields.map(key => [key, '']))
  return {
    ...data, date: '2026-01-01', pupilName: 'תלמיד בדיקה', className: 'א1',
    firstName: 'תלמיד', lastName: 'בדיקה', identityNumber: '123456789',
    birthDate: '2019-01-01', school: 'בית ספר', familyStatus: 'נשואים',
    motherSignature: consent().motherSignature,
    family: Array.from({ length: 10 }, () => Object.fromEntries(familyFields.map(key => [key, ''])))
  }
}

async function create(formType = 'psychological-intervention') {
  const res = response()
  await createFormLink({ user: staff, body: { pupil_id: pupilId, form_type: formType } }, res)
  assert.equal(res.statusCode, 201)
  return res.body
}

before(async () => {
  await db.exec(`
    CREATE TABLE pupils_view (id UUID PRIMARY KEY, name TEXT NOT NULL, class_name TEXT NOT NULL);
    CREATE TABLE form_links (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), token_hash TEXT NOT NULL UNIQUE,
      form_type TEXT NOT NULL, pupil_id UUID NOT NULL REFERENCES pupils_view(id),
      pupil_name TEXT NOT NULL, class_name TEXT NOT NULL, created_by INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL,
      used_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ
    );
    CREATE TABLE consent_forms (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), pupil_id UUID NOT NULL REFERENCES pupils_view(id),
      data JSONB NOT NULL CHECK (data->>'school' <> 'FAIL'), created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      form_type TEXT NOT NULL DEFAULT 'psychological-intervention'
    );
    INSERT INTO pupils_view VALUES ('${pupilId}', 'תלמיד בדיקה', 'א1');
    INSERT INTO pupils_view VALUES ('${otherPupilId}', 'תלמיד אחר', 'ב1');
  `)
})

test('referral links save the correct type, enforce signatures and cannot be submitted as another form', async () => {
  const type = 'therapy-referral'
  const link = await create(type)
  const opened = response()
  await openPublicForm({ body: { token: link.token } }, opened)
  assert.equal(opened.body.form_type, type)
  const wrongType = response()
  await submitPublicForm({ body: { token: link.token, data: consent() } }, wrongType)
  assert.equal(wrongType.statusCode, 410)
  const incomplete = response()
  await submitPublicForm({ body: { token: link.token, form_type: type, data: { ...referral(), familyStatus: 'גרושים' } } }, incomplete)
  assert.equal(incomplete.statusCode, 400)
  const answer = referral()
  answer.familyStatus = 'גרושים'
  answer.fatherSignature = consent().motherSignature
  answer.family[2].name = 'אח'
  answer.family[2].unexpected = 'ignored'
  answer.difficulty = 'תיאור הקושי'
  const sent = response()
  await submitPublicForm({ body: { token: link.token, form_type: type, data: answer } }, sent)
  assert.equal(sent.statusCode, 201)
  const stored = await db.query('SELECT id, pupil_id, form_type, data FROM consent_forms WHERE form_type = $1', [type])
  assert.equal(stored.rows.length, 1)
  assert.equal(stored.rows[0].pupil_id, pupilId)
  assert.equal(stored.rows[0].data.difficulty, 'תיאור הקושי')
  assert.equal(stored.rows[0].data.family[2].name, 'אח')
  assert.equal(stored.rows[0].data.family[2].unexpected, undefined)
  const forbidden = response()
  await getConsent({ user: { ...staff, grade: 'ב1' }, params: { id: stored.rows[0].id } }, forbidden)
  assert.equal(forbidden.statusCode, 404)
  const replay = response()
  await submitPublicForm({ body: { token: link.token, form_type: type, data: answer } }, replay)
  assert.equal(replay.statusCode, 410)
})

test('referral validation rejects invalid family data and missing signatures', () => {
  const data = referral()
  assert.equal(validReferralData(data), true)
  assert.equal(validReferralData({ ...data, family: data.family.slice(1) }), false)
  assert.equal(validReferralData({ ...data, motherSignature: '' }), false)
  assert.equal(validReferralData({ ...data, motherSignature: 'data:image/png;base64,AAAA' }), false)
  assert.equal(validReferralData({ ...data, birthDate: '2026-02-30' }), false)
})
after(async () => { await db.close() })

test('real PostgreSQL statement consumes one link exactly once and persists the answer', async () => {
  const link = await create()
  const a = response()
  const b = response()
  await Promise.all([
    submitPublicForm({ body: { token: link.token, data: consent() } }, a),
    submitPublicForm({ body: { token: link.token, data: consent() } }, b)
  ])
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [201, 410])
  const rows = await db.query("SELECT pupil_id, data FROM consent_forms WHERE form_type = 'psychological-intervention'")
  assert.equal(rows.rows.length, 1)
  assert.equal(rows.rows[0].pupil_id, pupilId)
  assert.equal(rows.rows[0].data.pupilName, 'תלמיד בדיקה')
  const stored = await db.query('SELECT token_hash, used_at, EXTRACT(EPOCH FROM expires_at - created_at)::int AS lifetime_seconds FROM form_links WHERE id = $1', [link.id])
  assert.notEqual(stored.rows[0].token_hash, link.token)
  assert.ok(stored.rows[0].used_at)
  assert.equal(stored.rows[0].lifetime_seconds, 7 * 86400)
})

test('a failed insert rolls back consumption so the parent can retry', async () => {
  const link = await create()
  const originalError = console.error
  const failed = response()
  try {
    console.error = () => {}
    await submitPublicForm({ body: { token: link.token, data: { ...consent(), school: 'FAIL' } } }, failed)
  } finally {
    console.error = originalError
  }
  assert.equal(failed.statusCode, 500)
  const open = response()
  await openPublicForm({ body: { token: link.token } }, open)
  assert.equal(open.statusCode, 200)
  const retry = response()
  await submitPublicForm({ body: { token: link.token, data: consent() } }, retry)
  assert.equal(retry.statusCode, 201)
})

test('an expired link is rejected by the database', async () => {
  const link = await create()
  await db.query("UPDATE form_links SET expires_at = now() - interval '1 second' WHERE id = $1", [link.id])
  const res = response()
  await submitPublicForm({ body: { token: link.token, data: consent() } }, res)
  assert.equal(res.statusCode, 410)
})

test('only staff in the pupil class can list or revoke a link', async () => {
  const link = await create()
  const otherClass = { ...staff, grade: 'ב1' }
  const list = response()
  await getPupilFormLinks({ user: otherClass, params: { pupilId } }, list)
  assert.deepEqual(list.body, [])
  const denied = response()
  await revokeFormLink({ user: otherClass, params: { id: link.id } }, denied)
  assert.equal(denied.statusCode, 404)
  const revoked = response()
  await revokeFormLink({ user: staff, params: { id: link.id } }, revoked)
  assert.equal(revoked.statusCode, 200)
  const open = response()
  await openPublicForm({ body: { token: link.token } }, open)
  assert.equal(open.statusCode, 410)
})

test('pupil selection is limited to the assigned class except for admin and superuser', async () => {
  for (const [user, expected] of [
    [staff, [pupilId]],
    [{ ...staff, role: 'superuser', grade: null }, [pupilId, otherPupilId]],
    [{ ...staff, role: 'admin', grade: null }, [pupilId, otherPupilId]]
  ]) {
    const res = response()
    await getPupils({ user }, res)
    assert.equal(res.statusCode, 200)
    assert.deepEqual(res.body.map(row => row.id).sort(), expected.sort())
  }
  const noClass = response()
  await getPupils({ user: { ...staff, grade: null } }, noClass)
  assert.equal(noClass.statusCode, 403)
})

test('form access follows the same class restrictions as pupil selection', async () => {
  const row = await db.query(
    'INSERT INTO consent_forms (pupil_id, data) VALUES ($1, $2::jsonb) RETURNING id',
    [otherPupilId, JSON.stringify(consent())]
  )
  const id = row.rows[0].id
  for (const [user, status] of [
    [staff, 404],
    [{ ...staff, role: 'superuser', grade: null }, 200],
    [{ ...staff, role: 'admin', grade: null }, 200]
  ]) {
    const res = response()
    await getConsent({ user, params: { id } }, res)
    assert.equal(res.statusCode, status)
  }
})
