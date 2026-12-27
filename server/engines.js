import sharp from 'sharp'
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'
import { zipSync, unzipSync, gzipSync, gunzipSync } from 'fflate'
import { read as readWorkbook, utils as sheetUtils, write as writeWorkbook } from '@e965/xlsx'
import Papa from 'papaparse'
import { marked } from 'marked'
import sanitize from 'sanitize-html'
import ffmpeg from 'ffmpeg-static'
import { spawn } from 'node:child_process'
import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { fileTypeFromFile } from 'file-type'
import { normalize } from '../shared/catalog.js'
const officeBin = process.env.SOFFICE_PATH || 'soffice'
import { bitmap, icon } from '../shared/bitmap.js'

const MAX_OUTPUT = 80 * 1024 ** 2
const number = (value, min, max, fallback) => value === '' || value == null || !Number.isFinite(Number(value)) ? fallback : Math.min(max, Math.max(min, Number(value)))
export function failure(message, status = 422) {
  return Object.assign(new Error(message), { status })
}
export async function validate(file, ext) {
  const detected = await fileTypeFromFile(file.path)
  if (detected && normalize(detected.ext) === ext) return
  if (['txt','md','html','csv','tsv','json','rtf'].includes(ext) && !detected) {
    const contents = await readFile(file.path)
    if (!contents.includes(0) && contents.length <= 5 * 1024 ** 2) return
  }
  if (['m4a','m4v','3gp','mp4','mov'].includes(ext) && ['m4a','m4v','3gp','mp4','mov'].includes(detected?.ext)) return
  if (['mkv','webm'].includes(ext) && ['mkv','webm'].includes(detected?.ext)) return
  if (['pptx','docx','xlsx','odp','odt'].includes(ext) && ['zip','cfb'].includes(detected?.ext)) return
  if (['ppt','doc'].includes(ext) && detected?.ext === 'cfb') return
  if (['wmv','wma'].includes(ext) && ['asf','wmv','wma'].includes(detected?.ext)) return
  if (['ogg','opus'].includes(ext) && ['ogg','oga','opus','ogx'].includes(detected?.ext)) return
  if (['tar','mpeg','aac'].includes(ext) && !detected) return
  throw failure('The contents do not match the selected .' + ext + ' format.')
}

export async function encodeImage(path, output, options) {
  const limitInputPixels = 32_000_000
  const input = path.endsWith('.bmp') ? await readFile(path).then(decodeBitmap) : path
  const image = Buffer.isBuffer(input?.data) ? sharp(input.data, { raw: input.raw }) : sharp(path, { limitInputPixels }).autoOrient()
  const width = number(options.width, 1, 8192)
  const height = number(options.height, 1, 8192)
  if (width && height && width * height > limitInputPixels) throw failure('The output exceeds 32 megapixels.')
  if (width || height) image.resize({ width: width && Math.round(width), height: height && Math.round(height), fit: 'inside', withoutEnlargement: options.upscale === false })
  if (options.metadata === true && output !== 'pdf') image.keepMetadata()
  const quality = Math.round(number(options.quality, 1, 100, 85))
  if (output === 'ico') return Buffer.from(icon(await image.resize({ width: 256, height: 256, fit: 'inside' }).png().toBuffer()))
  if (output === 'bmp') {
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    return Buffer.from(bitmap(data, info.width, info.height))
  }
  if (output === 'pdf') {
    const doc = await PDFDocument.create()
    const png = await doc.embedPng(await image.png().toBuffer())
    const page = doc.addPage([png.width, png.height])
    page.drawImage(png, { x: 0, y: 0, width: png.width, height: png.height })
    return Buffer.from(await doc.save())
  }
  if (output === 'jpg') return image.flatten({ background: '#ffffff' }).jpeg({ quality, progressive: !!options.progressive }).toBuffer()
  if (output === 'png') return image.png({ compressionLevel: Math.round(number(options.compression, 0, 9, 6)) }).toBuffer()
  if (output === 'webp') return image.webp({ quality, lossless: !!options.lossless }).toBuffer()
  if (output === 'avif') return image.avif({ quality, effort: 4 }).toBuffer()
  if (output === 'tiff') return image.tiff({ compression: 'lzw' }).toBuffer()
  return image.gif().toBuffer()
}
function decodeBitmap(buf) {
  const width = buf.readInt32LE(18), signedHeight = buf.readInt32LE(22), height = Math.abs(signedHeight)
  const offset = buf.readUInt32LE(10), bits = buf.readUInt16LE(28)
  const stride = Math.ceil(width * bits / 32) * 4
  if (buf.readUInt32LE(30) !== 0 || ![24,32].includes(bits) || width <= 0 || height <= 0 || width * height > 32_000_000 || offset + stride * height > buf.length) throw failure('This BMP encoding is unsupported.')
  const data = Buffer.alloc(width * height * 3)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = offset + (signedHeight > 0 ? height - y - 1 : y) * stride + x * (bits / 8)
    const to = (y * width + x) * 3
    data[to] = buf[from + 2]; data[to + 1] = buf[from + 1]; data[to + 2] = buf[from]
  }
  return { data, raw: { width, height, channels: 3 } }
}

