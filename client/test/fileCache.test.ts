import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clearFileCache, getCachedFile } from '../src/utils/fileCache.ts'

test('shares the file between concurrent preview and download requests', async () => {
  let requests = 0
  const fetchFile = async () => {
    requests++
    return new Response('file contents')
  }
  const [preview, download] = await Promise.all([
    getCachedFile('test:shared', fetchFile),
    getCachedFile('test:shared', fetchFile)
  ])
  assert.equal(requests, 1)
  assert.equal(await preview.text(), 'file contents')
  assert.equal(download, preview)
})

test('shows the server error and retries after a failed download', async () => {
  let requests = 0
  const fetchFile = async () => {
    requests++
    return requests === 1
      ? Response.json({ error: 'Cloudinary דחה את הגישה לקובץ' }, { status: 502 })
      : new Response('recovered')
  }
  await assert.rejects(getCachedFile('test:retry', fetchFile), /Cloudinary/)
  assert.equal(await (await getCachedFile('test:retry', fetchFile)).text(), 'recovered')
  assert.equal(requests, 2)
})

test('clearing the cache prevents reuse by the next session', async () => {
  let requests = 0
  const fetchFile = async () => new Response(String(++requests))
  assert.equal(await (await getCachedFile('test:session', fetchFile)).text(), '1')
  clearFileCache()
  assert.equal(await (await getCachedFile('test:session', fetchFile)).text(), '2')
})
