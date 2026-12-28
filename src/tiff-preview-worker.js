import { decode } from 'tiff'

self.onmessage = async ({ data: blob }) => {
  try {
    const buffer = await blob.arrayBuffer()
    const [metadata] = decode(buffer, { pages: [0], ignoreImageData: true })
    const { width, height, components, bitsPerSample } = metadata
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 ||
      width * height > 32_000_000 || Math.max(width, height) > 8192 || components < 1 || components > 4 ||
      ![1, 8, 16, 32, 64].includes(bitsPerSample)) {
      throw new Error('Image dimensions or sample format are unsupported.')
    }
    const [image] = decode(buffer, { pages: [0] })
    const scale = Math.min(1, 1400 / Math.max(width, height))
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)))
    const context = canvas.getContext('2d')
    const pixels = context.createImageData(canvas.width, canvas.height)
    const palette = image.type === 3 ? image.palette : null
    const max = image.bitsPerSample >= 32 ? 1 : 2 ** image.bitsPerSample - 1
    const toByte = value => Math.max(0, Math.min(255, Math.round(value / max * 255)))

    for (let y = 0; y < canvas.height; y++) {
      const sourceY = Math.min(height - 1, Math.floor(y / scale))
      for (let x = 0; x < canvas.width; x++) {
        const sourceX = Math.min(width - 1, Math.floor(x / scale))
        const source = (sourceY * width + sourceX) * components
        const target = (y * canvas.width + x) * 4
        if (palette) {
          const color = palette[image.data[source]]
          for (let channel = 0; channel < 3; channel++) pixels.data[target + channel] = Math.round(color[channel] / 257)
        } else if (image.type === 2) {
          for (let channel = 0; channel < 3; channel++) pixels.data[target + channel] = toByte(image.data[source + channel])
        } else {
          const gray = toByte(image.data[source])
          pixels.data[target] = pixels.data[target + 1] = pixels.data[target + 2] = gray
        }
        pixels.data[target + 3] = image.alpha ? toByte(image.data[source + components - 1]) : 255
      }
    }

    context.putImageData(pixels, 0, 0)
    self.postMessage({ blob: await canvas.convertToBlob({ type: 'image/png' }) })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
