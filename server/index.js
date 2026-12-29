import 'dotenv/config'
import express from 'express'
import helmet from 'helmet'
import multer from 'multer'
import { rateLimit } from 'express-rate-limit'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdtemp, readFile, rm, rename, statfs } from 'node:fs/promises'
import { tmpdir, totalmem, freemem, loadavg, availableParallelism } from 'node:os'
import { resolve, join, basename } from 'node:path'
import { Worker } from 'node:worker_threads'
import { capabilities } from './catalog.js'
import { categories, extension, normalize, pdfOperations } from '../shared/catalog.js'
import { externalPages } from '../shared/site-links.js'
import { decorate, metadata, publicOrigin, sitemapRoutes } from './metadata.js'
import { SitemapError } from './public-web.js'
import { crawlSitemap, sitemapXml } from './sitemap.js'
import { llmsText } from './llms.js'

const app = express(), port = Number(process.env.PORT || 8787)
const uploadBytes = 40 * 1024 ** 2
const lifetime = 15 * 60 * 1000
const activeLimit = 2
const counters = new Map()
const apiKeys = (process.env.FILEFORM_API_KEYS || '').split(',').filter(Boolean)
const jobs = new Map()
const pending = []
let active = 0
const totals = { submitted: 0, done: 0, failed: 0, cancelled: 0, outputBytes: 0, durationMs: 0 }
const history = []
const clean = dir => rm(dir, { recursive: true, force: true }).catch(() => { })
const safeEqual = (actual, expected) => !!expected && actual.length === expected.length && Buffer.byteLength(actual) === Buffer.byteLength(expected) && timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
const safeName = name => basename(String(name).replaceAll('\\', '/')).replace(/[^a-z0-9._-]/gi, '_').replace(/^[.]+/, '').slice(0, 120)
const auth = req => String(req.headers.authorization || '').replace(/^Bearer\s+/i, '')
const mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', pdf: 'application/pdf', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', aac: 'audio/aac', m4a: 'audio/mp4', aiff: 'audio/aiff', ico: 'image/x-icon', bmp: 'image/bmp', tiff: 'image/tiff', txt: 'text/plain', csv: 'text/csv', tsv: 'text/tab-separated-values', zip: 'application/zip' }

