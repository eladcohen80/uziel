const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const express = require('express')
const jwt = require('jsonwebtoken')
const { PGlite } = require('@electric-sql/pglite')

process.env.JWT_SECRET = 'lesson-plan-test-secret'
process.env.CLOUDINARY_CLOUD_NAME = 'test-cloud'
process.env.CLOUDINARY_API_KEY = 'test-key'
process.env.CLOUDINARY_API_SECRET = 'test-cloudinary-secret'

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

const { cloudinary } = require('../dist/utils/cloudinary.js')
const lessonPlanRoutes = require('../dist/routes/lessonPlanRoutes.js').default
const app = express()
app.use(express.json())
app.use('/api/lesson-plans', lessonPlanRoutes)

let server
let baseUrl

function token(userId) {
  return jwt.sign({ user_id: userId, email: `user${userId}@test.local` }, process.env.JWT_SECRET)
}

function uploadProof(publicId) {
  const version = 1234567890
  const signature = cloudinary.utils.api_sign_request(
    { public_id: publicId, version },
    process.env.CLOUDINARY_API_SECRET
  )
  return {
    publicId,
    cloudinaryVersion: version,
    cloudinarySignature: signature,
    fileUrl: `https://res.cloudinary.com/test-cloud/raw/authenticated/v${version}/${publicId}`
  }
}

async function saveLessonPlan(userId, publicId) {
  const response = await fetch(`${baseUrl}/api/lesson-plans`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token(userId)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      subject: 'נושא בדיקה',
      className: 'א1',
      fileName: 'מערך.pdf',
      fileType: 'pdf',
      ...uploadProof(publicId)
    })
  })
  return { response, body: await response.json() }
}

async function deleteLessonPlan(userId, id) {
  const response = await fetch(`${baseUrl}/api/lesson-plans/${id}`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token(userId)}` }
  })
  return { response, body: await response.json() }
}

async function saveLessonPlanFiles(userId, publicIds) {
  const files = publicIds.map(publicId => ({
    fileName: `${publicId.split('/').pop()}`,
    fileType: 'pdf',
    ...uploadProof(publicId)
  }))
  const response = await fetch(`${baseUrl}/api/lesson-plans`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token(userId)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      subject: 'מערך עם שני קבצים',
      className: 'א1',
      files
    })
  })
  return { response, body: await response.json() }
}

async function deleteLessonPlanFile(userId, id, publicId) {
  const response = await fetch(`${baseUrl}/api/lesson-plans/${id}/files`, {
    method: 'DELETE',
    headers: { authorization: `Bearer ${token(userId)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ publicId })
  })
  return { response, body: await response.json() }
}

async function addLessonPlanFile(userId, id, publicId) {
  const response = await fetch(`${baseUrl}/api/lesson-plans/${id}/files`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token(userId)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      fileName: `${publicId.split('/').pop()}`,
      fileType: 'pdf',
      ...uploadProof(publicId)
    })
  })
  return { response, body: await response.json() }
}

