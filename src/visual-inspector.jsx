import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Circle, Copy, Eye, EyeOff, FileText, GripVertical, Image, Layers3, Lock, MoreHorizontal, QrCode, Slash, Trash2, Type, Unlock } from 'lucide-react'
import { Alert, Check as ControlCheck, Dialog, Field, Numeric, Select, Slider } from './ui.jsx'
import { blendModes, clamp, fontOptions, labelByKind, round, textKinds } from './visual-model.js'
import { sourcePdfAt } from './visual-source.js'

const icons = { text: Type, watermark: Type, signature: Type, 'page-number': FileText, logo: Image, image: Image, qr: QrCode, barcode: QrCode, circle: Circle, arrow: Slash, line: Slash, drawing: Slash }

export function LayerInspector({ page, selection, onSelect, onPatch, onReorder, onAction, onMenu, hasPdf, onApply, edit }) {
  const [dragOver, setDragOver] = useState('')
  const dragged = useRef('')
  const picked = page.layers.filter(layer => selection.includes(layer.id))
  const element = picked.length === 1 ? picked[0] : null
  return <aside className="visual-inspector" aria-label="Layer inspector">
    <div className="visual-panel-head"><Layers3 size={16} /><strong>Layers</strong><span>{page.layers.length}</span></div>
    <div className="visual-layer-actions">
      <button className="icon-btn small" title="Bring forward" aria-label="Bring forward" disabled={!selection.length} onClick={() => onAction('forward')}><ArrowUp size={16} /></button>
      <button className="icon-btn small" title="Send backward" aria-label="Send backward" disabled={!selection.length} onClick={() => onAction('backward')}><ArrowDown size={16} /></button>
      <button className="icon-btn small" title="Duplicate selection" aria-label="Duplicate selection" disabled={!selection.length} onClick={() => onAction('duplicate')}><Copy size={15} /></button>
      <button className="icon-btn small" title="Delete selection" aria-label="Delete selection" disabled={!selection.length || picked.every(item => item.locked)} onClick={() => onAction('delete')}><Trash2 size={15} /></button>
      <button className="icon-btn small" title="More layer actions" aria-label="More layer actions" disabled={!selection.length} onClick={event => onMenu(event.currentTarget.getBoundingClientRect())}><MoreHorizontal size={18} /></button>
      <button className="text-action" disabled={picked.length < 2 && !picked.some(item => item.group)} onClick={() => onAction(picked.length > 1 && !picked.every(item => item.group && item.group === picked[0].group) ? 'group' : 'ungroup')}>{picked.length > 1 && !picked.every(item => item.group && item.group === picked[0].group) ? 'Group' : 'Ungroup'}</button>
    </div>
    {page.layers.length ? <div className="visual-layer-list" aria-label="Layer order">{[...page.layers].reverse().map(layer => {
      const Icon = icons[layer.kind] || Layers3
      return <div className={'visual-layer-row' + (selection.includes(layer.id) ? ' current' : '') + (dragOver === layer.id ? ' drop-target' : '')} key={layer.id} draggable={!layer.locked} onDragStart={event => { dragged.current = layer.id; event.dataTransfer.setData('application/x-fileform-layer', layer.id); event.dataTransfer.effectAllowed = 'move' }} onDragOver={event => { if (dragged.current && dragged.current !== layer.id) { event.preventDefault(); setDragOver(layer.id) } }} onDragEnd={() => { dragged.current = ''; setDragOver('') }} onDrop={event => { event.preventDefault(); if (dragged.current && layer.id !== dragged.current) onReorder(dragged.current, layer.id); dragged.current = ''; setDragOver('') }}>
        <GripVertical size={13} className="visual-grip" aria-hidden="true" /><label className="visual-touch-select"><input type="checkbox" checked={selection.includes(layer.id)} aria-label={'Select ' + layer.name + ' in layer group'} onChange={() => onSelect(layer.id, true)} /></label><button className="visual-layer-name" type="button" title={layer.name} aria-pressed={selection.includes(layer.id)} onClick={event => onSelect(layer.id, event.shiftKey)} onDoubleClick={() => !layer.locked && edit(layer.id)}><Icon size={14} /><span>{layer.name}</span>{layer.group && <span className="visual-group-dot" title="Grouped layer" />}</button>
        <button className="icon-btn small" aria-label={(layer.hidden ? 'Show ' : 'Hide ') + layer.name} title={layer.hidden ? 'Show layer' : 'Hide layer'} onClick={() => onPatch(layer.id, { hidden: !layer.hidden })}>{layer.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
        <button className="icon-btn small" aria-label={(layer.locked ? 'Unlock ' : 'Lock ') + layer.name} title={layer.locked ? 'Unlock layer' : 'Lock layer'} onClick={() => onPatch(layer.id, { locked: !layer.locked })}>{layer.locked ? <Lock size={14} /> : <Unlock size={14} />}</button>
      </div>
    })}</div> : <div className="visual-panel-empty">Add an element to create the first layer.</div>}
    <div className="visual-panel-head property-head"><strong>{element ? 'Properties' : picked.length ? picked.length + ' layers selected' : 'Properties'}</strong>{picked.length > 0 && hasPdf && <button className="text-action" onClick={onApply}>Apply to pages</button>}</div>
    {!picked.length ? <div className="visual-panel-empty">Select a layer on the canvas or in the list.</div> : element ? <ElementProperties key={element.id} layer={element} onPatch={onPatch} edit={edit} /> : <div className="visual-properties"><div className="input-grid"><button className="button small" onClick={() => onAction('align-center')}>Center horizontally</button><button className="button small" onClick={() => onAction('align-middle')}>Center vertically</button></div><button className="button small" onClick={() => onAction('align-left')}>Align left</button></div>}
  </aside>
}
function ElementProperties({ layer, onPatch, edit }) {
  const number = (key, min, max) => (value) => { if (value !== '' && Number.isFinite(+value)) onPatch(layer.id, { [key]: round(clamp(+value, min, max)) }, key) }
  const patch = (key, value) => onPatch(layer.id, { [key]: value }, key)
  return <fieldset className="visual-properties" disabled={layer.locked}>
    {layer.locked && <p className="muted"><Lock size={13} /> Unlock this layer to make changes.</p>}
    <Field label="Layer name"><input value={layer.name} maxLength={80} onChange={event => patch('name', event.target.value)} /></Field>
    {textKinds.has(layer.kind) && <><Field label={layer.kind === 'page-number' ? 'Page number text' : 'Layer text'}><textarea value={layer.text} onChange={event => patch('text', event.target.value)} maxLength={1000} rows={2} placeholder={layer.kind === 'page-number' ? 'Automatic page number' : undefined} /></Field><div className="input-grid"><Field label="Font"><Select label="Font" value={layer.font} options={fontOptions} onChange={font => patch('font', font)} /></Field><Numeric label="Font size" min={1} max={4096} unit="px" value={layer.fontSize} onChange={number('fontSize', 1, 4096)} /></div><Field label="Text alignment"><Select label="Text alignment" value={layer.align} options={[['left', 'Left'], ['center', 'Center'], ['right', 'Right']]} onChange={align => patch('align', align)} /></Field></>}
    {['image', 'logo', 'qr', 'barcode'].includes(layer.kind) && <button className="button small" onClick={() => edit(layer.id)}>{['qr', 'barcode'].includes(layer.kind) ? 'Edit code' : 'Replace image'}</button>}
    <div className="input-grid"><Numeric label="Center X" unit="px" min={-8192} max={16384} value={round(layer.x)} onChange={number('x', -8192, 16384)} /><Numeric label="Center Y" unit="px" min={-8192} max={16384} value={round(layer.y)} onChange={number('y', -8192, 16384)} /><Numeric label="Width" unit="px" min={2} max={8192} value={round(layer.w)} onChange={number('w', 2, 8192)} /><Numeric label="Height" unit="px" min={2} max={8192} value={round(layer.h)} onChange={number('h', 2, 8192)} /></div>
    <Numeric label="Rotation" min={-360} max={360} unit="°" value={round(layer.angle)} onChange={number('angle', -360, 360)} />
    <Slider label="Layer opacity" value={Math.round(layer.opacity * 100)} onChange={opacity => patch('opacity', opacity / 100)} />
    <Field label="Blend mode"><Select label="Blend mode" value={layer.blend} options={blendModes} onChange={mode => patch('blend', mode)} /></Field>
    {!['image', 'logo', 'qr', 'barcode'].includes(layer.kind) && <div className="visual-colors">{!['line', 'arrow', 'drawing', 'check'].includes(layer.kind) && <Color label="Fill color" value={layer.fill} onChange={fill => patch('fill', fill)} />}
      {textKinds.has(layer.kind) ? <><ControlCheck label="Text background" checked={!!layer.textBackground} onChange={checked => patch('textBackground', checked ? '#ffffff' : '')} />{!!layer.textBackground && <Color label="Text background color" value={layer.textBackground} onChange={value => patch('textBackground', value)} />}</> : <>
        {!['rectangle', 'circle', 'star', 'highlight'].includes(layer.kind) || layer.stroke ? <><Color label="Stroke color" value={layer.stroke || layer.fill} onChange={stroke => patch('stroke', stroke)} /><Numeric label="Stroke width" min={.1} max={100} unit="px" step={.5} value={round(layer.strokeWidth)} onChange={number('strokeWidth', .1, 100)} /></> : null}
        {['rectangle', 'circle', 'star', 'highlight'].includes(layer.kind) && <ControlCheck label="Outline" checked={!!layer.stroke} onChange={checked => patch('stroke', checked ? '#101932' : '')} />}
      </>}
    </div>}
  </fieldset>
}
function Color({ label, value, onChange }) {
  return <Field label={label}><span className="color-input"><input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#3553e7'} onChange={event => onChange(event.target.value)} /><span>{value.toUpperCase()}</span></span></Field>
}
export function PageThumb({ source, page, index, active, onClick, dragStart, dragOver, drop, onDragEnd, isOver }) {
  const [url, setUrl] = useState('')
  const container = useRef()
  useEffect(() => {
    if (!container.current) return
    let disposed = false
    const controller = new AbortController()
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      sourcePdfAt(source, page, 130, controller.signal).then(canvas => { if (!disposed) setUrl(canvas.toDataURL('image/png')) }).catch(() => { })
    }, { rootMargin: '80px' })
    observer.observe(container.current)
    return () => { disposed = true; controller.abort(); observer.disconnect() }
  }, [source.file, page.sourceIndex, page.turn])
  return <button type="button" ref={container} className={'visual-thumb' + (active ? ' current' : '') + (isOver ? ' drop-target' : '')} onClick={onClick} aria-pressed={active} aria-description={page.layers.length ? page.layers.length + ' layers' : undefined} draggable onDragStart={dragStart} onDragOver={dragOver} onDrop={drop} onDragEnd={onDragEnd}>
    {url ? <img alt="" src={url} /> : <span className="visual-thumb-placeholder"><FileText size={23} /></span>}<span>Page {index + 1}{page.layers.length > 0 && <b aria-hidden="true" title={page.layers.length + ' layers'}>{page.layers.length}</b>}</span>
  </button>
}
export function ApplyDialog({ pages, current, onApply, onClose }) {
  const others = pages.filter(page => page.id !== current)
  const [selected, setSelected] = useState(others.map(page => page.id))
  return <Dialog title="Apply layers to pages" onClose={onClose}><p>Place copies at the same relative positions on the selected pages. Previously copied layers are updated in place.</p><ControlCheck label="Select all other pages" checked={selected.length === others.length} onChange={all => setSelected(all ? others.map(page => page.id) : [])} /><div className="visual-page-options">{pages.map((page, index) => page.id !== current && <ControlCheck key={page.id} label={'Page ' + (index + 1)} checked={selected.includes(page.id)} onChange={enabled => setSelected(prev => enabled ? [...prev, page.id] : prev.filter(id => id !== page.id))} />)}</div><div className="dialog-actions"><button className="button" onClick={onClose}>Cancel</button><button className="button primary" disabled={!selected.length} onClick={() => onApply(selected)}>Apply layers</button></div></Dialog>
}
export function TextDialog({ layer, onSave, onClose }) {
  const [value, setValue] = useState(layer.text)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true); setError('')
    try { await onSave(value) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const symbol = ['qr', 'barcode'].includes(layer.kind)
  return <Dialog title={'Edit ' + labelByKind[layer.kind].toLowerCase()} onClose={onClose}><form className="visual-form" onSubmit={submit}><Field label={symbol ? 'Code content' : 'Text'}>{symbol ? <input value={value} onChange={event => setValue(event.target.value)} required maxLength={layer.kind === 'barcode' ? 80 : 1800} /> : <textarea value={value} onChange={event => setValue(event.target.value)} maxLength={1000} rows={4} />}</Field>{error && <Alert>{error}</Alert>}<div className="dialog-actions"><button type="button" className="button" onClick={onClose}>Cancel</button><button className="button primary" disabled={busy}>{symbol ? 'Update code' : 'Save text'}</button></div></form></Dialog>
}
