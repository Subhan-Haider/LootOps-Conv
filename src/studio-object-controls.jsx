import { useRef, useState } from 'react'
import { ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpToLine, Copy, Crop, Eye, EyeOff, FlipHorizontal2, FlipVertical2, GripVertical, Image, Layers3, Lock, RotateCw, SlidersHorizontal, Trash2, Unlock, X } from 'lucide-react'
import { Check, Field, Numeric, Slider } from './ui.jsx'
import { clamp, imageKinds, round, textKinds } from './visual-model.js'
import './studio-object-controls.css'

const orderActions = [
  ['forward', 'Bring forward', ArrowUp],
  ['backward', 'Send backward', ArrowDown],
  ['front', 'Bring to front', ArrowUpToLine],
  ['back', 'Send to back', ArrowDownToLine]
]
const fullCrop = { x: 0, y: 0, w: 1, h: 1 }

function ObjectButton({ label, icon: Icon, onClick, disabled }) {
  return <button className="icon-btn small" type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}><Icon size={16} aria-hidden="true" /></button>
}

function CropControls({ layer, onCrop, onClose }) {
  const { x, y, w, h } = layer.crop || fullCrop
  const left = Math.round(x * 100), top = Math.round(y * 100)
  const right = Math.round((1 - x - w) * 100), bottom = Math.round((1 - y - h) * 100)
  const edges = [
    ['Left', left, 99 - right, value => ({ x: value / 100, y, w: 1 - (value + right) / 100, h })],
    ['Top', top, 99 - bottom, value => ({ x, y: value / 100, w, h: 1 - (value + bottom) / 100 })],
    ['Right', right, 99 - left, value => ({ x, y, w: 1 - x - value / 100, h })],
    ['Bottom', bottom, 99 - top, value => ({ x, y, w, h: 1 - y - value / 100 })]
  ]
  return <section className="studio-object-crop" aria-label="Image crop">
    <div className="studio-object-crop-heading"><strong>Crop image</strong><ObjectButton label="Close crop controls" icon={X} onClick={onClose} /></div>
    <div className="input-grid">{edges.map(([name, value, max, patch]) => <Numeric key={name} label={'Crop ' + name.toLowerCase()} value={value} max={max} unit="%" onChange={next => { if (next !== '' && Number.isFinite(+next)) onCrop(patch(clamp(+next, 0, max))) }} />)}</div>
    <div className="studio-object-crop-actions">
      <button type="button" className="button small" onClick={() => onCrop(null)}>Reset crop</button>
      <button type="button" className="button primary small" onClick={onClose}>Done</button>
    </div>
  </section>
}

export function StudioObjectToolbar({ picked, onAction, onPatch, onCrop, cropLayer, onCloseCrop }) {
  const [menu, setMenu] = useState('')
  if (!picked.length) return null
  const movable = picked.filter(layer => !layer.locked)
  const locked = !movable.length
  const canCrop = picked.length === 1 && !locked && imageKinds.has(picked[0].kind)
  const opacity = Math.round((movable[0]?.opacity ?? 1) * 100)
  const toggle = name => setMenu(current => current === name ? '' : name)

  return <div className="studio-object-tools" onKeyDown={event => {
    if (event.key !== 'Escape' || (!menu && !cropLayer)) return
    event.stopPropagation()
    setMenu('')
    onCloseCrop()
  }}>
    <div className="studio-object-toolbar" role="group" aria-label="Selected object actions">
      <ObjectButton label="Duplicate selection" icon={Copy} onClick={() => onAction('duplicate')} />
      <ObjectButton label="Delete selection" icon={Trash2} onClick={() => onAction('delete')} disabled={locked} />
      <ObjectButton label="Rotate selection 90 degrees" icon={RotateCw} onClick={() => onAction('rotate')} disabled={locked} />
      <ObjectButton label="Flip horizontally" icon={FlipHorizontal2} onClick={() => onAction('flipX')} disabled={locked} />
      <ObjectButton label="Flip vertically" icon={FlipVertical2} onClick={() => onAction('flipY')} disabled={locked} />
      <ObjectButton label={locked ? 'Unlock selection' : 'Lock selection'} icon={locked ? Lock : Unlock} onClick={() => onAction('lock')} />
      <button className="icon-btn small" type="button" title="Selection opacity" aria-label="Selection opacity" aria-expanded={menu === 'opacity'} disabled={locked} onClick={() => { onCloseCrop(); toggle('opacity') }}><SlidersHorizontal size={16} aria-hidden="true" /></button>
      <button className="icon-btn small" type="button" title="Crop image" aria-label="Crop image" aria-expanded={!!cropLayer} disabled={!canCrop} onClick={() => { setMenu(''); if (cropLayer) onCloseCrop(); else onAction('crop') }}><Crop size={16} aria-hidden="true" /></button>
      <button className="icon-btn small" type="button" title="Layer order" aria-label="Layer order" aria-expanded={menu === 'order'} disabled={locked} onClick={() => { onCloseCrop(); toggle('order') }}><Layers3 size={16} aria-hidden="true" /></button>
    </div>
    {menu === 'opacity' && !locked && <div className="studio-object-popover"><Slider label="Object opacity" value={opacity} onChange={value => onPatch({ opacity: value / 100 })} /></div>}
    {menu === 'order' && !locked && <div className="studio-object-popover studio-object-order">
      {orderActions.map(([action, label, Icon]) => <button key={action} type="button" className="button small" onClick={() => { onAction(action); setMenu('') }}><Icon size={15} aria-hidden="true" />{label}</button>)}
    </div>}
    {cropLayer && canCrop && <div className="studio-object-popover"><CropControls layer={cropLayer} onCrop={onCrop} onClose={onCloseCrop} /></div>}
  </div>
}

