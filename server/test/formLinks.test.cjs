const { test, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const { createHash } = require('node:crypto')
const { PNG } = require('pngjs')

const pupilId = '11111111-1111-4111-8111-111111111111'
const linkId = '22222222-2222-4222-8222-222222222222'
const type = 'psychological-intervention'
const teacher = { user_id: 1, role: 'user', grade: 'א1' }
const pupil = { id: pupilId, name: 'תלמיד בדיקה', class_name: 'א1' }
let link
let answers
let queries

const dbPath = require.resolve('../dist/db.js')
require.cache[dbPath] = {
  id: dbPath, filename: dbPath, loaded: true,
  exports: { __esModule: true, default: async (parts, ...values) => {
    const text = parts.join('?')
    queries.push({ text, values })
    if (text.includes('INSERT INTO form_links')) {
      const [hash, formType, userId, id, cls] = values
      if (id !== pupil.id || (cls !== null && cls !== pupil.class_name)) return []
      link = {
        id: linkId, token_hash: hash, form_type: formType, pupil_id: id, pupil_name: pupil.name,
        class_name: pupil.class_name, created_by: userId, created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), used_at: null, revoked_at: null
      }
      const { token_hash, pupil_name, class_name, created_by, ...metadata } = link
      return [{ ...metadata, status: 'pending' }]
    }
    if (text.includes('SELECT l.form_type, l.pupil_name, l.class_name')) {
      if (!link || link.token_hash !== values[0] || link.used_at || link.revoked_at || Date.parse(link.expires_at) <= Date.now()) return []
      return [{ form_type: link.form_type, pupil_name: link.pupil_name, class_name: link.class_name }]
    }
    if (text.includes('WITH consumed AS')) {
      const [hash, formType, name, className, json] = values
      if (!link || link.token_hash !== hash || link.used_at || link.revoked_at ||
          Date.parse(link.expires_at) <= Date.now() || formType !== link.form_type ||
          name !== link.pupil_name || className !== link.class_name) return []
      link.used_at = new Date().toISOString()
      answers.push({ pupil_id: link.pupil_id, data: JSON.parse(json) })
      return [{ id: '33333333-3333-4333-8333-333333333333' }]
    }
    if (text.includes('UPDATE form_links SET revoked_at')) {
      const [id, cls] = values
      if (!link || link.id !== id || link.used_at || link.revoked_at ||
          Date.parse(link.expires_at) <= Date.now() || (cls !== null && cls !== link.class_name)) return []
      link.revoked_at = new Date().toISOString()
      return [{ id }]
    }
    throw new Error('Unexpected SQL: ' + text)
  } }
}

const { createFormLink, openPublicForm, submitPublicForm, revokeFormLink } = require('../dist/controllers/formLinkController.js')
const { validConsentData } = require('../dist/controllers/consentController.js')

function response() {
  return {
    statusCode: 200, headers: {},
    status(code) { this.statusCode = code; return this },
    setHeader(name, value) { this.headers[name] = value },
    json(body) { this.body = body; return this }
  }
}

function signature(ink = true) {
  const image = new PNG({ width: 480, height: 140 })
  if (ink) image.data[3] = 255
  return 'data:image/png;base64,' + PNG.sync.write(image).toString('base64')
}

function consent() {
  return {
    date: '2026-01-01', pupilName: pupil.name, identityNumber: '123456789', birthDate: '2019-01-01',
    parentNames: 'הורים', address: 'כתובת', className: pupil.class_name, school: 'בית ספר',
    educator: 'מחנכת', psychologist: 'פסיכולוגית', familyStatus: 'נשואים',
    familyStatusOther: '', motherName: 'אם', fatherName: '',
    motherSignature: signature(), fatherSignature: ''
  }
}

async function create(user = teacher) {
  const res = response()
  await createFormLink({ user, body: { pupil_id: pupilId, form_type: type } }, res)
  return res
}

beforeEach(() => { link = null; answers = []; queries = [] })

