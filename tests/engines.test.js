import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import sharp from 'sharp'
import ffmpeg from 'ffmpeg-static'
import { PDFDocument } from 'pdf-lib'
import { unzipSync, zipSync } from 'fflate'

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
let origin, server, dir, fixture, matrix
before(async () => {
  const port = await new Promise(resolve => { const socket = createServer().listen(0, '127.0.0.1', () => { const { port } = socket.address(); socket.close(() => resolve(port)) }) })
  origin = 'http://127.0.0.1:' + port
  dir = await mkdtemp(join(tmpdir(), 'fileform-tests-'))
  server = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', FILEFORM_ADMIN_TOKEN: 'fixture-admin', FILEFORM_API_KEYS: 'fixture-api' }, stdio: 'inherit' })
  for (let retry = 0; retry < 40; retry++) {
    try { const response = await fetch(origin + '/api/capabilities'); matrix = (await response.json()).matrix; break } catch { await pause(100) }
  }
  assert.ok(matrix, 'server starts')
  fixture = await sharp({ create: { width: 80, height: 60, channels: 3, background: '#4064f8' } }).png().toBuffer()
})
after(async () => { server?.kill(); if (dir) await rm(dir, { recursive: true, force: true }) })

async function submit(category, output, files, { operation, options, key } = {}) {
  const data = new FormData()
  for (const [name, contents] of files) data.append('files', new Blob([contents]), name)
  data.append('category', category); data.append('output', output)
  if (operation) data.append('operation', operation)
  if (options) data.append('options', JSON.stringify(options))
  const response = await fetch(origin + (key ? '/api/v1/jobs' : '/api/jobs'), { method: 'POST', body: data, headers: key ? { Authorization: 'Bearer ' + key } : {} })
  assert.equal(response.status, 202, await response.clone().text())
  const { id, token } = await response.json()
  return { url: origin + (key ? '/api/v1/jobs/' : '/api/jobs/') + id, headers: { 'X-Job-Token': token, ...(key ? { Authorization: 'Bearer ' + key } : {}) } }
}
async function result(job) {
  for (let i = 0; i < 160; i++) {
    const response = await fetch(job.url, { headers: job.headers })
    const data = await response.json()
    if (data.status === 'failed') throw Error(data.error)
    if (data.status === 'done') {
      const file = await fetch(job.url + '/download', { headers: job.headers })
      assert.equal(file.status, 200)
      assert.equal((await fetch(job.url, { method: 'DELETE', headers: job.headers })).status, 204)
      return Buffer.from(await file.arrayBuffer())
    }
    await pause(175)
  }
  throw Error('Conversion timed out.')
}
test('raster format conversions and resize return readable bytes', async () => {
  for (const format of ['jpg', 'webp', 'avif', 'gif', 'tiff', 'bmp', 'ico', 'pdf']) {
    assert.ok(matrix.image.png.includes(format))
    const bytes = await result(await submit('image', format, [['photo.png', fixture]], { options: { width: 40 } }))
    if (format === 'pdf') assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1)
    else if (format === 'bmp') assert.equal(bytes.subarray(0, 2).toString(), 'BM')
    else if (format === 'ico') assert.equal(bytes.readUInt16LE(2), 1)
    else assert.equal((await sharp(bytes).metadata()).width, 40)
  }
})
test('PDF merge and split preserve page count and order', async () => {
  const left = await PDFDocument.create(), right = await PDFDocument.create()
  left.addPage([102, 150]); right.addPage([200, 300]); right.addPage([230, 340])
  const merged = await result(await submit('pdf', 'pdf', [['left.pdf', await left.save()], ['right.pdf', await right.save()]], { operation: 'merge' }))
  const pdf = await PDFDocument.load(merged)
  assert.deepEqual(pdf.getPages().map(page => page.getWidth()), [102, 200, 230])
  const split = unzipSync(await result(await submit('pdf', 'zip', [['merged.pdf', merged]], { operation: 'split', options: { pages: '2-3' } })))
  assert.deepEqual(Object.keys(split), ['page-2.pdf', 'page-3.pdf'])
  const rotated = await result(await submit('pdf', 'pdf', [['merged.pdf', merged]], { operation: 'rotate', options: { pages: '2', angle: 180 } }))
  assert.equal((await PDFDocument.load(rotated)).getPage(1).getRotation().angle, 180)
})
test('PDF raster and text outputs contain the requested content', async () => {
  const source = await PDFDocument.create()
  const page = source.addPage([150, 120])
  page.drawText('LootOps Convert PDF test', { x: 12, y: 30, size: 12 })
  const fixture = await source.save()
  const rgb = await result(await submit('pdf', 'png', [['text.pdf', fixture]], { options: { dpi: 144 } }))
  assert.equal((await sharp(rgb).metadata()).width, 300)
  const text = await result(await submit('pdf', 'txt', [['text.pdf', fixture]]))
  assert.match(text.toString(), /LootOps Convert PDF test/)
})
test('Markdown and spreadsheet conversions preserve source data', async () => {
  const html = await result(await submit('document', 'html', [['notes.md', Buffer.from('# Notes\n\n**Hello** world')]]))
  assert.match(html.toString(), /<strong>Hello<\/strong>/)
  const sheet = await result(await submit('spreadsheet', 'xlsx', [['data.csv', Buffer.from('name,count\napple,2\npear,3')]]))
  const rows = await result(await submit('spreadsheet', 'json', [['data.xlsx', sheet]]))
  assert.deepEqual(JSON.parse(rows), [['name', 'count'], ['apple', '2'], ['pear', '3']])
})
test('archive conversion preserves file names and contents', async () => {
  const source = zipSync({ 'folder/readme.txt': Buffer.from('kept') })
  const tar = await result(await submit('archive', 'tar', [['test.zip', source]]))
  const zip = await result(await submit('archive', 'zip', [['test.tar', tar]]))
  assert.equal(Buffer.from(unzipSync(zip)['folder/readme.txt']).toString(), 'kept')
})
test('video and audio conversions produce decodable files', async () => {
  const ffmpegPath = process.env.FFMPEG_PATH || ffmpeg || 'ffmpeg'
  const clip = join(dir, 'fixture.mp4')
  execFileSync(ffmpegPath, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=96x64:rate=10', '-f', 'lavfi', '-i', 'anullsrc=r=24000:cl=mono', '-t', '0.8', '-threads', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip])
  const webm = await result(await submit('video', 'webm', [['clip.mp4', await readFile(clip)]]))
  assert.equal(webm.readUInt32BE(0), 0x1a45dfa3)
  const wav = await result(await submit('video', 'wav', [['clip.mp4', await readFile(clip)]]))
  assert.equal(wav.subarray(0, 4).toString(), 'RIFF')
  const flac = await result(await submit('audio', 'flac', [['clip.wav', wav]]))
  assert.equal(flac.subarray(0, 4).toString(), 'fLaC')
})
test('jobs require a private token and verify file content', async () => {
  const job = await submit('image', 'png', [['wrong.png', Buffer.from('plain text')]], { key: 'fixture-api' })
  assert.equal((await fetch(job.url)).status, 401)
  assert.equal((await fetch(job.url, { headers: { Authorization: 'Bearer fixture-api' } })).status, 404)
  await assert.rejects(() => result(job), /contents do not match/i)
  await fetch(job.url, { method: 'DELETE', headers: job.headers })
  assert.equal((await fetch(origin + '/api/admin')).status, 401)
  const stats = await fetch(origin + '/api/admin', { headers: { Authorization: 'Bearer fixture-admin' } }).then(r => r.json())
  assert.ok(stats.totals.done > 0 && stats.totals.failed > 0)
})

