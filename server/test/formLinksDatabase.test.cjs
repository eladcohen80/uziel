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
const { createFormLink, createSecondSignatureLink, getPupilFormLinks, getUnreturnedFormLinks, revokeFormLink, openPublicForm, submitPublicForm, submitSecondSignature } = require('../dist/controllers/formLinkController.js')
const { getPupils } = require('../dist/controllers/pupilController.js')
const { getConsent, getPupilConsents, createSchoolReferral } = require('../dist/controllers/consentController.js')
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
      used_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ, consent_form_id UUID, signature_field TEXT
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
  await submitPublicForm({ body: { token: link.token, form_type: type, data: { ...referral(), familyStatus: 'גרושים', motherSignature: '' } } }, incomplete)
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

test('school referrals save without a link and enforce pupil access and input validation', async () => {
  const data = {
    date: '2026-01-01', pupilName: 'forged', className: 'forged',
    personal: Array(18).fill(''), answers: Array(26).fill(''),
    ratings: Array(18).fill(''), notes: Array(18).fill(''),
    otherBehavior: '', signature: '', unexpected: 'ignored'
  }
  data.personal[0] = 'מחנכת'
  data.answers[0] = 'סיבת ההפניה'
  data.ratings[0] = '7'
  const link = response()
  await createFormLink({ user: staff, body: { pupil_id: pupilId, form_type: 'school-therapy-referral' } }, link)
  assert.equal(link.statusCode, 400)
  const forbidden = response()
  await createSchoolReferral({ user: { ...staff, grade: 'ב1' }, body: { pupil_id: pupilId, data } }, forbidden)
  assert.equal(forbidden.statusCode, 404)
  const invalid = response()
  await createSchoolReferral({ user: staff, body: { pupil_id: pupilId, data: { ...data, ratings: ['8'] } } }, invalid)
  assert.equal(invalid.statusCode, 400)
  const saved = response()
  await createSchoolReferral({ user: staff, body: { pupil_id: pupilId, data } }, saved)
  assert.equal(saved.statusCode, 201)
  const result = await db.query('SELECT pupil_id, form_type, data FROM consent_forms WHERE id = $1', [saved.body.id])
  assert.equal(result.rows[0].form_type, 'school-therapy-referral')
  assert.equal(result.rows[0].data.pupilName, 'תלמיד בדיקה')
  assert.equal(result.rows[0].data.className, 'א1')
  assert.equal(result.rows[0].data.answers[0], 'סיבת ההפניה')
  assert.equal(result.rows[0].data.ratings[0], '7')
  assert.equal(result.rows[0].data.unexpected, undefined)
  const loaded = response()
  await getConsent({ user: staff, params: { id: saved.body.id } }, loaded)
  assert.equal(loaded.body.data.personal[0], 'מחנכת')
  const hidden = response()
  await getConsent({ user: { ...staff, grade: 'ב1' }, params: { id: saved.body.id } }, hidden)
  assert.equal(hidden.statusCode, 404)
})

test('referral validation rejects invalid family data and missing signatures', () => {
  const data = referral()
  assert.equal(validReferralData(data), true)
  assert.equal(validReferralData({ ...data, family: data.family.slice(1) }), false)
  assert.equal(validReferralData({ ...data, motherSignature: '' }), false)
  assert.equal(validReferralData({ ...data, motherSignature: 'data:image/png;base64,AAAA' }), false)
  assert.equal(validReferralData({ ...data, birthDate: '2026-02-30' }), false)
  assert.equal(validReferralData({ ...data, familyStatus: 'גרושים' }), true)
})