test('only an authorized class can create a link; the stored token is hashed', async () => {
  assert.equal((await create({ ...teacher, grade: 'ב1' })).statusCode, 404)
  assert.equal((await create({ ...teacher, grade: null })).statusCode, 403)
  const res = await create()
  assert.equal(res.statusCode, 201)
  assert.match(res.body.token, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(link.token_hash, createHash('sha256').update(res.body.token).digest('hex'))
  assert.notEqual(link.token_hash, res.body.token)
  assert.match(queries.at(-1).text, /class_name\s*=/)
  assert.match(queries.at(-1).text, /interval '7 days'/)
})

test('a valid link reveals only the assigned pupil and accepts exactly one submission', async () => {
  const token = (await create()).body.token
  const opened = response()
  await openPublicForm({ body: { token } }, opened)
  assert.deepEqual(opened.body, { form_type: type, pupil_name: pupil.name, class_name: pupil.class_name })
  const mismatch = response()
  await submitPublicForm({ body: { token, data: { ...consent(), pupilName: 'אחר' } } }, mismatch)
  assert.equal(mismatch.statusCode, 410)
  assert.equal(answers.length, 0)
  const first = response()
  const second = response()
  await Promise.all([
    submitPublicForm({ body: { token, data: { ...consent(), extra: 'ignored' } } }, first),
    submitPublicForm({ body: { token, data: consent() } }, second)
  ])
  assert.deepEqual([first.statusCode, second.statusCode].sort(), [201, 410])
  assert.equal(answers.length, 1)
  assert.equal(answers[0].pupil_id, pupilId)
  assert.equal(answers[0].data.extra, undefined)
  const statement = queries.find(q => q.text.includes('WITH consumed AS')).text
  assert.match(statement, /UPDATE form_links SET used_at = now\(\)/)
  assert.match(statement, /used_at IS NULL AND revoked_at IS NULL AND expires_at > now\(\)/)
  assert.match(statement, /INSERT INTO consent_forms/)
  const again = response()
  await openPublicForm({ body: { token } }, again)
  assert.equal(again.statusCode, 410)
})

test('expired or revoked links cannot be opened or submitted', async () => {
  let token = (await create()).body.token
  link.expires_at = '2000-01-01T00:00:00Z'
  let res = response()
  await submitPublicForm({ body: { token, data: consent() } }, res)
  assert.equal(res.statusCode, 410)
  token = (await create()).body.token
  res = response()
  await revokeFormLink({ user: { ...teacher, grade: 'ב1' }, params: { id: linkId } }, res)
  assert.equal(res.statusCode, 404)
  res = response()
  await revokeFormLink({ user: teacher, params: { id: linkId } }, res)
  assert.equal(res.statusCode, 200)
  res = response()
  await openPublicForm({ body: { token } }, res)
  assert.equal(res.statusCode, 410)
})

test('rejects empty, malformed and oversized-dimension signatures', () => {
  assert.equal(validConsentData(consent()), true)
  assert.equal(validConsentData({ ...consent(), fatherName: 'אב' }), true)
  assert.equal(validConsentData({ ...consent(), motherSignature: signature(false) }), false)
  assert.equal(validConsentData({ ...consent(), motherSignature: 'data:image/png;base64,AAAA' }), false)
  assert.equal(validConsentData({ ...consent(), birthDate: '2026-02-30' }), false)
  const forged = Buffer.from(signature().split(',')[1], 'base64')
  forged.writeUInt32BE(50000, 16)
  assert.equal(validConsentData({ ...consent(), motherSignature: 'data:image/png;base64,' + forged.toString('base64') }), false)
})

test('public endpoints do not require login, while staff endpoints do', async () => {
  const express = require('express')
  const app = express()
  app.use(express.json())
  app.use('/public', require('../dist/routes/publicFormRoutes.js').default)
  app.use('/staff', require('../dist/routes/formLinkRoutes.js').default)
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  try {
    const address = server.address()
    const base = `http://127.0.0.1:${address.port}`
    const publicResponse = await fetch(`${base}/public/open`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: '' })
    })
    assert.equal(publicResponse.status, 410)
    assert.equal(publicResponse.headers.get('cache-control'), 'no-store')
    const staffResponse = await fetch(`${base}/staff`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pupil_id: pupilId, form_type: type })
    })
    assert.equal(staffResponse.status, 401)
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
  }
})