function pageIndexes(spec, total) {
  if (!spec?.trim()) return Array.from({ length: total }, (_, i) => i)
  const indexes = []
  for (const item of spec.split(',')) {
    if (!/^\s*\d{1,4}(?:\s*-\s*\d{1,4})?\s*$/.test(item)) throw failure('Use page numbers or ranges such as 1, 3–5 with a hyphen.')
    const [first, last = first] = item.split('-').map(Number)
    if (first < 1 || last > total || first > last || indexes.length + last - first > 600) throw failure('A page range is outside this document.')
    for (let i = first; i <= last; i++) indexes.push(i - 1)
  }
  return indexes
}
export async function processPdf(files, operation, options) {
  const docs = []
  let pages = 0
  for (const file of files) {
    const doc = await PDFDocument.load(await readFile(file.path), { updateMetadata: false })
    pages += doc.getPageCount()
    if (pages > 500) throw failure('The PDF limit is 500 pages per job.')
    docs.push(doc)
  }
  const source = docs[0]
  const all = source.getPageIndices()
  const requested = pageIndexes(options.pages, all.length)
  if (operation === 'merge' || ['extract','reorder','remove','split'].includes(operation)) {
    if (operation === 'split') {
      if (requested.length > 100) throw failure('Split up to 100 pages in one job.')
      const items = {}
      for (const index of new Set(requested)) {
        const out = await PDFDocument.create()
        const [page] = await out.copyPages(source, [index])
        out.addPage(page)
        items['page-' + (index + 1) + '.pdf'] = await out.save()
      }
      return zipSync(items)
    }
    const out = await PDFDocument.create()
    if (operation === 'reorder' && (requested.length !== all.length || new Set(requested).size !== all.length)) throw failure('List each page once in the new order.')
    const selected = operation === 'remove' ? all.filter(i => !requested.includes(i)) : requested
    if (!selected.length) throw failure('Keep at least one page.')
    for (const doc of docs) for (const page of await out.copyPages(doc, operation === 'merge' ? doc.getPageIndices() : selected)) out.addPage(page)
    return out.save()
  }
  const font = ['watermark','number'].includes(operation) ? await source.embedFont(StandardFonts.Helvetica) : null
  for (const index of requested) {
    const page = source.getPage(index)
    if (operation === 'rotate') page.setRotation(degrees(page.getRotation().angle + ([90,180,270].includes(+options.angle) ? +options.angle : 90)))
    if (operation === 'number') page.drawText(String(index + 1), { x: page.getWidth() / 2, y: 23, size: 10, font })
    if (operation === 'watermark') {
      const label = String(options.text || 'Watermark').slice(0,100).replace(/[^\x20-\x7e]/g, '?')
      const size = Math.min(42, (page.getWidth() - 16) / font.widthOfTextAtSize(label, 1))
      page.drawText(label, { x: (page.getWidth() - font.widthOfTextAtSize(label, size)) / 2, y: page.getHeight() / 2, size, font, opacity: 0.28, color: rgb(0.12, 0.18, 0.3) })
    }
  }
  return source.save({ useObjectStreams: true })
}