test('a second signature link keeps signed content immutable and cannot be replayed', async () => {
  const first = await create()
  const original = { ...consent(), identityNumber: '987654321', fatherName: '\t\u00a0' }
  const wrongEndpoint = response()
  await submitSecondSignature({ body: { token: first.token, signature: original.motherSignature } }, wrongEndpoint)
  assert.equal(wrongEndpoint.statusCode, 410)
  const submitted = response()
  await submitPublicForm({ body: { token: first.token, data: original } }, submitted)
  assert.equal(submitted.statusCode, 201)
  const saved = await db.query("SELECT id, data FROM consent_forms WHERE data->>'identityNumber' = $1", [original.identityNumber])
  const formId = saved.rows[0].id
  const denied = response()
  await createSecondSignatureLink({ user: { ...staff, grade: 'ב1' }, body: { form_id: formId } }, denied)
  assert.equal(denied.statusCode, 404)
  const makeLink = async () => {
    const res = response()
    await createSecondSignatureLink({ user: staff, body: { form_id: formId } }, res)
    assert.equal(res.statusCode, 201)
    return res.body
  }
  const firstLink = await makeLink()
  const secondLink = await makeLink()
  const expiredLink = await makeLink()
  await db.query("UPDATE form_links SET expires_at = now() - interval '1 second' WHERE id = $1", [expiredLink.id])
  const expired = response()
  await openPublicForm({ body: { token: expiredLink.token } }, expired)
  assert.equal(expired.statusCode, 410)
  const revokedLink = await makeLink()
  const forbiddenRevoke = response()
  await revokeFormLink({ user: { ...staff, grade: 'ב1' }, params: { id: revokedLink.id } }, forbiddenRevoke)
  assert.equal(forbiddenRevoke.statusCode, 404)
  const revoke = response()
  await revokeFormLink({ user: staff, params: { id: revokedLink.id } }, revoke)
  assert.equal(revoke.statusCode, 200)
  const revoked = response()
  await openPublicForm({ body: { token: revokedLink.token } }, revoked)
  assert.equal(revoked.statusCode, 410)
  assert.equal(firstLink.signature_field, 'fatherSignature')
  const opened = response()
  await openPublicForm({ body: { token: firstLink.token } }, opened)
  assert.equal(opened.body.mode, 'second-signature')
  assert.deepEqual(opened.body.data, saved.rows[0].data)
  const wrongSubmission = response()
  await submitPublicForm({ body: { token: firstLink.token, data: original } }, wrongSubmission)
  assert.equal(wrongSubmission.statusCode, 410)
  const badSignature = response()
  await submitSecondSignature({ body: { token: firstLink.token, signature: 'invalid' } }, badSignature)
  assert.equal(badSignature.statusCode, 400)
  const image = new PNG({ width: 480, height: 140 })
  image.data[7] = 255
  const signature = 'data:image/png;base64,' + PNG.sync.write(image).toString('base64')
  const badName = response()
  await submitSecondSignature({ body: { token: firstLink.token, signature, signerName: '   ' } }, badName)
  assert.equal(badName.statusCode, 400)
  const a = response()
  const b = response()
  await Promise.all([
    submitSecondSignature({ body: { token: firstLink.token, signature, signerName: 'שם האב', data: { ...original, school: 'tampered' } } }, a),
    submitSecondSignature({ body: { token: secondLink.token, signature, signerName: 'שם האב' } }, b)
  ])
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [201, 410])
  const updated = await db.query('SELECT data FROM consent_forms WHERE id = $1', [formId])
  assert.deepEqual(updated.rows[0].data, { ...saved.rows[0].data, fatherName: 'שם האב', fatherSignature: signature })
  const replay = response()
  await submitSecondSignature({ body: { token: firstLink.token, signature } }, replay)
  assert.equal(replay.statusCode, 410)
  const openAgain = response()
  await openPublicForm({ body: { token: secondLink.token } }, openAgain)
  assert.equal(openAgain.statusCode, 410)
  const complete = response()
  await createSecondSignatureLink({ user: staff, body: { form_id: formId } }, complete)
  assert.equal(complete.statusCode, 404)
  const links = response()
  await getPupilFormLinks({ user: staff, params: { pupilId } }, links)
  assert.ok(links.body.filter(item => [firstLink.id, secondLink.id].includes(item.id)).every(item => item.status !== 'pending'))
})

