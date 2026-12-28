import { unzlibSync, zlibSync } from 'fflate'
import { canvasBlob, encodeLocal } from './image-engine.js'

let avifEncoder
let jpegEncoder
let webpEncoder

async function loadAvifEncoder() {
  const [{ default: encode, init }, { default: wasm }, { default: threadedWasm }] = await Promise.all([
    import('@jsquash/avif/encode.js'),
    import('@jsquash/avif/codec/enc/avif_enc.wasm?url'),
    import('@jsquash/avif/codec/enc/avif_enc_mt.wasm?url')
  ])
  await init({ locateFile: name => name === 'avif_enc_mt.wasm' ? threadedWasm : wasm })
  return encode
}

async function loadJpegEncoder() {
  const [{ default: encode, init }, { default: wasm }] = await Promise.all([
    import('@jsquash/jpeg/encode.js'),
    import('@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm?url')
  ])
  await init({ locateFile: () => wasm })
  return encode
}

async function loadWebpEncoder() {
  const [{ default: encode, init }, { default: wasm }, { default: simdWasm }] = await Promise.all([
    import('@jsquash/webp/encode.js'),
    import('@jsquash/webp/codec/enc/webp_enc.wasm?url'),
    import('@jsquash/webp/codec/enc/webp_enc_simd.wasm?url')
  ])
  await init({ locateFile: name => name === 'webp_enc_simd.wasm' ? simdWasm : wasm })
  return encode
}

function opaquePixels(image) {
  const { data } = image
  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] / 255
    if (alpha === 1) continue
    for (let channel = 0; channel < 3; channel++) {
      data[index + channel] = data[index + channel] * alpha + 255 * (1 - alpha)
    }
    data[index + 3] = 255
  }
  return image
}

async function encodeGif({ data, width, height }) {
  const { GIFEncoder, quantize, applyPalette } = await import('gifenc')
  const format = 'rgba4444'
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] > 127) data[index + 3] = 255
    else data.fill(0, index, index + 4)
  }
  const palette = quantize(data, 256, { format, oneBitAlpha: true })
  const transparentIndex = palette.findIndex(color => color[3] === 0)
  const encoder = GIFEncoder()
  encoder.writeFrame(applyPalette(data, palette, format), width, height, {
    palette,
    transparent: transparentIndex >= 0,
    transparentIndex: Math.max(0, transparentIndex),
    repeat: -1
  })
  encoder.finish()
  return new Blob([encoder.bytesView()], { type: 'image/gif' })
}

async function encodeTiff({ data, width, height }) {
  const { default: TIFF } = await import('utif')
  const compressed = zlibSync(data, { level: 6 })
  const imageOffset = 512
  const header = TIFF.encode([{
    t256: [width],
    t257: [height],
    t258: [8, 8, 8, 8],
    t259: [8], // Adobe Deflate compression.
    t262: [2], // RGB.
    t273: [imageOffset],
    t277: [4],
    t278: [height],
    t279: [compressed.byteLength],
    t284: [1],
    t338: [2] // Straight alpha, matching canvas ImageData.
  }])
  return new Blob([header, new Uint8Array(imageOffset - header.byteLength), compressed], { type: 'image/tiff' })
}

const IDAT = 0x49444154
const pngChecksum = new Uint32Array(256).map((_, index) => {
  for (let bit = 0; bit < 8; bit++) index = index & 1 ? 0xedb88320 ^ (index >>> 1) : index >>> 1
  return index
})

async function encodePng(canvas, level) {
  const original = await canvasBlob(canvas, 'image/png')
  const bytes = new Uint8Array(await original.arrayBuffer())
  const chunks = new DataView(bytes.buffer)
  const parts = []
  let start
  let end
  let dataLength = 0
  // Reuse the browser's row filters and color metadata, changing only the IDAT compression.
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = chunks.getUint32(offset)
    const next = offset + length + 12
    if (chunks.getUint32(offset + 4) === IDAT) {
      start ??= offset
      end = next
      parts.push(bytes.subarray(offset + 8, next - 4))
      dataLength += length
    }
    offset = next
  }
  if (!dataLength) throw Error('The browser produced a PNG without image data.')
  const imageData = new Uint8Array(dataLength)
  let position = 0
  for (const part of parts) {
    imageData.set(part, position)
    position += part.length
  }
  const compressed = zlibSync(unzlibSync(imageData), { level })
  const idatChunk = new Uint8Array(compressed.length + 12)
  const view = new DataView(idatChunk.buffer)
  view.setUint32(0, compressed.length)
  view.setUint32(4, IDAT)
  idatChunk.set(compressed, 8)
  let crc = 0xffffffff
  for (const byte of idatChunk.subarray(4, -4)) crc = pngChecksum[(crc ^ byte) & 255] ^ (crc >>> 8)
  view.setUint32(idatChunk.length - 4, crc ^ 0xffffffff)
  return new Blob([bytes.subarray(0, start), idatChunk, bytes.subarray(end)], { type: 'image/png' })
}

export async function encodeStudio(canvas, settings) {
  const { format, quality, compression, progressive, lossless } = settings
  if (format === 'png' && Number(compression ?? 6) !== 6) {
    return encodePng(canvas, Math.min(9, Math.max(0, Math.round(Number(compression) || 0))))
  }
  const pixels = () => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height)
  if (format === 'avif') {
    const encode = await (avifEncoder ??= loadAvifEncoder())
    return new Blob([await encode(pixels(), { quality, speed: 6 })], { type: 'image/avif' })
  }
  if (format === 'jpg' && progressive) {
    const encode = await (jpegEncoder ??= loadJpegEncoder())
    return new Blob([await encode(opaquePixels(pixels()), { quality, progressive: true })], { type: 'image/jpeg' })
  }
  if (format === 'webp' && lossless) {
    const encode = await (webpEncoder ??= loadWebpEncoder())
    return new Blob([await encode(pixels(), { quality, lossless: 1, exact: 1 })], { type: 'image/webp' })
  }
  if (format === 'gif') return encodeGif(pixels())
  if (format === 'tiff') return encodeTiff(pixels())
  return encodeLocal(canvas, settings)
}
