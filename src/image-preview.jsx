import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { FileType } from './ui.jsx'
import { previewImageBlob } from './image-preview-source.js'

export default function ImagePreview({ blob, format, alt, thumbnail = false, name = '' }) {
  const [url, setUrl] = useState('')
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let cancelled = false
    let objectUrl
    setStatus('loading')
    setUrl('')
    const preview = previewImageBlob(blob, format)
    preview.then(image => {
      if (cancelled) return
      objectUrl = URL.createObjectURL(image)
      setUrl(objectUrl)
    }).catch(() => {
      if (!cancelled) setStatus('failed')
    })
    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [blob, format])

  const image = url && status !== 'failed' && <img
    className={thumbnail ? 'queue-thumbnail-image' : 'result-image'}
    src={url} alt={alt} hidden={status !== 'ready'}
    onLoad={() => setStatus('ready')} onError={() => setStatus('failed')}/>

  if (thumbnail) return <>
    {status !== 'ready' && <FileType name={name} category="image"/>}
    {image}
  </>

  return <div className="image-preview">
    {status === 'loading' && <p role="status" className="image-preview-message">Loading image preview…</p>}
    {status === 'failed' && <div className="image-preview-message" role="status">
      <ImageOff size={26}/><p>This image could not be previewed. The original file is still available.</p>
    </div>}
    {image}
  </div>
}
