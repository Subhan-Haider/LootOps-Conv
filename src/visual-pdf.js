import {
  BlendMode, LineCapStyle, LineJoinStyle, PDFArray, PDFDocument, PDFName, StandardFonts,
  concatTransformationMatrix, degrees, popGraphicsState, pushGraphicsState, rgb, setLineJoin
} from 'pdf-lib'
import { layerFont, makeCanvas, paintVisualElement, starPoints, wrapLayerText } from './visual-model.js'

const blendModes = {
  multiply: BlendMode.Multiply, screen: BlendMode.Screen, overlay: BlendMode.Overlay,
  darken: BlendMode.Darken, lighten: BlendMode.Lighten
}
const textKinds = new Set(['text', 'watermark', 'signature', 'page-number'])
const imageKinds = new Set(['image', 'logo', 'qr', 'barcode'])
const rightAngle = angle => ((angle % 360) + 360) % 360

function color(hex, fallback = '#000000') {
  const value = /^#[a-f\d]{6}$/i.test(hex) ? hex : fallback
  return rgb(...[1, 3, 5].map(index => parseInt(value.slice(index, index + 2), 16) / 255))
}

function displayToPdf(page, editorPage, rotation) {
  const crop = page.getCropBox()
  const media = page.getMediaBox()
  const x0 = Math.max(crop.x, media.x)
  const y0 = Math.max(crop.y, media.y)
  const x1 = Math.min(crop.x + crop.width, media.x + media.width)
  const y1 = Math.min(crop.y + crop.height, media.y + media.height)
  const intersects = x1 > x0 && y1 > y0
  const left = intersects ? x0 : media.x
  const bottom = intersects ? y0 : media.y
  const right = intersects ? x1 : media.x + media.width
  const top = intersects ? y1 : media.y + media.height
  const sideways = rotation === 90 || rotation === 270
  const sx = (sideways ? top - bottom : right - left) / editorPage.width
  const sy = (sideways ? right - left : top - bottom) / editorPage.height
  if (rotation === 90) return (x, y) => [left + y * sy, bottom + x * sx]
  if (rotation === 180) return (x, y) => [right - x * sx, bottom + y * sy]
  if (rotation === 270) return (x, y) => [right - y * sy, top - x * sx]
  return (x, y) => [left + x * sx, top - y * sy]
}

function layerMatrix(layer, toPdf) {
  const radians = (layer.angle || 0) * Math.PI / 180
  const cos = Math.cos(radians)
  const sin = Math.sin(radians)
  const [x, y] = toPdf(layer.x, layer.y)
  const [ax, ay] = toPdf(layer.x + cos, layer.y + sin)
  const [bx, by] = toPdf(layer.x + sin, layer.y - cos)
  return concatTransformationMatrix(ax - x, ay - y, bx - x, by - y, x, y)
}

function pageStyle(layer) {
  const opacity = Math.max(0, Math.min(1, layer.opacity ?? 1))
  return { opacity, borderOpacity: opacity, blendMode: blendModes[layer.blend] }
}

function svgPath(points, close = false) {
  return points.map(([x, y], index) =>
    `${index === 0 ? 'M' : 'L'} ${x.toFixed(4)} ${y.toFixed(4)}`
  ).join(' ') + (close ? ' Z' : '')
}

