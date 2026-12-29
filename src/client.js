import { zipSync } from 'fflate'
import { categories, categoryFor, extension, formatsFor } from '../shared/catalog.js'
import { smallImagePreview } from './image-preview-source.js'
const delay = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(signal.reason)
  const cancel = () => { clearTimeout(timer); reject(signal.reason) }
  const timer = setTimeout(() => { signal?.removeEventListener('abort', cancel); resolve() }, ms)
  signal?.addEventListener('abort', cancel, { once: true })
})
function retryDelay(header) {
  const seconds = Number(header)
  if (header && Number.isFinite(seconds)) return Math.max(1000, seconds * 1000)
  const date = Date.parse(header || '')
  return Number.isFinite(date) ? Math.max(1000, date - Date.now()) : 60000
}
async function fetchJob(url, options) {
  for (; ;) {
    const response = await fetch(url, options)
    if (response.status !== 429) return response
    response.body?.cancel().catch(() => { })
    await delay(retryDelay(response.headers.get('Retry-After')), options.signal)
  }
}
export const fallbackMatrix = Object.fromEntries(Object.entries(categories).map(([k, v]) => [k, Object.fromEntries(v.inputs.filter(x => k !== 'presentation' && (k !== 'document' || ['txt', 'md', 'html'].includes(x))).map(x => [x, v.outputs]))]))
export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = url; a.download = name
  document.body.append(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
}
export async function saveZip(files, name = 'lootops-convert-outputs.zip') {
  if (files.reduce((bytes, item) => bytes + item.blob.size, 0) > 100 * 1024 ** 2) throw new Error('The ZIP exceeds 100 MB.')
  const entries = Object.create(null)
  for (const item of files) {
    const raw = item.filename.replace(/[\\/:]/g, '_')
    const safe = ['__proto__', 'constructor', 'prototype'].includes(raw) ? '_' + raw : raw
    let entry = safe
    for (let i = 2; Object.hasOwn(entries, entry); i++) entry = i + '-' + safe
    entries[entry] = new Uint8Array(await item.blob.arrayBuffer())
  }
  saveFile(new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }), name)
}
function upload(form, signal, progress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    if (signal.aborted) return reject(new DOMException('Aborted', 'AbortError'))
    xhr.open('POST', '/api/jobs')
    xhr.responseType = 'json'
    xhr.upload.onprogress = event => { if (event.lengthComputable) progress({ status: 'uploading', percent: Math.round(100 * event.loaded / event.total) }) }
    xhr.onload = () => xhr.status === 202 ? resolve(xhr.response) : reject(Object.assign(
      new Error(xhr.response?.error || 'Upload failed. Try again.'),
      { status: xhr.status, retryAfter: xhr.getResponseHeader('Retry-After') }
    ))
    xhr.onerror = () => reject(new Error('Could not connect to the converter.'))
    xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
    xhr.onloadend = () => signal.removeEventListener('abort', abort)
    signal.addEventListener('abort', abort, { once: true })
    xhr.send(form)
  })
}
export async function runJob({ files, category, output, options, operation, name, signal, onUpdate }) {
  const body = new FormData()
  for (const file of files) body.append('files', file, file.name)
  body.append('category', category); body.append('output', output); body.append('options', JSON.stringify(options || {}))
  if (operation) body.append('operation', operation)
  if (name) body.append('name', name)
  let job
  while (!job) {
    onUpdate({ status: 'uploading', percent: 0 })
    try {
      job = await upload(body, signal, onUpdate)
    } catch (error) {
      if (error.status !== 429) throw error
      onUpdate({ status: 'queued' })
      await delay(retryDelay(error.retryAfter), signal)
    }
  }
  const url = '/api/jobs/' + job.id
  const headers = { 'X-Job-Token': job.token }
  try {
    for (; ;) {
      const response = await fetchJob(url, { headers, signal })
      const data = await response.json()
      if (!response.ok || data.status === 'failed') throw new Error(data.error || 'The conversion failed.')
      onUpdate({ status: data.status === 'done' ? 'processing' : data.status, seconds: data.seconds })
      if (data.status === 'done') {
        const result = await fetchJob(url + '/download', { headers, signal })
        if (!result.ok) throw new Error('The download could not be retrieved.')
        return { filename: data.filename, blob: await result.blob() }
      }
      await delay(650, signal)
    }
  } finally {
    fetch(url, { method: 'DELETE', headers }).catch(() => { })
  }
}
export function historyItems() {
  try { return JSON.parse(localStorage.getItem('fileform-history') || '[]') } catch { return [] }
}
export const historyChanged = 'fileform-history-changed'
function saveHistory(items) {
  localStorage.setItem('fileform-history', JSON.stringify(items))
  window.dispatchEvent(new Event(historyChanged))
}
export async function remember({ file, filename, blob }) {
  const record = { id: crypto.randomUUID(), source: file.name, filename, input: file.size, bytes: blob.size, time: Date.now() }
  try { saveHistory([record, ...historyItems()].slice(0, 100)) } catch { return }
  const format = extension(filename)
  if (!blob.type.startsWith('image/') && categoryFor(format) !== 'image') return
  try {
    const thumbnail = await smallImagePreview(blob, format)
    if (!thumbnail) return
    const records = historyItems()
    if (!records.some(item => item.id === record.id)) return
    saveHistory(records.map(item => item.id === record.id ? { ...item, thumbnail } : item))
  } catch { }
}
export function matches(file, matrix, category) {
  const ext = extension(file.name)
  if (category === 'any') return formatsFor(ext, matrix).length > 0
  return Array.isArray(matrix?.[category]?.[ext])
}