app.disable('x-powered-by')
app.use(helmet({
  contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], imgSrc: ["'self'", 'blob:', 'data:'], mediaSrc: ["'self'", 'blob:'], styleSrc: ["'self'", "'unsafe-inline'"], scriptSrc: ["'self'", "'wasm-unsafe-eval'", 'https://server.subhanh.com/analytics/script.js'], connectSrc: ["'self'", 'https://server.subhanh.com'], workerSrc: ["'self'"], upgradeInsecureRequests: null } },
  strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false
}))
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next() })
app.get('/api/capabilities', (_req, res) => res.json({ matrix: capabilities, maxUploadBytes: uploadBytes, retentionMinutes: lifetime / 60000 }))
app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
app.use('/api', rateLimit({ windowMs: 60000, limit: 360, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Try again in a minute.' } }))
const sitemapLimit = rateLimit({ windowMs: 60_000, limit: 4, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Try another website scan in a minute.' } })
let activeSitemaps = 0
app.post(['/api/sitemap', '/api/llms-txt'], sitemapLimit, express.json({ limit: '4kb' }), async (req, res) => {
  if (activeSitemaps >= 3) return res.status(503).json({ error: 'The website scanner is busy. Try again shortly.' })
  const controller = new AbortController()
  const cancel = () => controller.abort()
  res.once('close', cancel)
  activeSitemaps++
  try {
    const { documents, xml, ...stats } = await crawlSitemap(req.body?.url, controller.signal)
    if (controller.signal.aborted) return
    if (req.path === '/api/llms-txt') {
      const first = documents[0]
      return res.json({ ...stats, text: llmsText({
        title: first.siteName.trim() || first.title.trim() || new URL(stats.origin).hostname,
        description: first.description,
        sections: [['Pages', documents]]
      }) })
    }
    res.json({ ...stats, xml })
  } catch (error) {
    if (!controller.signal.aborted) res.status(error instanceof SitemapError ? error.status : 502).json({
      error: error instanceof SitemapError ? error.message : 'Could not read that website.'
    })
  } finally {
    activeSitemaps--
    res.off('close', cancel)
  }
})
app.use('/api/v1', (req, res, next) => {
  const index = apiKeys.findIndex(key => safeEqual(auth(req), key))
  if (index < 0) return res.status(401).json({ error: 'A configured API key is required.' })
  const usage = counters.get(index) || { requests: 0, jobs: 0 }
  counters.set(index, usage)
  usage.requests++
  req.usage = usage
  next()
})
app.get('/api/v1/usage', (req, res) => res.json({ ...req.usage, window: 'since service restart' }))

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, _file, done) => done(null, req.dir),
    filename: (_req, _file, done) => done(null, randomUUID())
  }),
  limits: { fileSize: uploadBytes, files: 10, fieldSize: 12000, fields: 6, parts: 16 }
}).array('files', 10)
let receiving = 0
const submitLimit = rateLimit({ windowMs: 60000, limit: 35, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Upload limit reached. Try again in a minute.' } })

app.post(['/api/jobs', '/api/v1/jobs'], submitLimit, async (req, res) => {
  if (pending.length >= 12 || jobs.size >= 100 || receiving >= 4) return res.status(503).json({ error: 'The conversion queue is busy. Try again shortly.' })
  if (Number(req.headers['content-length']) > uploadBytes + 1024 ** 2) return res.status(413).json({ error: 'Keep the combined upload under 40 MB.' })
  receiving++
  try {
    req.dir = await mkdtemp(join(tmpdir(), 'fileform-'))
    await new Promise((yes, no) => {
      const aborted = () => no(Object.assign(new Error('Upload cancelled.'), { status: 400 }))
      req.once('aborted', aborted)
      upload(req, res, error => {
        req.off('aborted', aborted)
        if (error) no(error)
        else yes()
      })
    })
    const files = req.files || []
    if (!files.length) throw Object.assign(new Error('Choose at least one file.'), { status: 400 })
    if (files.reduce((total, file) => total + file.size, 0) > uploadBytes) throw Object.assign(new Error('Keep the combined upload under 40 MB.'), { status: 413 })
    const category = req.body.category
    const out = normalize(req.body.output || '')
    const operation = req.body.operation || (category === 'pdf' && out !== 'pdf' ? 'render' : 'compress')
    if (!Object.hasOwn(categories, category)) throw Object.assign(new Error('Select a supported category.'), { status: 400 })
    if (category === 'pdf' && ((operation === 'render' ? !['png', 'jpg', 'txt'].includes(out) : pdfOperations.every(([id]) => id !== operation) || out !== (operation === 'split' ? 'zip' : 'pdf')) || (operation !== 'merge' && files.length !== 1))) throw Object.assign(new Error('Choose a valid PDF operation.'), { status: 400 })
    if (category !== 'pdf' && files.length !== 1) throw Object.assign(new Error('Send one file per conversion job.'), { status: 400 })
    const prepared = []
    for (const file of files) {
      const ext = extension(file.originalname)
      const allowed = capabilities[category][ext]
      if (!Array.isArray(allowed) || !(allowed.includes(out) || (category === 'pdf' && operation === 'split' && out === 'zip'))) throw Object.assign(new Error('This input and output combination is unavailable.'), { status: 422 })
      const path = file.path + '.' + ext
      await rename(file.path, path)
      prepared.push({ ...file, path, ext })
    }
    let options
    try { options = JSON.parse(req.body.options || '{}') } catch { throw Object.assign(new Error('Options must be a JSON object.'), { status: 400 }) }
    if (!options || Array.isArray(options) || typeof options !== 'object' || Object.values(options).some(value => !['boolean', 'number', 'string'].includes(typeof value))) throw Object.assign(new Error('Options must contain scalar values.'), { status: 400 })
    if (category === 'pdf' && typeof options.pages !== 'undefined' && typeof options.pages !== 'string') throw Object.assign(new Error('Pages must be a range string.'), { status: 400 })
    const id = randomUUID(), token = randomUUID(), filename = (safeName(req.body.name || files[0].originalname.replace(/\.[^.]+$/, '')) || 'converted') + '.' + out
    const job = { id, token, dir: req.dir, filename, status: 'queued', created: Date.now(), category, operation, out, options, files: prepared, inputBytes: files.reduce((sum, file) => sum + file.size, 0) }
    jobs.set(id, job)
    pending.push(job)
    totals.submitted++
    if (req.usage) req.usage.jobs++
    res.status(202).json({ id, token, status: job.status, expiresIn: lifetime / 1000 })
    run()
  } catch (error) {
    if (req.dir) await clean(req.dir)
    const status = error.status || (error instanceof multer.MulterError ? error.code === 'LIMIT_FILE_SIZE' ? 413 : 400 : 500)
    if (!res.headersSent) res.status(status).json({ error: status === 500 ? 'Could not accept the upload.' : error.message })
  } finally { receiving-- }
})

function run() {
  while (active < activeLimit && pending.length) {
    const job = pending.shift()
    if (job.status !== 'queued') continue
    active++
    job.status = 'processing'
    job.started = Date.now()
    const worker = new Worker(new URL('./worker.js', import.meta.url), {
      workerData: { dir: job.dir, job },
      resourceLimits: { maxOldGenerationSizeMb: 300, maxYoungGenerationSizeMb: 48 }
    })
    let final
    const timeout = setTimeout(() => {
      final = { error: 'Conversion exceeded two minutes.' }
      worker.postMessage('cancel')
      setTimeout(() => worker.terminate(), 5000).unref()
    }, 120000)
    job.stop = () => {
      worker.postMessage('cancel')
      setTimeout(() => worker.terminate(), 1000).unref()
    }
    worker.on('message', result => { if ('seconds' in result) job.seconds = result.seconds; else final ||= result })
    worker.on('error', () => { final ||= { error: 'The conversion worker stopped unexpectedly.' } })
    worker.on('exit', () => {
      clearTimeout(timeout)
      active--
      if (job.status !== 'cancelled') {
        job.status = final?.result ? 'done' : 'failed'
        if (job.status === 'done') {
          job.result = final.result
          job.bytes = final.bytes
          totals.outputBytes += job.bytes
        } else job.error = final?.error || 'The conversion ended before producing a file.'
        totals[job.status]++
        totals.durationMs += Date.now() - job.started
        record(job)
      }
      job.stop = undefined
      if (job.status !== 'done') clean(job.dir)
      run()
    })
  }
}
function record(job) {
  history.unshift({ id: job.id.slice(0, 8), category: job.category, format: job.out, status: job.status, time: Date.now(), durationMs: job.started ? Date.now() - job.started : 0, inputBytes: job.inputBytes, bytes: job.bytes ?? 0 })
  if (history.length > 250) history.pop()
}
function jobFor(req, res, next) {
  const job = jobs.get(req.params.id)
  if (!job || !safeEqual(String(req.headers['x-job-token'] || ''), job.token)) return res.status(404).json({ error: 'This job is unavailable or has expired.' })
  req.job = job
  next()
}
const jobPaths = ['/api/jobs/:id', '/api/v1/jobs/:id']
app.get(jobPaths, jobFor, (req, res) => {
  const { status, filename, bytes, error, seconds } = req.job
  res.json({ status, filename, bytes, error, seconds })
})
app.get(jobPaths.map(path => path + '/download'), jobFor, (req, res) => {
  const job = req.job
  if (job.status !== 'done') return res.status(409).json({ error: 'The results are still unavailable.' })
  res.type(mime[job.out] || 'application/octet-stream')
  res.download(job.result, job.filename, error => {
    if (error && !res.headersSent) res.status(410).json({ error: 'The result has expired.' })
  })
})
app.delete(jobPaths, jobFor, (req, res) => {
  const job = req.job
  if (['queued', 'processing'].includes(job.status)) {
    job.status = 'cancelled'
    totals.cancelled++
    record(job)
  }
  const waiting = pending.indexOf(job)
  if (waiting >= 0) pending.splice(waiting, 1)
  if (job.stop) job.stop()
  else clean(job.dir)
  jobs.delete(job.id)
  res.status(204).end()
})
setInterval(() => {
  for (const job of jobs.values()) {
    if (job.created + lifetime <= Date.now() && !['queued', 'processing'].includes(job.status)) {
      jobs.delete(job.id); clean(job.dir)
    }
  }
}, 30000).unref()

app.get('/api/admin', async (req, res) => {
  if (!process.env.FILEFORM_ADMIN_TOKEN) return res.status(503).json({ error: 'Administrator access is disabled until a token is configured.' })
  if (!safeEqual(auth(req), process.env.FILEFORM_ADMIN_TOKEN)) return res.status(401).json({ error: 'Enter a valid administrator token.' })
  const disk = await statfs(tmpdir()).catch(() => null)
  const formats = Object.fromEntries(Object.keys(categories).map(key => [key, history.filter(job => job.category === key && job.status === 'done').length]))
  res.json({
    totals, history, active, queued: pending.length, workers: activeLimit, formats,
    api: { keys: apiKeys.length, requests: [...counters.values()].reduce((sum, item) => sum + item.requests, 0) },
    memory: { total: totalmem(), used: totalmem() - freemem() },
    cpu: { cores: availableParallelism(), load: process.platform === 'win32' ? null : loadavg()[0] },
    storage: disk ? { free: disk.bavail * disk.bsize, total: disk.blocks * disk.bsize } : null,
    uptime: process.uptime(),
    recent: [...jobs.values()].filter(job => ['queued', 'processing'].includes(job.status)).map(job => ({ id: job.id.slice(0, 8), category: job.category, format: job.out, status: job.status, time: job.created }))
  })
})
app.get('/robots.txt', (_req, res) => res.type('text').send('User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n' + (publicOrigin ? 'Sitemap: ' + publicOrigin + '/sitemap.xml\n' : '')))
app.get('/sitemap.xml', (_req, res) => {
  if (!publicOrigin) return res.status(404).end()
  res.type('xml').send(sitemapXml(sitemapRoutes(capabilities).map(path => publicOrigin + path)))
})
app.get('/llms.txt', (_req, res) => {
  const sections = [
    ['Tools', ['/', '/tools', '/batch', '/studio', '/editor', '/tools/pdf', '/utilities', '/sitemap-generator', '/llms-txt-generator']],
    ['Reference', ['/formats', '/api-docs', '/faq']]
  ].map(([name, paths]) => [name, paths.map(path => {
    const [title, description] = metadata(path, capabilities).data
    return { url: publicOrigin + path, title, description }
  })])
  res.type('text/plain').send(llmsText({
    title: 'LootOps Conv',
    description: 'A self-hosted workspace for batch file conversion, PDF tools, and browser-based image editing.',
    sections
  }))
})
app.get('/llm.txt', (_req, res) => res.redirect(301, '/llms.txt'))
app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint unavailable.' }))
for (const [path, url] of Object.entries(externalPages)) app.get(path, (_req, res) => res.redirect(302, url))
app.use('/assets', express.static(resolve('dist/assets'), { immutable: true, maxAge: '1y' }))
app.use(express.static(resolve('dist'), { index: false, maxAge: '1h' }))
app.get(/.*/, async (req, res) => {
  const template = await readFile(resolve('dist/index.html'), 'utf8').catch(() => null)
  if (!template) return res.status(503).type('text').send('Build the website with npm run build.')
  const record = metadata(req.path, capabilities)
  res.status(record.missing ? 404 : 200).type('html').send(decorate(template, req.path, record))
})
const server = app.listen(port, process.env.HOST || '127.0.0.1', () => console.log('LootOps Conv server on port ' + port))
server.requestTimeout = 120000
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => {
  for (const job of jobs.values()) job.stop?.()
  await Promise.allSettled([...jobs.values()].map(job => clean(job.dir)))
  process.exit(0)
})