test('divorced referral remains pending until the second parent signs', async () => {
  const link = await create('therapy-referral')
  const data = { ...referral(), familyStatus: 'גרושים', identityNumber: '111111111', motherSignature: '', fatherSignature: consent().motherSignature }
  const sent = response()
  await submitPublicForm({ body: { token: link.token, form_type: 'therapy-referral', data } }, sent)
  assert.equal(sent.statusCode, 201)
  const saved = await db.query("SELECT id FROM consent_forms WHERE data->>'identityNumber' = $1", [data.identityNumber])
  const formId = saved.rows[0].id
  const list = response()
  await getPupilConsents({ user: staff, params: { pupilId } }, list)
  const pending = list.body.find(form => form.id === formId)
  assert.equal(pending.requires_both, true)
  assert.equal(pending.has_mother_signature, false)
  assert.equal(pending.has_father_signature, true)
  const second = response()
  await createSecondSignatureLink({ user: staff, body: { form_id: formId } }, second)
  assert.equal(second.statusCode, 201)
  assert.equal(second.body.signature_field, 'motherSignature')
  const signed = response()
  await submitSecondSignature({ body: { token: second.body.token, signature: consent().motherSignature, signerName: 'שם האם' } }, signed)
  assert.equal(signed.statusCode, 201)
  const updated = await db.query('SELECT data FROM consent_forms WHERE id = $1', [formId])
  assert.equal(updated.rows[0].data.motherName, 'שם האם')
  assert.equal(updated.rows[0].data.fatherSignature, data.fatherSignature)
  const complete = response()
  await getPupilConsents({ user: staff, params: { pupilId } }, complete)
  assert.equal(complete.body.find(form => form.id === formId).has_mother_signature, true)
})

test('a prefilled signer name cannot be overwritten and the link remains usable', async () => {
  const link = await create()
  const data = { ...consent(), identityNumber: '222222223', fatherName: 'שם קיים' }
  const sent = response()
  await submitPublicForm({ body: { token: link.token, data } }, sent)
  assert.equal(sent.statusCode, 201)
  const rows = await db.query("SELECT id FROM consent_forms WHERE data->>'identityNumber' = $1", [data.identityNumber])
  const second = response()
  await createSecondSignatureLink({ user: staff, body: { form_id: rows.rows[0].id } }, second)
  assert.equal(second.statusCode, 201)
  const changed = response()
  await submitSecondSignature({ body: { token: second.body.token, signature: data.motherSignature, signerName: 'שם אחר' } }, changed)
  assert.equal(changed.statusCode, 410)
  const opened = response()
  await openPublicForm({ body: { token: second.body.token } }, opened)
  assert.equal(opened.statusCode, 200)
  const signed = response()
  await submitSecondSignature({ body: { token: second.body.token, signature: data.motherSignature, signerName: data.fatherName } }, signed)
  assert.equal(signed.statusCode, 201)
  const saved = await db.query('SELECT data FROM consent_forms WHERE id = $1', [rows.rows[0].id])
  assert.equal(saved.rows[0].data.fatherName, data.fatherName)
  assert.equal(saved.rows[0].data.motherSignature, data.motherSignature)
})