const geometry = [
  ['x', 'Center X', -16384, 16384, 'px'],
  ['y', 'Center Y', -16384, 16384, 'px'],
  ['w', 'Width', 2, 16384, 'px'],
  ['h', 'Height', 2, 16384, 'px']
]

function StudioLayerProperties({ layer, onPatch }) {
  const [ratio, setRatio] = useState(false)
  const patch = value => onPatch(layer.id, value)
  const colorProperty = ['line', 'arrow', 'drawing', 'check'].includes(layer.kind) ? 'stroke' : 'fill'
  function setNumber(key, value, min, max) {
    if (value === '' || !Number.isFinite(+value)) return
    const next = round(clamp(+value, min, max))
    if (ratio && (key === 'w' || key === 'h')) {
      const scale = clamp(next / layer[key], Math.max(2 / layer.w, 2 / layer.h), Math.min(16384 / layer.w, 16384 / layer.h))
      patch({ w: round(layer.w * scale), h: round(layer.h * scale) })
    } else patch({ [key]: next })
  }

  return <fieldset className="studio-layer-properties" disabled={layer.locked}>
    <legend>Layer properties</legend>
    {layer.locked && <p className="muted">Unlock this layer to edit its properties.</p>}
    <Field label="Layer name"><input value={layer.name} maxLength={80} onChange={event => patch({ name: event.target.value })} /></Field>
    {textKinds.has(layer.kind) && <Field label="Layer text"><textarea value={layer.text || ''} rows={2} maxLength={1000} onChange={event => patch({ text: event.target.value })} /></Field>}
    {!imageKinds.has(layer.kind) && <Field label="Layer color"><input type="color" value={/^#[0-9a-f]{6}$/i.test(layer[colorProperty]) ? layer[colorProperty] : '#172724'} onChange={event => patch({ [colorProperty]: event.target.value })} /></Field>}
    <div className="input-grid">{geometry.map(([key, label, min, max, unit]) => <Numeric key={key} label={label} value={round(layer[key])} min={min} max={max} step={0.01} unit={unit} onChange={value => setNumber(key, value, min, max)} />)}</div>
    <Check label="Keep aspect ratio" checked={ratio} onChange={setRatio} />
    <Numeric label="Layer rotation" value={round(layer.angle || 0)} min={-360} max={360} step={0.01} unit="°" onChange={value => setNumber('angle', value, -360, 360)} />
  </fieldset>
}

export function StudioLayers({ layers, selection, onSelect, onAction, onPatch, onReorder }) {
  const [over, setOver] = useState('')
  const dragged = useRef('')
  const picked = layers.filter(layer => selection.includes(layer.id))
  const current = picked.length === 1 ? picked[0] : null
  const clearDrag = () => { dragged.current = ''; setOver('') }

  return <div className="studio-layers">
    <ul className="studio-layers-list" aria-label="Layers from front to back">
      {[...layers].reverse().map(layer => {
        const selected = selection.includes(layer.id)
        return <li key={layer.id} className={'studio-layer-row' + (selected ? ' studio-layer-selected' : '') + (over === layer.id ? ' studio-layer-drop' : '')}
          draggable={!layer.locked}
          onDragStart={event => { dragged.current = layer.id; event.dataTransfer.setData('application/x-fileform-studio-layer', layer.id); event.dataTransfer.effectAllowed = 'move' }}
          onDragOver={event => { if (dragged.current && dragged.current !== layer.id) { event.preventDefault(); setOver(layer.id) } }}
          onDrop={event => { if (!dragged.current) return; event.preventDefault(); if (dragged.current !== layer.id) onReorder(dragged.current, layer.id); clearDrag() }}
          onDragEnd={clearDrag}>
          <GripVertical className="studio-layer-grip" size={13} aria-hidden="true" />
          <input type="checkbox" checked={selected} aria-label={'Select ' + layer.name + ' in layer group'} onChange={() => onSelect(layer.id, true)} />
          <button type="button" className="studio-layer-name" title={layer.name} aria-pressed={selected} onClick={event => onSelect(layer.id, event.shiftKey || event.ctrlKey || event.metaKey)}>{layer.name}</button>
          <ObjectButton label={(layer.hidden ? 'Show ' : 'Hide ') + layer.name} icon={layer.hidden ? EyeOff : Eye} onClick={() => onPatch(layer.id, { hidden: !layer.hidden })} />
          <ObjectButton label={(layer.locked ? 'Unlock ' : 'Lock ') + layer.name} icon={layer.locked ? Lock : Unlock} onClick={() => onPatch(layer.id, { locked: !layer.locked })} />
        </li>
      })}
      <li className="studio-layer-background"><Image size={15} aria-hidden="true" /><span>Background image</span><Lock size={14} aria-hidden="true" /><span className="sr-only">Locked</span></li>
    </ul>
    {!!picked.length && <div className="studio-layer-controls" role="group" aria-label="Layer management">
      {orderActions.slice(0, 2).map(([action, label, Icon]) => <ObjectButton key={action} label={label + ' in layer order'} icon={Icon} onClick={() => onAction(action, current?.id)} disabled={picked.every(layer => layer.locked)} />)}
      <ObjectButton label="Duplicate layer" icon={Copy} onClick={() => onAction('duplicate', current?.id)} />
      <ObjectButton label="Delete layer" icon={Trash2} onClick={() => onAction('delete', current?.id)} disabled={picked.every(layer => layer.locked)} />
    </div>}
    {current && <StudioLayerProperties key={current.id} layer={current} onPatch={onPatch} />}
  </div>
}
