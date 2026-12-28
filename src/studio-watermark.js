import { drawMark } from './image-engine.js'
import { makeCanvas } from './visual-model.js'

const referenceSize = 1000
const graphics = new WeakMap()

export function studioMarkGraphic(mark) {
  if (graphics.has(mark)) return graphics.get(mark)
  const size = referenceSize * mark.size / 100
  const measure = makeCanvas(1, 1).getContext('2d')
  measure.font = mark.weight + ' ' + size + 'px ' + mark.font
  if ('letterSpacing' in measure) measure.letterSpacing = mark.spacing + 'px'
  const imageWidth = mark.image?.naturalWidth || 0
  const imageHeight = mark.image?.naturalHeight || 0
  const factor = imageWidth && imageHeight ? size * 3 / Math.max(imageWidth, imageHeight) : 0
  const padding = Math.ceil(5 + size * (mark.outline / 40 + 2 * mark.shadow / 100))
  const width = factor ? imageWidth * factor : Math.min(measure.measureText(mark.text).width, 840) + size / 2
  const height = factor ? imageHeight * factor : size * 1.5
  const canvas = makeCanvas(width + padding * 2, height + padding * 2)
  const context = canvas.getContext('2d')
  context.translate((canvas.width - referenceSize) / 2, (canvas.height - referenceSize) / 2)
  drawMark(context, { ...mark, x: 50, y: 50, rotate: 0, opacity: 100, tile: false }, referenceSize, referenceSize)
  const graphic = { canvas, width: canvas.width / referenceSize, height: canvas.height / referenceSize }
  graphics.set(mark, graphic)
  return graphic
}

export function studioLayerAssets(layers, imported) {
  const assets = new Map()
  for (const layer of layers) {
    const image = layer.mark ? studioMarkGraphic(layer.mark).canvas : imported.get(layer.src)
    if (image) assets.set(layer.src, image)
  }
  return assets
}