test('a previously opened second-signature form can still submit without a name field', async () => {
  const link = await create()
  const data = { ...consent(), identityNumber: '222222224' }
  const sent = response()
  await submitPublicForm({ body: { token: link.token, data } }, sent)
  assert.equal(sent.statusCode, 201)
  const rows = await db.query("SELECT id, data FROM consent_forms WHERE data->>'identityNumber' = $1", [data.identityNumber])
  const second = response()
  await createSecondSignatureLink({ user: staff, body: { form_id: rows.rows[0].id } }, second)
  const signed = response()
  await submitSecondSignature({ body: { token: second.body.token, signature: data.motherSignature } }, signed)
  assert.equal(signed.statusCode, 201)
  const saved = await db.query('SELECT data FROM consent_forms WHERE id = $1', [rows.rows[0].id])
  assert.deepEqual(saved.rows[0].data, { ...rows.rows[0].data, fatherSignature: data.motherSignature })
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
  const rows = await db.query("SELECT pupil_id, data FROM consent_forms WHERE form_type = 'psychological-intervention' AND data->>'identityNumber' = '123456789'")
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

test('unreturned form links are listed globally with class and response-status filtering', async () => {
  const consentRow = await db.query(
    'INSERT INTO consent_forms (pupil_id, data) VALUES ($1, $2::jsonb) RETURNING id',
    [pupilId, JSON.stringify(consent())]
  )
  const secondFormId = consentRow.rows[0].id
  await db.query(`
    INSERT INTO form_links (
      token_hash, form_type, pupil_id, pupil_name, class_name, created_by, expires_at,
      used_at, revoked_at, consent_form_id, signature_field
    ) VALUES
      ('pending-a', 'psychological-intervention', $1, 'תלמיד בדיקה', 'א1', 1, now() + interval '7 days', NULL, NULL, NULL, NULL),
      ('expired-a', 'therapy-referral', $1, 'תלמיד בדיקה', 'א1', 1, now() - interval '1 day', NULL, NULL, NULL, NULL),
      ('pending-b', 'psychological-intervention', $2, 'תלמיד אחר', 'ב1', 1, now() + interval '7 days', NULL, NULL, NULL, NULL),
      ('revoked-a', 'psychological-intervention', $1, 'תלמיד בדיקה', 'א1', 1, now() + interval '7 days', NULL, now(), NULL, NULL),
      ('used-a', 'psychological-intervention', $1, 'תלמיד בדיקה', 'א1', 1, now() + interval '7 days', now(), NULL, NULL, NULL),
      ('signature-a', 'psychological-intervention', $1, 'תלמיד בדיקה', 'א1', 1, now() + interval '7 days', NULL, NULL, $3, 'fatherSignature')
  `, [pupilId, otherPupilId, secondFormId])
  const inserted = await db.query(
    "SELECT id, token_hash FROM form_links WHERE token_hash = ANY($1::text[])",
    [['pending-a', 'expired-a', 'pending-b', 'revoked-a', 'used-a', 'signature-a']]
  )
  const insertedIds = new Set(inserted.rows.map(link => link.id))

  const staffLinks = response()
  await getUnreturnedFormLinks({ user: staff }, staffLinks)
  assert.equal(staffLinks.statusCode, 200)
  const relevantStaffLinks = staffLinks.body.filter(link => insertedIds.has(link.id))
  assert.equal(relevantStaffLinks.length, 2)
  assert.deepEqual(relevantStaffLinks.map(link => link.pupil_name), ['תלמיד בדיקה', 'תלמיד בדיקה'])
  assert.deepEqual(relevantStaffLinks.map(link => link.status).sort(), ['expired', 'pending'])

  const adminLinks = response()
  await getUnreturnedFormLinks({ user: { ...staff, role: 'admin', grade: null } }, adminLinks)
  assert.equal(adminLinks.statusCode, 200)
  const relevantAdminLinks = adminLinks.body.filter(link => insertedIds.has(link.id))
  assert.equal(relevantAdminLinks.length, 3)
  assert.deepEqual(relevantAdminLinks.map(link => link.pupil_name).sort(), ['תלמיד אחר', 'תלמיד בדיקה', 'תלמיד בדיקה'])

  const noClass = response()
  await getUnreturnedFormLinks({ user: { ...staff, grade: null } }, noClass)
  assert.equal(noClass.statusCode, 403)
})
