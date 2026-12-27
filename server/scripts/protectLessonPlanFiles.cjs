const { getCloudinaryFileFromUrl } = require('../dist/utils/lessonPlanCloudinary.js')

async function findAsset(cloudinary, publicId, type) {
  try {
    return await cloudinary.api.resource(publicId, { resource_type: 'raw', type })
  } catch (error) {
    if (error && (error.http_code === 404 || error.error?.http_code === 404)) return null
    throw error
  }
}

async function protectLessonPlanFiles(sql, cloudinary, cloudName) {
  await sql`
    CREATE TABLE IF NOT EXISTS lesson_plan_protection_migration (
      public_id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL
    )
  `
  const rows = await sql`SELECT id, file_url, public_id FROM lesson_plans ORDER BY id`
  const groups = new Map()
  for (const row of rows) {
    const ref = getCloudinaryFileFromUrl(row.file_url, cloudName)
    if (!ref || (row.public_id && row.public_id !== ref.publicId)) {
      throw new Error(`Invalid stored Cloudinary reference for lesson plan file ${row.id}`)
    }
    if (ref.type === 'authenticated') continue
    const group = groups.get(ref.publicId) || []
    group.push(row)
    groups.set(ref.publicId, group)
  }

  for (const [publicId, files] of groups) {
    const journal = await sql`
      SELECT asset_id FROM lesson_plan_protection_migration WHERE public_id = ${publicId}
    `
    let source = await findAsset(cloudinary, publicId, 'upload')
    let target = await findAsset(cloudinary, publicId, 'authenticated')
    let assetId = journal[0]?.asset_id
    if (!assetId) {
      if (!source?.asset_id || target) throw new Error('Cannot safely identify the asset to migrate')
      assetId = source.asset_id
      await sql`
        INSERT INTO lesson_plan_protection_migration (public_id, asset_id)
        VALUES (${publicId}, ${assetId})
      `
    }
    if ((source && source.asset_id !== assetId) || (target && target.asset_id !== assetId)) {
      throw new Error('Cloudinary asset identity changed during migration')
    }
    if (source && target) throw new Error('Both source and destination assets exist')
    if (source) {
      await cloudinary.uploader.rename(publicId, publicId, {
        resource_type: 'raw', type: 'upload', to_type: 'authenticated',
        invalidate: true, overwrite: false
      })
      source = await findAsset(cloudinary, publicId, 'upload')
      target = await findAsset(cloudinary, publicId, 'authenticated')
    }
    if (source || !target || target.asset_id !== assetId ||
        getCloudinaryFileFromUrl(target.secure_url, cloudName)?.type !== 'authenticated' ||
        getCloudinaryFileFromUrl(target.secure_url, cloudName)?.publicId !== publicId) {
      throw new Error('Cloudinary did not confirm the protected asset')
    }
    for (const file of files) {
      const updated = await sql`
        UPDATE lesson_plans SET file_url = ${target.secure_url}, public_id = ${publicId}
        WHERE id = ${file.id} AND file_url = ${file.file_url} RETURNING id
      `
      if (updated.length !== 1) throw new Error(`Lesson plan file changed during migration: ${file.id}`)
    }
  }
  return groups.size
}

if (require.main === module) {
  if (process.argv.length !== 3 || process.argv[2] !== '--execute') {
    console.error('Run with --execute after deploying the protected-file changes and stopping concurrent uploads.')
    process.exitCode = 1
  } else {
    const { cloudinary, getCloudinaryCredentials } = require('../dist/utils/cloudinary.js')
    const credentials = getCloudinaryCredentials()
    if (!credentials || !process.env.DATABASE_URL) {
      console.error('DATABASE_URL and Cloudinary credentials must be configured.')
      process.exitCode = 1
    } else {
      const sql = require('../dist/db.js').default
      protectLessonPlanFiles(sql, cloudinary, credentials.cloudName)
        .then(count => console.log(`Protected ${count} Cloudinary assets.`))
        .catch(error => {
          console.error('Migration stopped:', error.message)
          process.exitCode = 1
        })
    }
  }
}

module.exports = { protectLessonPlanFiles }
