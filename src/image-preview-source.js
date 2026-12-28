const tiffPreviews = new WeakMap()
let pendingTiff = Promise.resolve()

function decodeTiff(blob) {
  if (tiffPreviews.has(blob)) return tiffPreviews.get(blob)
  const result = pendingTiff.then(() => new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./tiff-preview-worker.js', import.meta.url), { type: 'module' })
    const finish = callback => {
      clearTimeout(timeout)
      worker.terminate()
      callback()
    }
    const timeout = setTimeout(() => finish(() => reject(Error('Preview timed out.'))), 15000)
    worker.onmessage = ({ data }) => finish(() => data.blob ? resolve(data.blob) : reject(Error(data.error)))
    worker.onerror = () => finish(() => reject(Error('Preview could not be decoded.')))
    worker.postMessage(blob)
  }))
  pendingTiff = result.catch(() => {})
  tiffPreviews.set(blob, result)
  return result
}

export function previewImageBlob(blob, format) {
  return format === 'tiff' ? decodeTiff(blob) : Promise.resolve(blob)
}

export async function smallImagePreview(blob, format) {
  const image = await createImageBitmap(await previewImageBlob(blob, format))
  try {
    const canvas = document.createElement('canvas')
    for (const limit of [320, 220, 150]) {
      const scale = Math.min(1, limit / Math.max(image.width, image.height))
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const preview = canvas.toDataURL('image/webp', 0.65)
      if (preview.length <= 16000 && preview.startsWith('data:image/')) return preview
    }
    return ''
  } finally {
    image.close()
  }
}