before(async () => {
  cloudinary.api.resource = async publicId => ({
    public_id: publicId, type: 'authenticated', resource_type: 'raw', version: 1234567890
  })
  await db.exec(`
    CREATE TABLE users (
      user_id INTEGER PRIMARY KEY, user_name TEXT NOT NULL, role TEXT NOT NULL
    );
    CREATE TABLE teachers (user_id INTEGER, grade TEXT);
    CREATE TABLE lesson_plans (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), subject TEXT NOT NULL, class_name TEXT NOT NULL,
      file_url TEXT NOT NULL, file_name TEXT NOT NULL, file_type TEXT NOT NULL, public_id TEXT, plan_id UUID,
      uploaded_by INTEGER, uploaded_by_name TEXT NOT NULL, uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    INSERT INTO users VALUES (1, 'מעלה', 'user'), (2, 'משתמש אחר', 'user'), (3, 'מנהלת', 'admin');
  `)
  server = app.listen(0)
  await new Promise(resolve => server.once('listening', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  server.close()
  await db.close()
})

test('lesson plans are admin-only and deletion preserves records on failure', async () => {
  let destroyed
  const originalDestroy = cloudinary.uploader.destroy
  cloudinary.uploader.destroy = async (publicId, options) => {
    destroyed = { publicId, options }
    return { result: 'error' }
  }
  try {
    const regularUserHeaders = { authorization: `Bearer ${token(1)}` }
    const forbiddenList = await fetch(`${baseUrl}/api/lesson-plans`, { headers: regularUserHeaders })
    assert.equal(forbiddenList.status, 403)

    const forbiddenSignature = await fetch(`${baseUrl}/api/lesson-plans/upload-signature`, { headers: regularUserHeaders })
    assert.equal(forbiddenSignature.status, 403)

    const invalidUpload = await fetch(`${baseUrl}/api/lesson-plans`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token(1)}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        subject: 'נושא בדיקה', className: 'א1', fileName: 'מערך.pdf', fileType: 'pdf',
        ...uploadProof('lesson_plans/forged.pdf'),
        cloudinarySignature: 'invalid'
      })
    })
    assert.equal(invalidUpload.status, 403)

    const invalidAdminUpload = await fetch(`${baseUrl}/api/lesson-plans`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token(3)}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        subject: 'נושא בדיקה', className: 'א1', fileName: 'מערך.pdf', fileType: 'pdf',
        ...uploadProof('lesson_plans/forged.pdf'),
        cloudinarySignature: 'invalid'
      })
    })
    assert.equal(invalidAdminUpload.status, 400)

    const created = await saveLessonPlan(3, 'lesson_plans/owned.pdf')
    assert.equal(created.response.status, 201)
    assert.equal(created.body.can_delete, true)
    assert.equal(created.body.files[0].file_url, undefined)

    const uploadSignature = await fetch(`${baseUrl}/api/lesson-plans/upload-signature`, {
      headers: { authorization: `Bearer ${token(3)}` }
    })
    const signatureData = await uploadSignature.json()
    assert.equal(signatureData.type, 'authenticated')
    assert.equal(signatureData.signature, cloudinary.utils.api_sign_request({
      timestamp: signatureData.timestamp,
      folder: signatureData.folder,
      upload_preset: signatureData.uploadPreset,
      type: 'authenticated'
    }, process.env.CLOUDINARY_API_SECRET))

    const forbidden = await deleteLessonPlan(2, created.body.id)
    assert.equal(forbidden.response.status, 403)
    assert.equal(destroyed, undefined)

    const failed = await deleteLessonPlan(3, created.body.id)
    assert.equal(failed.response.status, 502)
    assert.deepEqual(destroyed, {
      publicId: 'lesson_plans/owned.pdf',
      options: { resource_type: 'raw', type: 'authenticated', invalidate: true }
    })
    assert.equal((await db.query('SELECT id FROM lesson_plans WHERE plan_id = $1', [created.body.id])).rows.length, 1)

    cloudinary.uploader.destroy = async () => ({ result: 'ok' })
    const deleted = await deleteLessonPlan(3, created.body.id)
    assert.equal(deleted.response.status, 200)
    assert.equal((await db.query('SELECT id FROM lesson_plans WHERE plan_id = $1', [created.body.id])).rows.length, 0)

    const second = await saveLessonPlan(3, 'lesson_plans/admin-delete.pdf')
    assert.equal(second.response.status, 201)
    const adminDeleted = await deleteLessonPlan(3, second.body.id)
    assert.equal(adminDeleted.response.status, 200)

    const multi = await saveLessonPlanFiles(3, [
      'lesson_plans/first.pdf',
      'lesson_plans/second.pdf'
    ])
    assert.equal(multi.response.status, 201)
    assert.equal(multi.body.files.length, 2)

    const forbiddenFile = await deleteLessonPlanFile(2, multi.body.id, 'lesson_plans/first.pdf')
    assert.equal(forbiddenFile.response.status, 403)

    const deletedFile = await deleteLessonPlanFile(3, multi.body.id, 'lesson_plans/first.pdf')
    assert.equal(deletedFile.response.status, 200)
    assert.equal((await db.query(
      'SELECT id FROM lesson_plans WHERE plan_id = $1',
      [multi.body.id]
    )).rows.length, 1)

    const forbiddenAdd = await addLessonPlanFile(2, multi.body.id, 'lesson_plans/forbidden-add.pdf')
    assert.equal(forbiddenAdd.response.status, 403)

    const added = await addLessonPlanFile(3, multi.body.id, 'lesson_plans/added.pdf')
    assert.equal(added.response.status, 201)
    assert.equal(added.body.public_id, 'lesson_plans/added.pdf')
    assert.equal((await db.query(
      'SELECT id FROM lesson_plans WHERE plan_id = $1',
      [multi.body.id]
    )).rows.length, 2)
  } finally {
    cloudinary.uploader.destroy = originalDestroy
  }
})