function drawShape(page, layer) {
  const { w, h, kind } = layer
  const strokeWidth = Math.max(0, Math.min(layer.strokeWidth || 0, w / 2, h / 2))
  const borderWidth = layer.stroke ? strokeWidth : 0
  const inset = borderWidth / 2
  const shapeStyle = {
    ...pageStyle(layer), color: layer.fill ? color(layer.fill) : undefined,
    borderColor: borderWidth ? color(layer.stroke) : undefined, borderWidth
  }
  if (kind === 'rectangle' || kind === 'highlight') {
    page.drawRectangle({
      x: -w / 2 + inset, y: -h / 2 + inset, width: w - borderWidth, height: h - borderWidth,
      ...shapeStyle
    })
    return
  }
  if (kind === 'circle') {
    page.drawEllipse({ x: 0, y: 0, xScale: w / 2 - inset, yScale: h / 2 - inset, ...shapeStyle })
    return
  }
  if (kind === 'star') {
    const flattened = starPoints(w, h, inset)
    const points = Array.from({ length: flattened.length / 2 }, (_, index) => [
      flattened[index * 2] - w / 2, flattened[index * 2 + 1] - h / 2
    ])
    page.drawSvgPath(svgPath(points, true), { x: 0, y: 0, ...shapeStyle })
    return
  }
  const ink = color(layer.stroke || layer.fill)
  const center = { x: 0, y: 0 }
  const lineStyle = { ...pageStyle(layer), color: ink, thickness: Math.max(.1, strokeWidth), lineCap: LineCapStyle.Round }
  if (kind === 'arrow') {
    const tip = w / 2 - strokeWidth / 2
    const head = Math.min(w * .28, h * .46, Math.max(strokeWidth * 3, 5))
    page.drawLine({ start: { x: -tip, y: 0 }, end: { x: tip, y: 0 }, ...lineStyle })
    page.drawSvgPath(svgPath([[tip, 0], [tip - head, -head], [tip - head, head]], true), {
      ...center, ...pageStyle(layer), color: ink
    })
    return
  }
  if (kind === 'line') {
    const end = Math.max(0, w / 2 - strokeWidth / 2)
    page.drawLine({ start: { x: -end, y: 0 }, end: { x: end, y: 0 }, ...lineStyle })
    return
  }
  if (kind !== 'check' && kind !== 'drawing') return
  const normalized = kind === 'check' ? [.12, .52, .40, .8, .88, .20] : layer.points || []
  const points = []
  for (let index = 0; index + 1 < normalized.length; index += 2) {
    points.push([(normalized[index] - .5) * w, (normalized[index + 1] - .5) * h])
  }
  if (points.length < 2) return
  page.drawSvgPath(svgPath(points), {
    ...center, ...pageStyle(layer), borderColor: ink, borderWidth: Math.max(.1, strokeWidth), borderLineCap: LineCapStyle.Round
  })
}

function imageCanvas(source) {
  const image = source?.image || source
  const width = image.naturalWidth || image.width
  const height = image.naturalHeight || image.height
  if (!width || !height) throw new Error('An image layer is still loading. Try the export again.')
  const density = Math.min(1, 2048 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * density)
  canvas.height = Math.round(height * density)
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas
}

async function embedAsset(doc, layer, assets, images) {
  if (images.has(layer.src)) return images.get(layer.src)
  let embedded
  if (/^data:image\/png;base64,/i.test(layer.src)) {
    embedded = await doc.embedPng(layer.src)
  } else if (/^data:image\/jpe?g;base64,/i.test(layer.src)) {
    embedded = await doc.embedJpg(layer.src)
  } else {
    const image = assets?.get(layer.src)
    if (!image) throw new Error('An image layer is still loading. Try the export again.')
    embedded = await doc.embedPng(imageCanvas(image).toDataURL('image/png'))
  }
  images.set(layer.src, embedded)
  return embedded
}

function fontName(layer) {
  const font = String(layer.font || '').toLowerCase()
  const italic = layer.kind === 'signature'
  if (font.includes('mono') || font.includes('courier')) {
    return italic ? StandardFonts.CourierOblique : StandardFonts.Courier
  }
  if (font.includes('georgia') || font.includes('times') || font === 'serif') {
    return italic ? StandardFonts.TimesRomanItalic : StandardFonts.TimesRoman
  }
  return italic ? StandardFonts.HelveticaOblique : StandardFonts.Helvetica
}

function textCanvas(layer, pageNumber) {
  const density = Math.min(2, 4096 / Math.max(layer.w, layer.h))
  const canvas = makeCanvas(layer.w * density, layer.h * density)
  const context = canvas.getContext('2d')
  context.scale(density, density)
  paintVisualElement(context, layer, pageNumber, new Map())
  return canvas
}

let textMeasure
function textMetrics(layer, size) {
  if (typeof document === 'undefined') return { baseline: size * .82, width: () => null }
  textMeasure ||= makeCanvas(1, 1).getContext('2d')
  textMeasure.font = layerFont(layer, size)
  textMeasure.textBaseline = 'alphabetic'
  const alphabetic = textMeasure.measureText('M').actualBoundingBoxAscent
  textMeasure.textBaseline = 'top'
  const top = textMeasure.measureText('M').actualBoundingBoxAscent
  return {
    baseline: Number.isFinite(alphabetic - top) ? alphabetic - top : size * .82,
    width: line => Math.min(layer.w, textMeasure.measureText(line).width)
  }
}