function command(bin, args, signal, onProgress) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { signal, windowsHide: true, timeout: 120000, stdio: ['ignore','pipe','pipe'] })
    let diagnostics = ''
    child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-4000) })
    child.stdout.on('data', chunk => {
      const match = String(chunk).match(/out_time_us=(\d+)/)
      if (match) onProgress?.(Number(match[1]) / 1e6)
    })
    child.on('error', reject)
    child.on('close', code => code === 0 ? resolve() : reject(failure(diagnostics.includes('matches no streams') ? 'This file has no compatible stream.' : 'The conversion engine could not read or encode this file.')))
  })
}
export async function transcode(file, ext, out, opt, dest, signal, progress) {
  const audio = ['wav','flac','mp3','ogg','m4a','opus','aac','aiff'].includes(out)
  const args = ['-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','file','-probesize','10000000','-threads','2']
  if (+opt.start > 0) args.push('-ss', String(number(opt.start, 0, 21600, 0)))
  args.push('-i',file)
  if (+opt.duration > 0) args.push('-t',String(number(opt.duration, 0.1, 21600, 60)))
  if (audio) {
    const codec = { wav:'pcm_s16le', aiff:'pcm_s16be', flac:'flac', mp3:'libmp3lame', ogg:'libvorbis', m4a:'aac', opus:'libopus', aac:'aac' }[out]
    args.push('-map','0:a:0','-vn','-c:a',codec)
    if (!['wav','aiff','flac'].includes(out)) args.push('-b:a',number(opt.bitrate,32,320,160) + 'k')
    if (+opt.sampleRate && out !== 'opus') args.push('-ar',String(number(opt.sampleRate,8000,48000,44100)))
    if (+opt.channels) args.push('-ac', String(number(opt.channels,1,2,2)))
    if (opt.volume !== '' && opt.volume != null) args.push('-af','volume='+(number(opt.volume,0,300,100)/100))
  } else {
    args.push('-map','0:v:0')
    if (out !== 'gif') args.push('-map','0:a:0?')
    const height = +opt.height ? Math.round(number(opt.height,144,2160,1080) / 2) * 2 : 2160
    args.push('-vf', "scale=-2:min(ih\\,"+height+"),scale=trunc(iw/2)*2:trunc(ih/2)*2")
    if (+opt.fps || out === 'gif') args.push('-r',String(number(opt.fps,1,60,12)))
    if (out === 'webm') args.push('-c:v','libvpx-vp9','-deadline','good','-cpu-used','4','-b:v','0','-crf','34','-c:a','libopus')
    else if (out !== 'gif') args.push('-c:v','libx264','-preset','veryfast','-crf',String(number(opt.crf,15,38,23)),'-pix_fmt','yuv420p','-c:a','aac')
    if (out === 'mp4' || out === 'mov') args.push('-movflags','+faststart')
  }
  args.push('-threads','2','-filter_threads','2','-map_metadata','-1','-fs',String(MAX_OUTPUT),'-progress','pipe:1','-y',dest)
  await command(process.env.FFMPEG_PATH || ffmpeg || 'ffmpeg', args, signal, progress)
  if ((await stat(dest)).size >= MAX_OUTPUT - 1024 * 1024) throw failure('The output exceeds 80 MB. Try a shorter clip or smaller resolution.')
  return readFile(dest)
}

