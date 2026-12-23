const { test } = require('node:test')
const assert = require('node:assert/strict')
const { PGlite } = require('@electric-sql/pglite')
const jwt = require('jsonwebtoken')

test('a version 8 database applies current schema migrations on startup', async () => {
  const db = new PGlite()
  await db.exec(`
    CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    INSERT INTO app_meta VALUES ('schema_version', '8');
    CREATE TABLE form_links (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), token_hash TEXT NOT NULL UNIQUE,
      form_type TEXT NOT NULL, pupil_id UUID NOT NULL, pupil_name TEXT NOT NULL,
      class_name TEXT NOT NULL, created_by INTEGER, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ, revoked_at TIMESTAMPTZ
    );
  `)
  const dbPath = require.resolve('../dist/db.js')
  require.cache[dbPath] = {
    id: dbPath, filename: dbPath, loaded: true,
    exports: { __esModule: true, default: async (parts, ...values) => {
      let query = parts[0]
      for (let i = 0; i < values.length; i++) query += `$${i + 1}` + parts[i + 1]
      return (await db.query(query, values)).rows
    } }
  }
  process.env.VERCEL = '1'
  process.env.JWT_SECRET = 'dashboard-migration-test-secret'
  const app = require('../dist/app.js').default
  const server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener))
  })
  try {
    const address = server.address()
    const response = await fetch(`http://127.0.0.1:${address.port}/api/public-forms/open`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: '' })
    })
    assert.equal(response.status, 410)
    const columns = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'form_links' AND column_name IN ('consent_form_id', 'signature_field')")
    assert.deepEqual(columns.rows.map(row => row.column_name).sort(), ['consent_form_id', 'signature_field'])
    const version = await db.query("SELECT value FROM app_meta WHERE key = 'schema_version'")
    assert.equal(version.rows[0].value, '14')
    const pupilActivityTable = await db.query("SELECT to_regclass('pupil_update_activity') AS table_name")
    assert.equal(pupilActivityTable.rows[0].table_name, 'pupil_update_activity')
    const pupilActivityColumns = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'pupil_update_activity'")
    assert.ok(pupilActivityColumns.rows.some(row => row.column_name === 'action'))
    assert.ok(pupilActivityColumns.rows.some(row => row.column_name === 'changed_fields'))
    const user = await db.query(
      "INSERT INTO users (user_name, email, password, role) VALUES ('Dashboard Test', 'dashboard@test.local', 'hashed-password', 'user') RETURNING user_id"
    )
    const token = jwt.sign({ user_id: user.rows[0].user_id, email: 'dashboard@test.local' }, process.env.JWT_SECRET)
    const dashboard = await fetch(`http://127.0.0.1:${address.port}/api/dashboard/activity`, {
      headers: { Authorization: `Bearer ${token}` }
    })
    assert.equal(dashboard.status, 200)
    const dashboardData = await dashboard.json()
    assert.equal(dashboardData.weeks.length, 24)
    assert.ok(dashboardData.weeks.every(row => row.metric !== 'lesson_plans'))
    const admin = await db.query(
      "INSERT INTO users (user_name, email, password, role) VALUES ('Dashboard Admin', 'dashboard-admin@test.local', 'hashed-password', 'admin') RETURNING user_id"
    )
    const adminToken = jwt.sign(
      { user_id: admin.rows[0].user_id, email: 'dashboard-admin@test.local' },
      process.env.JWT_SECRET
    )
    const adminDashboard = await fetch(`http://127.0.0.1:${address.port}/api/dashboard/activity?user_id=${admin.rows[0].user_id}`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    })
    assert.equal(adminDashboard.status, 200)
    const adminData = await adminDashboard.json()
    assert.equal(adminData.weeks.length, 32)
    assert.deepEqual(adminData.forms_sent, [])
    assert.deepEqual(adminData.pupil_changes, [])
    const lessonPlanColumns = await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'lesson_plans'")
    assert.deepEqual(
      lessonPlanColumns.rows.map(row => row.column_name).sort(),
      ['class_name', 'file_name', 'file_type', 'file_url', 'id', 'plan_id', 'public_id', 'subject', 'uploaded_at', 'uploaded_by', 'uploaded_by_name']
    )
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()))
    await db.close()
  }
})
