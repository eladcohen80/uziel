const { test } = require('node:test')
const assert = require('node:assert/strict')
const { PGlite } = require('@electric-sql/pglite')
const { protectLessonPlanFiles } = require('../scripts/protectLessonPlanFiles.cjs')

test('migration resumes safely after a rename succeeds but the response is lost', async () => {
  const db = new PGlite()
  const sql = async (parts, ...values) => {
    let query = parts[0]
    for (let i = 0; i < values.length; i++) query += `$${i + 1}` + parts[i + 1]
    return (await db.query(query, values)).rows
  }
  const publicId = 'lesson_plans/test.pdf'
  const oldUrl = `https://res.cloudinary.com/test-cloud/raw/upload/v1/${publicId}`
  const newUrl = `https://res.cloudinary.com/test-cloud/raw/authenticated/v2/${publicId}`
  let protectedAsset = false
  let renames = 0
  const cloudinary = {
    api: {
      async resource(id, options) {
        assert.equal(id, publicId)
        if ((options.type === 'authenticated') !== protectedAsset) throw { http_code: 404 }
        return { asset_id: 'asset-1', secure_url: protectedAsset ? newUrl : oldUrl }
      }
    },
    uploader: {
      async rename(from, to, options) {
        assert.equal(from, publicId)
        assert.equal(to, publicId)
        assert.equal(options.to_type, 'authenticated')
        assert.equal(options.invalidate, true)
        assert.equal(options.overwrite, false)
        renames++
        protectedAsset = true
        throw new Error('connection lost')
      }
    }
  }
  try {
    await db.exec('CREATE TABLE lesson_plans (id UUID PRIMARY KEY, file_url TEXT NOT NULL, public_id TEXT)')
    await db.query(
      'INSERT INTO lesson_plans VALUES ($1, $2, $3)',
      ['11111111-1111-4111-8111-111111111111', oldUrl, publicId]
    )
    await assert.rejects(protectLessonPlanFiles(sql, cloudinary, 'test-cloud'), /connection lost/)
    assert.equal(await protectLessonPlanFiles(sql, cloudinary, 'test-cloud'), 1)
    assert.equal((await db.query('SELECT file_url FROM lesson_plans')).rows[0].file_url, newUrl)
    assert.equal(renames, 1)
    assert.equal(await protectLessonPlanFiles(sql, cloudinary, 'test-cloud'), 0)
  } finally {
    await db.close()
  }
})

test('migration stops when the destination already belongs to another asset', async () => {
  const db = new PGlite()
  const sql = async (parts, ...values) => {
    let query = parts[0]
    for (let i = 0; i < values.length; i++) query += `$${i + 1}` + parts[i + 1]
    return (await db.query(query, values)).rows
  }
  let renamed = false
  const cloudinary = {
    api: { async resource(_id, options) { return { asset_id: options.type } } },
    uploader: { async rename() { renamed = true } }
  }
  try {
    await db.exec('CREATE TABLE lesson_plans (id UUID PRIMARY KEY, file_url TEXT NOT NULL, public_id TEXT)')
    await db.query('INSERT INTO lesson_plans VALUES ($1, $2, $3)', [
      '22222222-2222-4222-8222-222222222222',
      'https://res.cloudinary.com/test-cloud/raw/upload/v1/lesson_plans/test.pdf',
      'lesson_plans/test.pdf'
    ])
    await assert.rejects(protectLessonPlanFiles(sql, cloudinary, 'test-cloud'), /Cannot safely identify/)
    assert.equal(renamed, false)
  } finally {
    await db.close()
  }
})