async function drawTextLayer(doc, page, layer, pageNumber, fonts) {
  const { lines, size, lineHeight } = wrapLayerText(layer, pageNumber)
  if (!lines.length || size <= 0) return
  const standardFont = fontName(layer)
  if (!fonts.has(standardFont)) fonts.set(standardFont, await doc.embedFont(standardFont))
  const font = fonts.get(standardFont)
  let widths
  try {
    widths = lines.map(line => font.widthOfTextAtSize(line, size))
  } catch {
    // The original page stays selectable when a new layer needs glyphs outside the base fonts.
    const image = await doc.embedPng(textCanvas(layer, pageNumber).toDataURL('image/png'))
    page.drawImage(image, {
      x: -layer.w / 2, y: -layer.h / 2, width: layer.w, height: layer.h, ...pageStyle(layer)
    })
    return
  }
  const metrics = textMetrics(layer, size)
  if (layer.textBackground) {
    page.drawRectangle({
      x: -layer.w / 2, y: -layer.h / 2, width: layer.w, height: layer.h,
      color: color(layer.textBackground), ...pageStyle(layer)
    })
  }
  const top = lines.length * lineHeight / 2 - metrics.baseline
  for (const [index, line] of lines.entries()) {
    if (!line) continue
    const width = metrics.width(line) ?? widths[index]
    const sx = widths[index] > 0 && width > 0 ? width / widths[index] : 1
    const x = layer.align === 'left' ? -layer.w / 2 : layer.align === 'right' ? layer.w / 2 - width : -width / 2
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, 1, x, 0))
    page.drawText(line, {
      x: 0, y: top - index * lineHeight, size, color: color(layer.fill, '#182239'), font, ...pageStyle(layer)
    })
    page.pushOperators(popGraphicsState())
  }
}

export async function exportVisualPdf(sourceFile, pages, assets = new Map()) {
  if (!pages.length) throw new Error('Keep at least one page to export the PDF.')
  const source = await PDFDocument.load(await sourceFile.arrayBuffer(), { updateMetadata: false })
  const sourceOrder = pages.length === source.getPageCount() && pages.every((page, index) => page.sourceIndex === index)
  const doc = sourceOrder ? source : await PDFDocument.create()
  const pdfPages = sourceOrder ? source.getPages() : await doc.copyPages(source, pages.map(page => page.sourceIndex))
  if (!sourceOrder) pdfPages.forEach(page => doc.addPage(page))
  const images = new Map()
  const fonts = new Map()

  for (const [index, editorPage] of pages.entries()) {
    const page = pdfPages[index]
    const turn = editorPage.turn || 0
    const rotation = rightAngle((editorPage.intrinsicRotation ?? page.getRotation().angle) + turn)
    if (turn) page.setRotation(degrees(rotation))
    const layers = editorPage.layers.filter(layer => !layer.hidden && (layer.opacity ?? 1) > 0)
    if (!layers.length) continue

    // Some source pages share a content array, including the copies made for repeated source pages.
    const contents = page.node.Contents()
    if (contents instanceof PDFArray) page.node.set(PDFName.Contents, contents.clone())
    const toPdf = displayToPdf(page, editorPage, rotation)
    for (const layer of layers) {
      page.pushOperators(pushGraphicsState(), layerMatrix(layer, toPdf), setLineJoin(LineJoinStyle.Round))
      if (textKinds.has(layer.kind)) {
        await drawTextLayer(doc, page, layer, index + 1, fonts)
      } else if (imageKinds.has(layer.kind)) {
        const image = await embedAsset(doc, layer, assets, images)
        page.drawImage(image, {
          x: -layer.w / 2, y: -layer.h / 2, width: layer.w, height: layer.h, ...pageStyle(layer)
        })
      } else {
        drawShape(page, layer)
      }
      page.pushOperators(popGraphicsState())
    }
  }
  return new Blob([await doc.save({ updateFieldAppearances: false })], { type: 'application/pdf' })
}