test('lesson plan downloads use the requested protected file and initialize Cloudinary before signing', async () => {
  const created = await saveLessonPlanFiles(3, ['lesson_plans/download-a.pdf', 'lesson_plans/download-b.pdf'])
  assert.equal(created.response.status, 201)
  const publicId = 'lesson_plans/download-b.pdf'
  const url = `${baseUrl}/api/lesson-plans/${created.body.id}/download?publicId=${encodeURIComponent(publicId)}`
  const headers = { authorization: `Bearer ${token(3)}` }
  const originalFetch = global.fetch
  const requests = []
  global.fetch = async (input, options) => {
    if (typeof input === 'string' && input.startsWith('https://res.cloudinary.com/')) {
      requests.push(input)
      assert.equal(options.redirect, 'error')
      return new Response('%PDF-test', { headers: { 'content-type': 'application/pdf' } })
    }
    return originalFetch(input, options)
  }
  try {
    cloudinary.config({ cloud_name: '', api_key: '', api_secret: '' })
    const response = await fetch(url, { headers })
    assert.equal(response.status, 200)
    assert.equal(await response.text(), '%PDF-test')
    assert.match(response.headers.get('content-type'), /application\/pdf/)
    assert.equal(requests.length, 1)
    assert.match(new URL(requests[0]).pathname, /\/raw\/authenticated\/s--[^/]+--\/.*download-b\.pdf$/)
    assert.match(response.headers.get('cache-control'), /no-store/)

    const missing = await fetch(
      `${baseUrl}/api/lesson-plans/${created.body.id}/download?publicId=${encodeURIComponent('lesson_plans/not-in-plan.pdf')}`,
      { headers }
    )
    assert.equal(missing.status, 404)
    assert.equal(requests.length, 1)

    const forbidden = await fetch(url, { headers: { authorization: `Bearer ${token(1)}` } })
    assert.equal(forbidden.status, 403)
  } finally {
    global.fetch = originalFetch
  }
})

test('public uploads are rejected and unmigrated files are not delivered', async () => {
  const proof = uploadProof('lesson_plans/public.pdf')
  const publicUpload = await fetch(`${baseUrl}/api/lesson-plans`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token(3)}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      subject: 'נושא בדיקה', className: 'א1', fileName: 'מערך.pdf', fileType: 'pdf',
      ...proof, fileUrl: proof.fileUrl.replace('/authenticated/', '/upload/')
    })
  })
  assert.equal(publicUpload.status, 400)

  const originalResource = cloudinary.api.resource
  cloudinary.api.resource = async publicId => ({
    public_id: publicId, type: 'upload', resource_type: 'raw', version: 1234567890
  })
  try {
    const forgedUpload = await saveLessonPlan(3, 'lesson_plans/forged-type.pdf')
    assert.equal(forgedUpload.response.status, 400)
  } finally {
    cloudinary.api.resource = originalResource
  }

  const created = await saveLessonPlan(3, 'lesson_plans/legacy.pdf')
  assert.equal(created.response.status, 201)
  await db.query("UPDATE lesson_plans SET file_url = replace(file_url, '/authenticated/', '/upload/') WHERE plan_id = $1", [created.body.id])
  const response = await fetch(
    `${baseUrl}/api/lesson-plans/${created.body.id}/download?publicId=${encodeURIComponent('lesson_plans/legacy.pdf')}`,
    { headers: { authorization: `Bearer ${token(3)}` } }
  )
  assert.equal(response.status, 409)
})

test('upstream authorization failures are reported without logging users out', async () => {
  const created = await saveLessonPlan(3, 'lesson_plans/blocked.pdf')
  assert.equal(created.response.status, 201)
  const originalFetch = global.fetch
  global.fetch = async (input, options) => {
    if (typeof input === 'string' && input.startsWith('https://res.cloudinary.com/')) {
      return new Response('', { status: 401 })
    }
    return originalFetch(input, options)
  }
  try {
    const response = await fetch(
      `${baseUrl}/api/lesson-plans/${created.body.id}/download?publicId=${encodeURIComponent('lesson_plans/blocked.pdf')}`,
      { headers: { authorization: `Bearer ${token(3)}` } }
    )
    assert.equal(response.status, 502)
    assert.match((await response.json()).error, /Cloudinary/)
  } finally {
    global.fetch = originalFetch
  }
})
