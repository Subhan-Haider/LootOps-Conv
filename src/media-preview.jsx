import { useEffect, useRef, useState } from 'react'
import { Pause, Play } from 'lucide-react'
import { Numeric } from './ui.jsx'
import './media-preview.css'

const roundTime = seconds => Math.round(seconds * 100) / 100

function timecode(seconds) {
  const hundredths = Math.round(seconds * 100)
  const minutes = Math.floor(hundredths / 6000)
  const wholeSeconds = String(Math.floor(hundredths / 100) % 60).padStart(2, '0')
  return minutes + ':' + wholeSeconds + '.' + String(hundredths % 100).padStart(2, '0')
}

export default function MediaPreview({ url, video, options, onTrim, onClose }) {
  const media = useRef(null)
  const playingRange = useRef(false)
  const [duration, setDuration] = useState(0)
  const [position, setPosition] = useState(0)
  const [unsupported, setUnsupported] = useState(false)
  const [previewing, setPreviewing] = useState(false)
  const [start, setStart] = useState(options.start || 0)
  const [end, setEnd] = useState(options.duration ? roundTime(Number(options.start || 0) + Number(options.duration)) : '')
  const Component = video ? 'video' : 'audio'
  const hasTimeline = duration > 0 && !unsupported
  const startTime = Number(start)
  const endTime = end === '' ? duration : Number(end)
  const maxTime = hasTimeline ? duration : 21600
  const valid = startTime >= 0 && startTime < maxTime && (
    end === '' || (endTime > startTime && endTime <= maxTime)
  )
  const startHandle = Math.min(duration, Math.max(0, startTime))
  const endHandle = Math.min(duration, Math.max(0, endTime))

  useEffect(() => {
    const player = media.current
    if (!player || !url) return
    function readMetadata() {
      const length = player.duration
      if (!Number.isFinite(length) || length <= 0) return
      const limit = Math.max(.01, roundTime(length))
      setUnsupported(false)
      setDuration(limit)
      setEnd(value => value === '' ? limit : value)
    }
    player.addEventListener('loadedmetadata', readMetadata)
    if (player.readyState >= 1) readMetadata()
    return () => player.removeEventListener('loadedmetadata', readMetadata)
  }, [url])

  function seek(seconds) {
    const next = Math.min(seconds, media.current.duration)
    media.current.currentTime = next
    setPosition(next)
  }

  function mark(which) {
    const value = roundTime(media.current.currentTime)
    if (which === 'start') setStart(value)
    else setEnd(value)
  }

  function stopPreview() {
    playingRange.current = false
    setPreviewing(false)
  }

  function togglePreview() {
    if (previewing) {
      media.current.pause()
      return
    }
    seek(startTime)
    playingRange.current = true
    setPreviewing(true)
    media.current.play().catch(stopPreview)
  }

  function saveTrim() {
    onTrim({ start: startTime, duration: end === '' ? '' : roundTime(endTime - startTime) })
    onClose()
  }

  return <div className="media-preview">
    {unsupported && <p className="media-preview-notice" role="status">This browser cannot preview the source codec. You can still enter trim times and convert the file.</p>}
    <Component
      ref={media} src={url||undefined} controls preload="metadata" playsInline
      className={video ? 'result-image media-trim-video' : undefined}
      aria-label={video ? 'Source video' : 'Source audio'}
      onTimeUpdate={() => {
        const current = media.current.currentTime
        setPosition(current)
        if (playingRange.current && end !== '' && current >= endTime) {
          media.current.pause()
          seek(endTime)
          stopPreview()
        }
      }}
      onPause={stopPreview} onEnded={stopPreview} onError={() => setUnsupported(true)}
    />
    <section className="media-trim-panel" aria-label="Trim range">
      <div className="media-trim-title">
        <strong>Trim range</strong>
        {hasTimeline && <span>{timecode(position)} / {timecode(duration)}</span>}
      </div>
      {hasTimeline && <div className="media-trim-timeline" style={{
        '--trim-start': startHandle / duration * 100 + '%',
        '--trim-end': endHandle / duration * 100 + '%',
        '--trim-playhead': Math.min(1, position / duration) * 100 + '%',
      }}>
        <div className="media-trim-track" aria-hidden="true">
          {valid && <span className="media-trim-selection"/>}
          <span className="media-trim-playhead"/>
        </div>
        <input className="media-trim-seek" type="range" aria-label="Playhead position" aria-valuetext={timecode(position)}
          min={0} max={duration} step={.01} value={roundTime(position)} onChange={event => seek(+event.target.value)}/>
        <input className="media-trim-handle" type="range" aria-label="Start handle" aria-valuetext={timecode(startHandle)}
          min={0} max={duration} step={.01} value={startHandle}
          onChange={event => setStart(Math.min(+event.target.value, Math.max(0, roundTime(endHandle - .01))))}/>
        <input className="media-trim-handle" type="range" aria-label="End handle" aria-valuetext={timecode(endHandle)}
          min={0} max={duration} step={.01} value={endHandle}
          onChange={event => setEnd(Math.max(+event.target.value, Math.min(duration, roundTime(startHandle + .01))))}/>
      </div>}
      <div className="input-grid">
        <div className="trim-point">
          <Numeric label="Trim start" min={0} max={maxTime} step={.01} value={start} unit="s" onChange={setStart}/>
          <button type="button" className="text-action" disabled={!hasTimeline} onClick={() => mark('start')}>Set start from playhead</button>
        </div>
        <div className="trim-point">
          <Numeric label="Trim end" min={0} max={maxTime} step={.01} value={end} unit="s" onChange={setEnd}/>
          <button type="button" className="text-action" disabled={!hasTimeline} onClick={() => mark('end')}>Set end from playhead</button>
        </div>
      </div>
      {!valid && <p className="media-trim-error" role="status">Enter a start before the end, within the media duration.</p>}
      {hasTimeline && <div className="media-trim-preview-row">
        <button type="button" className="button small" disabled={!valid} onClick={togglePreview}>
          {previewing ? <Pause size={15}/> : <Play size={15}/>}
          {previewing ? 'Pause preview' : 'Preview from start'}
        </button>
        {valid && <span>{timecode(endTime - startTime)} selected</span>}
      </div>}
    </section>
    <div className="dialog-actions">
      <button type="button" className="button" onClick={onClose}>Close</button>
      <button type="button" className="button primary" disabled={!valid} onClick={saveTrim}>Use trim range</button>
    </div>
  </div>
}