function simpleHtml(source, ext) {
  if (ext === 'md') return sanitize(marked.parse(source))
  if (ext === 'html') return sanitize(source)
  return '<pre>' + source.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') + '</pre>'
}
export async function documentFile(path, ext, out, dir, signal) {
  if (!['md','txt','html'].includes(ext)) {
    const profile = pathToFileURL(join(dir, 'profile')).href
    const args = ['-env:UserInstallation='+profile,'--headless','--invisible','--norestore','--convert-to',out,'--outdir',dir,path]
    await command(officeBin, args, signal)
    const output = (await readdir(dir)).find(name => name.endsWith('.'+out))
    if (!output) throw failure('LibreOffice did not produce an output.')
    const destination = join(dir, output)
    if ((await stat(destination)).size > MAX_OUTPUT) throw failure('The output exceeds 80 MB.')
    if (out === 'html') return Buffer.from(simpleHtml(await readFile(destination, 'utf8'), 'html'))
    return readFile(destination)
  }
  const html = simpleHtml(await readFile(path, 'utf8'), ext)
  if (out === 'html') return Buffer.from('<!doctype html><html lang="en"><meta charset="utf-8"><title>Converted document</title><body>'+html+'</body></html>')
  const text = sanitize(html.replace(/<\/(p|h[1-6]|li|pre|div|tr)>/gi, '</$1>\n').replace(/<br\s*\/?>/gi, '\n'), { allowedTags: [], allowedAttributes: {} })
    .replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&amp;','&')
  if (out === 'txt') return Buffer.from(text.trim()+'\n')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  let page = doc.addPage([595,842]), y = 792
  for (const paragraph of text.slice(0,200000).split('\n')) for (const line of paragraph.match(/.{1,92}(?:\s|$)|.{1,92}/g) || ['']) {
    if (y < 42) { page = doc.addPage([595,842]); y = 792 }
    page.drawText(line.replace(/[^\x20-\x7e]/g,'?'), { x: 42, y, size:10, font, maxWidth:511 })
    y -= 14
  }
  return doc.save()
}
export async function spreadsheet(path, ext, out) {
  let rows
  if (ext === 'xlsx') {
    const input = await readFile(path)
    validateZip(input, 80 * 1024 ** 2)
    const book = readWorkbook(input, { type:'buffer', sheetRows:100001, dense:true })
    if (out === 'xlsx') return input
    const sheet = book.Sheets[book.SheetNames[0]]
    if (sheet?.['!ref']) {
      const range = sheetUtils.decode_range(sheet['!ref'])
      if (range.e.r >= 100000 || range.e.c >= 256) throw failure('Use up to 100,000 rows and 256 columns.')
    }
    rows = sheet ? sheetUtils.sheet_to_json(sheet,{ header:1, defval:'', blankrows:false }) : []
  } else if (ext === 'json') {
    const parsed = JSON.parse(await readFile(path,'utf8'))
    if (!Array.isArray(parsed)) throw failure('Use a JSON array of records or rows.')
    if (parsed.every(row => row && !Array.isArray(row) && typeof row === 'object')) {
      const headers = [...new Set(parsed.flatMap(row => Object.keys(row)))].slice(0,256)
      rows = [headers, ...parsed.map(row => headers.map(key => row[key]))]
    } else if (parsed.every(Array.isArray)) rows = parsed
    else throw failure('Use a consistent set of JSON records or rows.')
  } else {
    const parsed = Papa.parse(await readFile(path,'utf8'), { delimiter: ext === 'tsv' ? '\t' : ',', skipEmptyLines: 'greedy' })
    if (parsed.errors.length) throw failure('The spreadsheet contains malformed quoted values.')
    rows = parsed.data
  }
  if (rows.length > 100000 || rows.some(row => row.length > 256)) throw failure('Use up to 100,000 rows and 256 columns.')
  rows = rows.map(row => Array.from(row, value => value == null ? '' : typeof value === 'object' && !(value instanceof Date) ? JSON.stringify(value) : value))
  if (out === 'json') return Buffer.from(JSON.stringify(rows, null, 2))
  if (out === 'csv' || out === 'tsv') return Buffer.from(Papa.unparse(rows, { delimiter: out === 'tsv' ? '\t' : ',', escapeFormulae: true }))
  const book = sheetUtils.book_new()
  sheetUtils.book_append_sheet(book, sheetUtils.aoa_to_sheet(rows), 'Data')
  return writeWorkbook(book, { type:'buffer', bookType:'xlsx', compression:true })
}
function safeEntry(name) {
  return name && !name.startsWith('/') && !name.startsWith('\\') && !name.includes('\\') && !name.includes(':') && !name.split('/').some(part => part === '..' || part === '.' || ['__proto__','constructor','prototype'].includes(part))
}
function validateZip(input, limit) {
  const eocd = input.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]))
  if (eocd < 0 || eocd + 22 > input.length || input.readUInt16LE(eocd+4) || input.readUInt16LE(eocd+6)) throw failure('This ZIP layout is unsupported.')
  const count = input.readUInt16LE(eocd+10)
  let offset = input.readUInt32LE(eocd+16), total = 0
  if (count > 1000) throw failure('Archive exceeds 1,000 entries.')
  for (let i=0; i<count; i++) {
    if (offset + 46 > eocd || input.readUInt32LE(offset) !== 0x02014b50) throw failure('Invalid ZIP directory.')
    const length = input.readUInt16LE(offset+28)
    const name = input.subarray(offset+46,offset+46+length).toString('utf8')
    if (!safeEntry(name) || (input.readUInt16LE(offset+8) & 1)) throw failure('The ZIP contains an unsafe or encrypted entry.')
    total += input.readUInt32LE(offset+24)
    if (total > limit) throw failure('The expanded archive exceeds the allowed size.')
    offset += 46 + length + input.readUInt16LE(offset+30) + input.readUInt16LE(offset+32)
  }
}
function readTar(input) {
  let offset = 0, count = 0
  const files = Object.create(null)
  while (offset + 512 <= input.length && input[offset]) {
    const name = input.subarray(offset,offset+100).toString().split('\0')[0]
    const rawSize = input.subarray(offset+124,offset+136).toString().replaceAll('\0','').trim()
    const length = parseInt(rawSize,8)
    const type = input[offset+156]
    const header = Buffer.from(input.subarray(offset,offset+512))
    const signed = parseInt(header.subarray(148,156).toString().replaceAll('\0','').trim(),8)
    header.fill(32,148,156)
    const checksum = header.reduce((sum,value)=>sum+value,0)
    if (signed!==checksum || !safeEntry(name) || !/^[0-7]+$/.test(rawSize) || length > input.length - offset - 512 || ++count > 1000) throw failure('Invalid TAR entry.')
    if (type === 0 || type === 48) files[name] = input.subarray(offset+512,offset+512+length)
    else if (type !== 53) throw failure('Only ordinary TAR files and folders are supported.')
    offset += 512 + Math.ceil(length/512)*512
  }
  return files
}
function writeTar(files) {
  const blocks = []
  for (const [name,data] of Object.entries(files)) {
    if (Buffer.byteLength(name) > 99) throw failure('An entry path is too long for this TAR encoder.')
    const header = Buffer.alloc(512)
    header.write(name); header.write('0000644\0',100); header.write('0000000\0',108); header.write('0000000\0',116)
    header.write(data.length.toString(8).padStart(11,'0')+'\0',124); header.write('00000000000\0',136)
    header.fill(32,148,156); header[156]=48; header.write('ustar\0',257); header.write('00',263)
    header.write(header.reduce((a,b)=>a+b,0).toString(8).padStart(6,'0')+'\0 ',148)
    blocks.push(header, Buffer.from(data), Buffer.alloc((512-data.length%512)%512))
  }
  blocks.push(Buffer.alloc(1024))
  return Buffer.concat(blocks)
}
export async function archiveFile(path, name, ext, out) {
  const input = await readFile(path)
  let files
  if (ext === 'zip') { validateZip(input,MAX_OUTPUT); files=unzipSync(input) }
  if (ext === 'tar') files=readTar(input)
  if (ext === 'gz') {
    const { gunzipSync: boundedGunzip } = await import('node:zlib')
    const data = boundedGunzip(input, { maxOutputLength: MAX_OUTPUT })
    if (out === 'gz') return gzipSync(data)
    const basename = name.replace(/\.gz$/i,'') || 'file'
    if (!safeEntry(basename)) throw failure('Invalid archive filename.')
    files = { [basename]: data }
  }
  if (out === 'tar') return writeTar(files)
  return zipSync(files)
}

