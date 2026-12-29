import { useEffect, useReducer, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUp, Barcode, Check, Circle, Copy, FileImage, FilePlus2, FileText, Grid3X3, Hand, Image, Layers3, Lock, Maximize, Minus, MousePointer2, PenLine, Plus, QrCode, Redo2, RotateCcw, Ruler, Scan, ShieldCheck, Signature, Slash, Square, Star, Type, Undo2, Upload } from 'lucide-react'
import { Alert, Check as ControlCheck, Dialog, Picker, Select } from './ui.jsx'
import { remember, saveFile } from './client.js'
import VisualCanvas from './visual-canvas.jsx'
import { ApplyDialog, LayerInspector, PageThumb, TextDialog } from './visual-inspector.jsx'
import { alignLayers, clamp, cloneLayers, initialPlacement, makeLayer, normalizeAngle, paintRaster, pickGroup, readVisualImage, rotatePage, round, textKinds, uid } from './visual-model.js'
import { encodeSymbol, loadVisualSource, sourceImageAt, sourcePdfAt, takeVisualHandoff, visualAccept } from './visual-source.js'

const initial = { pages: [], past: [], future: [], last: null }
const fitView = { zoom: 1, panX: 0, panY: 0 }
const insertOptions = [
  ['text', 'Text', Type], ['watermark', 'Watermark', Scan], ['image', 'Image', Image], ['logo', 'Logo', FileImage], ['signature', 'Signature', Signature],
  ['rectangle', 'Rectangle', Square], ['circle', 'Ellipse', Circle], ['arrow', 'Arrow', ArrowRight], ['line', 'Line', Slash], ['check', 'Icon', Check],
  ['star', 'Sticker', Star], ['qr', 'QR code', QrCode], ['barcode', 'Barcode', Barcode], ['page-number', 'Page number', FileText], ['highlight', 'Highlight', PenLine]
]
const contextual = [
  ['cut', 'Cut', 'Ctrl+X'], ['copy', 'Copy', 'Ctrl+C'], ['paste', 'Paste', 'Ctrl+V'], ['duplicate', 'Duplicate', 'Ctrl+D'], ['delete', 'Delete', 'Delete'],
  ['edit', 'Edit', ''], ['lock', 'Lock / unlock', ''], ['hide', 'Hide / show', ''],
  ['group', 'Group', ''], ['ungroup', 'Ungroup', ''], ['front', 'Bring to front', ''], ['forward', 'Bring forward', ''],
  ['back', 'Send to back', ''], ['backward', 'Send backward', ''], ['align-center', 'Align horizontally', ''], ['align-middle', 'Align vertically', ''],
  ['align-left', 'Align left', ''], ['align-right', 'Align right', ''], ['align-top', 'Align top', ''], ['align-bottom', 'Align bottom', ''], ['reset', 'Reset transformation', '']
]
const ignoredTarget = target => target?.closest?.('input,textarea,select,button[contenteditable],[contenteditable="true"]')
function history(state, action) {
  if (action.type === 'load') return { ...initial, pages: action.pages }
  if (action.type === 'undo' && state.past.length) return { pages: state.past.at(-1), past: state.past.slice(0, -1), future: [...state.future, state.pages], last: null }
  if (action.type === 'redo' && state.future.length) return { pages: state.future.at(-1), future: state.future.slice(0, -1), past: [...state.past, state.pages], last: null }
  if (action.type !== 'update') return state
  const pages = action.update(state.pages)
  if (pages === state.pages) return state
  const merge = action.key && state.last?.key === action.key && action.time - state.last.time < 550
  return { pages, past: merge ? state.past : [...state.past, state.pages].slice(-75), future: [], last: { key: action.key, time: action.time } }
}
export default function VisualEditor() {
  const [params] = useSearchParams()
  const [state, dispatch] = useReducer(history, initial)
  const [source, setSource] = useState(null), [activeId, setActiveId] = useState(''), [selection, setSelection] = useState([]), [background, setBackground] = useState(null)
  const [pending, setPending] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState(''), [editId, setEditId] = useState('')
  const [context, setContext] = useState(null), [replace, setReplace] = useState(null), [apply, setApply] = useState(false), [shortcuts, setShortcuts] = useState(false)
  const [tool, setTool] = useState('select'), [view, setView] = useState(fitView), [grid, setGrid] = useState(false), [rulers, setRulers] = useState(false)
  const [snapGrid, setSnapGrid] = useState(false), [snapObjects, setSnapObjects] = useState(true), [exportFormat, setExportFormat] = useState('png')
  const [overPage, setOverPage] = useState('')
  const sourceRef = useRef(null), assets = useRef(new Map()), clipboard = useRef([]), viewport = useRef(null), pageDrag = useRef('')
  const uploadLayer = useRef(), uploadKind = useRef('image'), replacingLayer = useRef(''), opened = useRef(false), previewCache = useRef(new Map())
  const page = state.pages.find(page => page.id === activeId) || state.pages[0]
  const pageNumber = page ? state.pages.indexOf(page) + 1 : 0
  const picked = page?.layers.filter(layer => selection.includes(layer.id)) || []
  const editing = page?.layers.find(layer => layer.id === editId)
  const shownBackground = background && page && background.id === page.id && background.turn === page.turn ? background.image : null
  const isPdf = source?.type === 'pdf'
  const apple = /Mac|iPhone|iPad/.test(navigator.platform)
  const zoomLevel = () => view.zoom === 'actual' ? 1 / (Number(viewport.current?.dataset.canvasFitScale) || 1) : Number(view.zoom) || 1
  const commandKey = apple ? '⌘' : 'Ctrl'

  useEffect(() => () => { sourceRef.current?.task?.destroy().catch(() => { }); sourceRef.current?.image?.close(); for (const image of assets.current.values()) image?.close?.() }, [])
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    const handoff = takeVisualHandoff()
    if (handoff) openFile(handoff.file, handoff.marks, handoff)
    else if (params.get('sample') === '1') openSample()
  }, [])
  useEffect(() => {
    if (!source || !page) return
    const key = page.sourceIndex + ':' + page.turn
    const cached = previewCache.current.get(key)
    if (cached) { setBackground({ id: page.id, turn: page.turn, image: cached }); return }
    const controller = new AbortController()
    const load = async () => {
      try {
        const image = source.type === 'pdf' ? await sourcePdfAt(source, page, 1800, controller.signal) : sourceImageAt(source, page, 1800)
        if (controller.signal.aborted) return
        if (previewCache.current.size >= 8) previewCache.current.delete(previewCache.current.keys().next().value)
        previewCache.current.set(key, image)
        setBackground({ id: page.id, turn: page.turn, image })
      } catch (err) { if (!controller.signal.aborted) setError('The page preview could not be rendered.') }
    }
    load()
    return () => controller.abort()
  }, [source, page?.id, page?.turn])
  useEffect(() => {
    if (!context) return
    const close = event => { if (!event.target.closest?.('.visual-context')) setContext(null) }
    const key = event => { if (event.key === 'Escape') setContext(null) }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', key)
    document.querySelector('.visual-context button:not(:disabled)')?.focus()
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key) }
  }, [context])
  useEffect(() => {
    const key = event => {
      if (ignoredTarget(event.target) || editId || apply || shortcuts || replace || !page) return
      const name = event.key.toLowerCase(), modifier = event.ctrlKey || event.metaKey
      if (name === 'escape') { setSelection([]); setTool('select'); setContext(null); return }
      const map = { c: 'copy', x: 'cut', v: 'paste', d: 'duplicate' }
      if (modifier && name === 'z') { event.preventDefault(); dispatch({ type: event.shiftKey ? 'redo' : 'undo' }); return }
      if (modifier && name === 'y') { event.preventDefault(); dispatch({ type: 'redo' }); return }
      if (modifier && name === 'a') { event.preventDefault(); setSelection(page.layers.filter(layer => !layer.hidden).map(layer => layer.id)); return }
      if (modifier && map[name] && (name !== 'v' || clipboard.current.length)) { event.preventDefault(); action(map[name]); return }
      if (['delete', 'backspace'].includes(name) && picked.length) { event.preventDefault(); action('delete'); return }
      if (/^arrow/.test(name) && picked.length && !modifier) {
        event.preventDefault()
        const n = event.shiftKey ? 10 : 1, x = name === 'arrowright' ? n : name === 'arrowleft' ? -n : 0, y = name === 'arrowdown' ? n : name === 'arrowup' ? -n : 0
        updateLayers(picked.filter(layer => !layer.locked).map(layer => ({ id: layer.id, x: round(layer.x + x), y: round(layer.y + y) })), 'nudge')
      }
    }
    const paste = event => {
      if (ignoredTarget(event.target) || pending) return
      const file = [...(event.clipboardData?.files || [])].find(file => file.type.startsWith('image/'))
      if (!file) return
      event.preventDefault()
      if (page) addAsset(file, 'image')
      else openFile(file)
    }
    window.addEventListener('keydown', key)
    window.addEventListener('paste', paste)
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('paste', paste) }
  })
  function commit(update, key) { dispatch({ type: 'update', update, key, time: performance.now() }) }
  function layers(update, key) {
    if (!page) return
    const target = page.id
    commit(pages => pages.map(item => item.id === target ? { ...item, layers: update(item.layers) } : item), key)
  }
  function updateLayers(changes, key) {
    if (!changes.length) return
    layers(items => items.map(item => {
      const update = changes.find(change => change.id === item.id)
      if (!update || item.locked) return item
      const next = { ...update }
      if (next.w != null && next.h != null && textKinds.has(item.kind)) next.fontSize = round(clamp(item.fontSize * next.h / item.h, 1, 4096))
      if (next.angle != null) next.angle = round(normalizeAngle(next.angle))
      return { ...item, ...next }
    }), key)
  }
  function patchLayer(id, values, key) {
    layers(items => items.map(item => item.id === id ? { ...item, ...values } : item), key ? id + ':' + key : undefined)
  }
  function selectId(id, extend = false) {
    const target = page?.layers.find(layer => layer.id === id)
    const ids = pickGroup(page?.layers || [], target)
    if (!extend) { setSelection(ids); return }
    setSelection(current => ids.every(id => current.includes(id)) ? current.filter(id => !ids.includes(id)) : [...new Set([...current, ...ids])])
  }
  function selectCanvas(ids) {
    setSelection([...new Set(ids.flatMap(id => pickGroup(page.layers, page.layers.find(item => item.id === id))))])
  }
  function choosePage(id) {
    setActiveId(id); setSelection([]); setEditId(''); setContext(null); setView(fitView); setTool('select')
  }
  async function openFile(file, marks = [], handoff) {
    setPending('Opening document…'); setError(''); setReplace(null)
    try {
      const next = await loadVisualSource(file)
      const previous = sourceRef.current
      const active = next.pages[0]
      if (marks.length && next.type === 'image') {
        const prepared = []
        for (const mark of marks) {
          const d = Math.min(active.width, active.height), size = Math.max(3, d * mark.size / 100)
          const x = active.width * mark.x / 100, y = active.height * mark.y / 100
          const poses = mark.tile ? [.2, .5, .8].flatMap(nx => [.2, .5, .8].map(ny => [nx * active.width, ny * active.height])) : [[x, y]]
          let src = '', ww = Math.min(active.width, Math.max(size, mark.text.length * size * .6)), hh = size * 1.5
          if (mark.image) {
            src = 'layer-' + uid()
            const clone = await createImageBitmap(mark.image)
            assets.current.set(src, clone)
            const ratio = 3 * size / Math.max(clone.width, clone.height)
            ww = clone.width * ratio; hh = clone.height * ratio
          }
          for (const [cx, cy] of poses) prepared.push(makeLayer(src ? 'logo' : 'watermark', active, { src, w: ww, h: hh, x: cx, y: cy, angle: mark.rotate, opacity: mark.opacity / 100, text: mark.text, fill: mark.color, textBackground: mark.background, font: mark.font === 'Inter' ? 'Arial' : mark.font, fontSize: size, name: mark.logo || 'Watermark' }))
        }
        active.layers = prepared.map(initialPlacement)
      }
      if (handoff?.layers && next.type === 'image') {
        active.layers = handoff.layers.map(initialPlacement)
        for (const [id, image] of handoff.assets) assets.current.set(id, image)
      }
      sourceRef.current = next
      previewCache.current.clear(); setBackground(null); setSource(next)
      dispatch({ type: 'load', pages: next.pages }); choosePage(active.id)
      previous?.task?.destroy().catch(() => { }); previous?.image?.close()
      setNotice(file.name + ' ready for editing.')
    } catch (err) { for (const image of handoff?.assets?.values() || []) image.close(); setError(err.message || 'This document could not be opened.') } finally { setPending('') }
  }
  async function openSample() {
    setPending('Opening sample…')
    try {
      const response = await fetch('/alpine-lake.jpg')
      if (!response.ok) throw Error('The sample could not be opened.')
      await openFile(new File([await response.blob()], 'alpine-lake.jpg', { type: 'image/jpeg' }))
    } catch (err) { setError(err.message); setPending('') }
  }
  function chooseSource(files) {
    if (!files.length || pending) return
    if (page && state.past.length) setReplace(files[0])
    else openFile(files[0])
  }
  function append(item) {
    layers(current => [...current, initialPlacement(item)]); setSelection([item.id]); setTool('select'); setNotice(item.name + ' added.')
  }
  async function addAsset(file, kind = 'image', id = '', point) {
    if (!file) return
    setError(''); setPending('Opening image…')
    try {
      if (file.size > 20 * 1024 ** 2) throw Error('Use a layer image under 20 MB.')
      const image = await readVisualImage(file)
      const src = 'layer-' + uid()
      assets.current.set(src, image)
      if (id) { patchLayer(id, { src }); return }
      const base = makeLayer(kind, page)
      const k = Math.min(base.w / image.width, base.h / image.height)
      append({ ...base, src, w: round(image.width * k), h: round(image.height * k), ...(point ? { x: round(clamp(point.x, 0, page.width)), y: round(clamp(point.y, 0, page.height)) } : {}), name: file.name.replace(/\.[^.]+$/, '') || base.name })
    } catch (err) { setError(err.message || 'The asset could not be opened.') } finally { setPending('') }
  }
  async function insert(kind) {
    if (!page || pending) return
    if (kind === 'image' || kind === 'logo') {
      uploadKind.current = kind; replacingLayer.current = ''; uploadLayer.current?.click(); return
    }
    const item = makeLayer(kind, page)
    if (['qr', 'barcode'].includes(kind)) {
      setPending('Generating code…')
      try {
        const image = await symbolAsset(kind, item.text)
        append({ ...item, src: image.src })
        setEditId(item.id)
      } catch (err) { setError('Could not generate the code. ' + err.message) } finally { setPending('') }
      return
    }
    append(item)
    if (textKinds.has(kind) && kind !== 'page-number') setEditId(item.id)
  }
  async function symbolAsset(kind, value) {
    const data = await encodeSymbol(kind, value)
    const image = new window.Image()
    image.src = data
    await image.decode()
    assets.current.set(data, image)
    return image
  }
  function edit(id) {
    const item = page.layers.find(layer => layer.id === id)
    if (!item || item.locked) return
    if (['image', 'logo'].includes(item.kind)) {
      uploadKind.current = item.kind; replacingLayer.current = id; uploadLayer.current?.click()
    } else if (textKinds.has(item.kind) || ['qr', 'barcode'].includes(item.kind)) setEditId(id)
    else requestAnimationFrame(() => document.querySelector('.visual-properties input')?.focus())
  }
  async function saveText(value) {
    const item = editing
    if (!item) return
    const values = { text: value }
    if (['qr', 'barcode'].includes(item.kind)) {
      if (!value.trim()) throw Error('Enter the code content.')
      try { values.src = (await symbolAsset(item.kind, value)).src }
      catch { throw Error('Use shorter content or characters supported by this barcode format.') }
    }
    patchLayer(item.id, values); setEditId('')
  }
  function reorderLayer(id, target) {
    layers(items => {
      const index = items.findIndex(layer => layer.id === id), dest = items.findIndex(layer => layer.id === target)
      if (index < 0 || dest < 0 || items[index].locked) return items
      const ordered = [...items]
      ordered.splice(dest, 0, ordered.splice(index, 1)[0])
      return ordered
    })
  }
  function actionsEnabled(action) {
    if (action === 'paste') return clipboard.current.length > 0
    if (!picked.length) return false
    if (['lock', 'hide', 'copy', 'duplicate'].includes(action)) return true
    if (action === 'edit') return picked.length === 1 && !picked[0].locked
    if (action === 'group') return picked.filter(item => !item.locked).length > 1
    if (action === 'ungroup') return picked.some(item => item.group)
    return picked.some(item => !item.locked)
  }
  function action(name) {
    setContext(null)
    if (!page || !actionsEnabled(name)) return
    const movable = picked.filter(item => !item.locked).map(item => item.id)
    if (name === 'copy' || name === 'cut') {
      clipboard.current = picked.filter(item => name === 'copy' || !item.locked).map(item => ({ ...item }))
      setNotice(clipboard.current.length + ' ' + (clipboard.current.length === 1 ? 'layer' : 'layers') + ' copied.')
      if (name === 'cut') { layers(items => items.filter(item => !movable.includes(item.id))); setSelection([]) }
      return
    }
    if (name === 'paste' || name === 'duplicate') {
      const copies = cloneLayers(name === 'paste' ? clipboard.current : picked, 12).map(item => ({ ...item, locked: false }))
      layers(items => [...items, ...copies]); setSelection(copies.map(item => item.id)); setNotice(copies.length + ' layers added.')
      return
    }
    if (name === 'delete') { layers(items => items.filter(item => !movable.includes(item.id))); setSelection([]); return }
    if (name === 'edit') { edit(picked[0].id); return }
    if (name === 'group') {
      const group = uid()
      layers(items => items.map(item => movable.includes(item.id) ? { ...item, group } : item)); return
    }
    if (name === 'ungroup') { layers(items => items.map(item => selection.includes(item.id) ? { ...item, group: '' } : item)); return }
    if (name === 'lock' || name === 'hide') {
      const key = name === 'lock' ? 'locked' : 'hidden', value = !picked.every(item => item[key])
      layers(items => items.map(item => selection.includes(item.id) ? { ...item, [key]: value } : item)); return
    }
    if (name === 'reset') { updateLayers(picked.filter(item => !item.locked).map(item => ({ id: item.id, ...(item.placement || { angle: 0 }) }))); return }
    if (name.startsWith('align-')) { layers(items => alignLayers(items, selection, page, name.slice(6))); return }
    layers(items => {
      const selected = items.filter(item => movable.includes(item.id)), remaining = items.filter(item => !movable.includes(item.id))
      if (name === 'front') return [...remaining, ...selected]
      if (name === 'back') return [...selected, ...remaining]
      const next = [...items]
      if (name === 'forward') {
        for (let i = next.length - 2; i >= 0; i--)if (movable.includes(next[i].id) && !movable.includes(next[i + 1].id)) [next[i], next[i + 1]] = [next[i + 1], next[i]]
      } else for (let i = 1; i < next.length; i++)if (movable.includes(next[i].id) && !movable.includes(next[i - 1].id)) [next[i], next[i - 1]] = [next[i - 1], next[i]]
      return next
    })
  }
  function openContext({ id, x, y }) {
    if (!selection.includes(id) && id) selectId(id)
    setContext({ x: clamp(x, 8, innerWidth - 208), y: clamp(y, 8, innerHeight - Math.min(420, innerHeight - 16)) })
  }
  function movePage(id, target) {
    if (id === target) return
    commit(pages => {
      const from = pages.findIndex(item => item.id === id), to = pages.findIndex(item => item.id === target)
      if (from < 0 || to < 0) return pages
      const next = [...pages]
      next.splice(to, 0, next.splice(from, 1)[0])
      return next
    })
  }
  function pageCommand(command) {
    if (!page) return
    if (command === 'rotate') {
      commit(pages => pages.map(item => item.id === page.id ? rotatePage(item) : item)); setView(fitView); return
    }
    if (command === 'duplicate') {
      const clone = { ...page, id: uid(), layers: cloneLayers(page.layers) }
      commit(pages => pages.flatMap(item => item.id === page.id ? [item, clone] : [item])); choosePage(clone.id); return
    }
    if (command === 'delete' && state.pages.length > 1) {
      const nearby = state.pages[pageNumber] || state.pages[pageNumber - 2]
      commit(pages => pages.filter(item => item.id !== page.id)); choosePage(nearby.id)
    }
  }
  function applyPages(ids) {
    commit(pages => pages.map(target => {
      if (!ids.includes(target.id)) return target
      const ratio = Math.min(target.width / page.width, target.height / page.height)
      let layers = [...target.layers]
      for (const layer of picked) {
        const originId = layer.originId || layer.id
        const existing = layers.find(item => item.originId === originId || item.id === originId)
        const copy = initialPlacement({ ...layer, id: existing?.id || uid(), originId, group: '', x: round(layer.x * target.width / page.width), y: round(layer.y * target.height / page.height), w: round(layer.w * ratio), h: round(layer.h * ratio), fontSize: round(layer.fontSize * ratio), strokeWidth: round(layer.strokeWidth * ratio) })
        layers = existing ? layers.map(item => item.id === existing.id ? copy : item) : [...layers, copy]
      }
      return { ...target, layers }
    }))
    setApply(false); setNotice('Layers applied to ' + ids.length + ' additional pages.')
  }
  async function save() {
    if (!source || !page) return
    setPending('Exporting…'); setError('')
    try {
      const blob = isPdf ? await (await import('./visual-pdf.js')).exportVisualPdf(source.file, state.pages, assets.current) : await paintRaster(page, pageNumber, sourceImageAt(source, page), assets.current, exportFormat)
      const ext = isPdf ? 'pdf' : exportFormat === 'jpeg' ? 'jpg' : exportFormat
      const filename = (source.file.name.replace(/\.[^.]+$/, '') || 'document') + '-edited.' + ext
      await remember({ file: source.file, filename, blob })
      saveFile(blob, filename)
      setNotice(filename + ' downloaded.')
    } catch (err) { setError(err.message || 'The document could not be exported.') } finally { setPending('') }
  }
  const readLayerInput = event => {
    const [file] = event.target.files
    event.target.value = ''
    if (file) addAsset(file, uploadKind.current, replacingLayer.current)
  }
  return <main className={'visual-page' + (!page ? ' visual-intro-page' : '')}>
    <div className="visual-top"><div className="visual-title"><Link to="/tools" className="icon-btn" title="Back to tools" aria-label="Back to tools"><ArrowLeft size={19} /></Link><div className="visual-heading"><h1>Visual Editor</h1>{!page && <p>Add text, shapes, signatures, and watermarks to images and PDFs.</p>}</div>{source && <span title={source.file.name}>{source.file.name}</span>}</div>{page && <div className="visual-actions">
      <button className="icon-btn" title="Undo" aria-label="Undo" disabled={!state.past.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 size={18} /></button>
      <button className="icon-btn" title="Redo" aria-label="Redo" disabled={!state.future.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 size={18} /></button>
      {page && <><Picker onFiles={chooseSource} accept={visualAccept} multiple={false} compact>{open => <button className="button small visual-open" aria-label="Open document" disabled={!!pending} onClick={open}><Upload size={15} /><span>Open</span></button>}</Picker>{!isPdf && <Select label="Export type" value={exportFormat} options={[['png', 'PNG'], ['jpeg', 'JPG'], ['webp', 'WebP']]} onChange={setExportFormat} />}<button className="button primary" onClick={save} disabled={!!pending}><ArrowDownToLine size={16} />{pending === 'Exporting…' ? 'Exporting…' : isPdf ? 'Export PDF' : 'Export'}</button></>}
    </div>}</div>
    {error && <Alert onClose={() => setError('')}>{error}</Alert>}
    {!page ? <section className="visual-empty" aria-label="Open a document">
      <div className="visual-upload-area">
        <Picker onFiles={chooseSource} accept={params.get('type') === 'pdf' ? '.pdf' : visualAccept} multiple={false}>{(open, drag) => <>
          <span className="upload-icon"><FilePlus2 size={27} strokeWidth={1.75} /></span>
          <strong>{drag ? 'Drop to open' : params.get('type') === 'pdf' ? 'Open a PDF' : 'Open an image or PDF'}</strong>
          <span className="drop-hint">{params.get('type') === 'pdf' ? 'Drag and drop a PDF to start editing.' : 'Drag and drop a file, or paste an image.'}</span>
          <button className="button primary" disabled={!!pending} onClick={open}><Upload size={18} />{pending || 'Choose a file'}</button>
          <small className="visual-upload-formats">{params.get('type') === 'pdf' ? 'PDF · Up to 100 pages' : 'PDF, JPG, PNG, WebP, AVIF, GIF, BMP'}</small>
        </>}</Picker>
      </div>
      <div className="visual-upload-footer">
        <span><ShieldCheck size={16} /> Files stay on your device</span>
        {params.get('type') !== 'pdf' && <button className="text-action" disabled={!!pending} onClick={openSample}>Try the sample image <ArrowRight size={15} /></button>}
        <span>Up to 40 MB per file</span>
      </div>
    </section> : <div className="visual-layout">
      <aside className="visual-rail" aria-label="Insert and pages">
        <div className="visual-panel-head"><Plus size={17} /><strong>Insert</strong></div>
        <div className="visual-insert-grid" role="group" aria-label="Insert objects">{insertOptions.map(([kind, label, Icon]) => <button key={kind} className="visual-insert" onClick={() => insert(kind)} disabled={!!pending}><Icon size={16} /><span>{label}</span></button>)}</div>
        {isPdf && <><div className="visual-panel-head"><FileText size={16} /><strong>Pages</strong><span>{state.pages.length}</span></div><div className="visual-pages-actions">
          <button className="icon-btn small" aria-label="Rotate page clockwise" title="Rotate page clockwise" onClick={() => pageCommand('rotate')}><RotateCcw className="visual-clockwise" size={16} /></button>
          <button className="icon-btn small" aria-label="Duplicate page" title="Duplicate page" onClick={() => pageCommand('duplicate')}><Copy size={15} /></button>
          <button className="icon-btn small" aria-label="Delete page" title="Delete page" disabled={state.pages.length < 2} onClick={() => pageCommand('delete')}><Minus size={16} /></button>
          <button className="icon-btn small" aria-label="Move page up" title="Move page up" disabled={pageNumber <= 1} onClick={() => movePage(page.id, state.pages[pageNumber - 2].id)}><ArrowUp size={15} /></button>
          <button className="icon-btn small" aria-label="Move page down" title="Move page down" disabled={pageNumber >= state.pages.length} onClick={() => movePage(page.id, state.pages[pageNumber].id)}><ArrowDown size={15} /></button>
        </div><div className="visual-pages">{state.pages.map((item, index) => <PageThumb key={item.id} source={source} page={item} index={index} active={item.id === page.id} onClick={() => choosePage(item.id)} isOver={overPage === item.id} dragStart={event => { pageDrag.current = item.id; event.dataTransfer.setData('application/x-fileform-page', item.id); event.dataTransfer.effectAllowed = 'move' }} dragOver={event => { if (pageDrag.current && pageDrag.current !== item.id) { event.preventDefault(); setOverPage(item.id) } }} drop={event => { event.preventDefault(); if (pageDrag.current) movePage(pageDrag.current, item.id); pageDrag.current = ''; setOverPage('') }} onDragEnd={() => { pageDrag.current = ''; setOverPage('') }} />)}</div></>}
      </aside>
      <div className="visual-center">
        <div className="visual-toolbar">
          <div className="segment" aria-label="Canvas tools">{[['select', 'Select', MousePointer2], ['hand', 'Pan', Hand], ['drawing', 'Draw', PenLine], ['signature', 'Draw signature', Signature]].map(([key, label, Icon]) => <button type="button" className={tool === key ? 'active' : ''} aria-pressed={tool === key} key={key} onClick={() => { setTool(key); if (key !== 'select') setSelection([]) }} title={label} aria-label={label}><Icon size={16} /><span>{label}</span></button>)}</div>
          <div className="visual-view-tools">
            <button className="icon-btn small" title="Grid overlay" aria-label="Grid overlay" aria-pressed={grid} onClick={() => setGrid(!grid)}><Grid3X3 size={16} /></button>
            <button className="icon-btn small" title="Rulers" aria-label="Rulers" aria-pressed={rulers} onClick={() => setRulers(!rulers)}><Ruler size={16} /></button>
            <details className="visual-snap"><summary><Scan size={15} /> Snap</summary><div><ControlCheck label="Snap to grid" checked={snapGrid} onChange={value => { setSnapGrid(value); if (value) setGrid(true) }} /><ControlCheck label="Snap to page and layers" checked={snapObjects} onChange={setSnapObjects} /></div></details>
          </div>
        </div>
        <VisualCanvas page={page} pageNumber={pageNumber} background={shownBackground} assets={assets.current} selection={selection} sourceType={source.type} onSelect={selectCanvas} onUpdate={updateLayers} onDraw={values => append(makeLayer('drawing', page, values))} onEdit={edit} onContext={openContext} view={view} onView={setView} onFileDrop={(files, point) => { const file = files.find(item => item.type.startsWith('image/')); if (file && !pending) addAsset(file, 'image', '', point) }} tool={tool} grid={grid} rulers={rulers} snapGrid={snapGrid} snapObjects={snapObjects} viewportRef={viewport} />
        <div className="visual-canvas-foot"><span>{isPdf ? 'Page ' + pageNumber + ' of ' + state.pages.length + ' · ' : ''}{round(page.width)} × {round(page.height)} {isPdf ? 'pt' : 'px'}</span><div className="zoom-tools"><button className="icon-btn small" title="Zoom out" aria-label="Zoom out" onClick={() => setView(value => ({ ...value, zoom: clamp(zoomLevel() / 1.25, .15, 12) }))}><Minus size={15} /></button><button className="button small" aria-label="Fit to screen" onClick={() => setView(fitView)}>Fit</button><button className="button small" aria-label="Actual size 1:1" aria-pressed={view.zoom === 'actual'} onClick={() => setView({ zoom: 'actual', panX: 0, panY: 0 })}>1:1</button><button className="icon-btn small" title="Zoom in" aria-label="Zoom in" onClick={() => setView(value => ({ ...value, zoom: clamp(zoomLevel() * 1.25, .15, 12) }))}><Plus size={15} /></button><button className="icon-btn small" aria-label="Fullscreen editing" title="Fullscreen editing" onClick={() => { const request = document.fullscreenElement ? document.exitFullscreen() : viewport.current?.closest('.visual-center')?.requestFullscreen(); request?.catch(() => setError('Fullscreen is unavailable on this device.')) }}><Maximize size={15} /></button></div><button className="text-action visual-shortcut" onClick={() => setShortcuts(true)}>Shortcuts</button></div>
      </div>
      <LayerInspector page={page} selection={selection} onSelect={selectId} onPatch={patchLayer} onReorder={reorderLayer} onAction={action} onMenu={bounds => openContext({ id: null, x: bounds.left, y: bounds.bottom + 5 })} onApply={() => setApply(true)} hasPdf={isPdf && state.pages.length > 1} edit={edit} />
    </div>}
    <input hidden type="file" ref={uploadLayer} accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif" aria-label="Add layer image" onChange={readLayerInput} />
    <span className="sr-only" role="status">{pending || notice}</span>
    {context && <div className="visual-context" role="menu" aria-label="Layer actions" style={{ left: context.x, top: context.y }} onKeyDown={event => {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
      event.preventDefault(); event.stopPropagation()
      const options = [...event.currentTarget.querySelectorAll('button:not(:disabled)')]
      const index = options.indexOf(document.activeElement)
      options[(index + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length]?.focus()
    }}>{contextual.map(([id, label, keys]) => <button role="menuitem" type="button" disabled={!actionsEnabled(id)} key={id} onClick={() => action(id)}>{label}{keys && <kbd>{keys.replace('Ctrl', commandKey)}</kbd>}</button>)}</div>}
    {editing && <TextDialog layer={editing} key={editing.id} onSave={saveText} onClose={() => setEditId('')} />}
    {apply && <ApplyDialog pages={state.pages} current={page.id} onApply={applyPages} onClose={() => setApply(false)} />}
    {replace && <Dialog title="Replace the current document?" onClose={() => setReplace(null)}><p>Export the current document before opening another file if you want to keep its edits.</p><div className="dialog-actions"><button className="button" onClick={() => setReplace(null)}>Cancel</button><button className="button primary" onClick={() => openFile(replace)}>Replace document</button></div></Dialog>}
    {shortcuts && <Dialog title="Canvas shortcuts" onClose={() => setShortcuts(false)}><dl className="visual-shortcuts">{[['Copy, paste, cut', commandKey + ' + C / V / X'], ['Undo', commandKey + ' + Z'], ['Redo', commandKey + ' + Shift + Z'], ['Duplicate', commandKey + ' + D'], ['Select all', commandKey + ' + A'], ['Delete', 'Delete'], ['Pan canvas', 'Space + drag'], ['Move by 1 or 10 units', 'Arrows / Shift + arrows'], ['Resize proportionally', 'Shift + drag handle']].map(([label, key]) => <div key={label}><dt>{label}</dt><dd><kbd>{key}</kbd></dd></div>)}</dl></Dialog>}
  </main>
}
