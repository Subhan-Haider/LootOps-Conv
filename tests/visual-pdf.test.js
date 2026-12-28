import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { PDFDocument, degrees } from 'pdf-lib'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { exportVisualPdf } from '../src/visual-pdf.js'

const require = createRequire(import.meta.url)
const pdfAssets = dirname(require.resolve('pdfjs-dist/package.json'))
const images = new Map()

async function fixture() {
  const doc = await PDFDocument.create()
  doc.setTitle('Editable source')
  const first = doc.addPage([260, 190])
  first.setCropBox(15, 20, 220, 140)
  first.setRotation(degrees(90))
  first.drawText('Original page alpha', { x: 24, y: 35, size: 10 })
  const second = doc.addPage([240, 200])
  second.drawText('Original page beta', { x: 12, y: 12, size: 10 })
  const third = doc.addPage([255, 205])
  third.drawText('Original page gamma', { x: 12, y: 12, size: 10 })
  return new Blob([await doc.save()], { type: 'application/pdf' })
}

async function inspect(blob) {
  const task = getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    standardFontDataUrl: join(pdfAssets, 'standard_fonts').replaceAll('\\', '/') + '/',
    disableFontFace: true
  })
  const doc = await task.promise
  return { numPages: doc.numPages, getPage: number => doc.getPage(number), destroy: () => task.destroy() }
}

function label(text, extra = {}) {
  return {
    kind: 'text', text, x: 80, y: 110, w: 110, h: 25, angle: 0, font: 'Arial', fontSize: 13,
    fill: '#242424', opacity: 1, ...extra
  }
}

function rectangle(x, y, extra = {}) {
  return { kind: 'rectangle', x, y, w: 36, h: 18, angle: 0, fill: '#00aa00', opacity: 1, ...extra }
}

async function pageState(doc, sourceIndex, turn, layers) {
  const page = await doc.getPage(sourceIndex + 1)
  const intrinsicRotation = page.rotate
  const viewport = page.getViewport({ scale: 1, rotation: (intrinsicRotation + turn) % 360 })
  return { sourceIndex, width: viewport.width, height: viewport.height, intrinsicRotation, turn, layers }
}

async function pageText(page) {
  const content = await page.getTextContent()
  return content.items.map(item => item.str).join(' ')
}

test('editing, reordering, duplicating, and dropping PDF pages preserves selectable text and independent overlays', async () => {
  const source = await fixture()
  const original = await inspect(source)
  let output
  try {
    const pages = await Promise.all([
      pageState(original, 1, 0, [label('Added to beta'), label('Hidden marks', { hidden: true })]),
      pageState(original, 0, 0, [label('Copy A'), label('', { kind: 'page-number', y: 185 })]),
      pageState(original, 0, 270, [label('Copy B')])
    ])
    output = await inspect(await exportVisualPdf(source, pages, images))
    assert.equal(output.numPages, 3)
    const first = await output.getPage(1)
    const second = await output.getPage(2)
    const third = await output.getPage(3)
    assert.match(await pageText(first), /Original page beta.*Added to beta/)
    assert.doesNotMatch(await pageText(first), /Hidden marks/)
    assert.match(await pageText(second), /Original page alpha.*Copy A.*2/)
    assert.doesNotMatch(await pageText(second), /Copy B/)
    assert.match(await pageText(third), /Original page alpha.*Copy B/)
    assert.doesNotMatch(await pageText(third), /Copy A/)
    assert.equal(second.rotate, 90)
    assert.equal(third.rotate, 0)
    const operators = await second.getOperatorList()
    assert.ok(operators.fnArray.includes(OPS.showText))
    assert.ok(!operators.fnArray.includes(OPS.paintImageXObject))
  } finally {
    await output?.destroy()
    await original.destroy()
  }
})

test('PDF overlays stay aligned with the displayed canvas on cropped pages at all page rotations', async () => {
  const source = await fixture()
  const original = await inspect(source)
  let output
  try {
    const x = 84, y = 78
    const pages = await Promise.all([0, 90, 180, 270].map(turn => pageState(original, 0, turn, [rectangle(x, y, { angle: 90 })])))
    output = await inspect(await exportVisualPdf(source, pages))
    for (const [index, state] of pages.entries()) {
      const page = await output.getPage(index + 1)
      const viewport = page.getViewport({ scale: 1 })
      assert.equal(viewport.width, state.width)
      assert.equal(viewport.height, state.height)
      const canvas = createCanvas(viewport.width, viewport.height)
      const context = canvas.getContext('2d')
      await page.render({ canvas, canvasContext: context, viewport }).promise
      const rgba = (dx, dy) => [...context.getImageData(x + dx, y + dy, 1, 1).data]
      assert.deepEqual(rgba(0, 0), [0, 170, 0, 255], 'overlay center')
      assert.deepEqual(rgba(0, 12), [0, 170, 0, 255], 'long side rotates with the layer')
      assert.deepEqual(rgba(12, 0), [255, 255, 255, 255], 'short side rotates with the layer')
    }
  } finally {
    await output?.destroy()
    await original.destroy()
  }
})

test('ordinary PDF annotation export preserves the original document catalog', async () => {
  const source = await fixture()
  const original = await inspect(source)
  try {
    const pages = await Promise.all([
      pageState(original, 0, 0, [label('Added text')]),
      pageState(original, 1, 0, []),
      pageState(original, 2, 0, [])
    ])
    const output = await exportVisualPdf(source, pages)
    const parsed = await PDFDocument.load(await output.arrayBuffer())
    assert.equal(parsed.getTitle(), 'Editable source')
    assert.equal(parsed.getPages()[0].getCropBox().x, 15)
  } finally {
    await original.destroy()
  }
})

test('PDF annotation export preserves image layers, layer order, blend modes, and opacity', async () => {
  const sourcePdf = await PDFDocument.create()
  const sourcePage = sourcePdf.addPage([100, 100])
  const source = new Blob([await sourcePdf.save()], { type: 'application/pdf' })
  const logo = createCanvas(12, 12)
  const logoContext = logo.getContext('2d')
  logoContext.fillStyle = '#ff2233'
  logoContext.fillRect(0, 0, 12, 12)
  const original = await inspect(source)
  let output
  try {
    const layers = [
      rectangle(25, 45, { w: 40, h: 40 }),
      rectangle(25, 45, { w: 20, h: 20, blend: 'multiply', fill: '#aaaaaa', opacity: .5 }),
      { kind: 'logo', x: 80, y: 20, w: 16, h: 16, angle: 45, opacity: .7, src: logo.toDataURL('image/png') }
    ]
    const state = await pageState(original, 0, 0, layers)
    output = await inspect(await exportVisualPdf(source, [state]))
    const canvas = createCanvas(sourcePage.getWidth(), sourcePage.getHeight())
    const context = canvas.getContext('2d')
    const page = await output.getPage(1)
    const viewport = page.getViewport({ scale: 1 })
    await page.render({ canvas, canvasContext: context, viewport }).promise
    const sourceGreen = context.getImageData(9, 45, 1, 1).data
    const blendedGreen = context.getImageData(25, 45, 1, 1).data
    const red = context.getImageData(80, 20, 1, 1).data
    assert.deepEqual([...sourceGreen], [0, 170, 0, 255])
    assert.ok(blendedGreen[1] < sourceGreen[1] && blendedGreen[1] > 113)
    assert.ok(red[0] > 248 && red[1] > 34 && red[1] < 120)
  } finally {
    await output?.destroy()
    await original.destroy()
  }
})
