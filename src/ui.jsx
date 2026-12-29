import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Archive, AudioLines, ArrowDownUp, ArrowRight, ChevronDown, ChevronRight, CircleHelp, File, FileImage, FileText, Film, FolderOpen, FolderPlus, Image, Layers3, LayoutGrid, Menu, Moon, Presentation, Sheet, Sun, Upload, X } from 'lucide-react'
import { categories } from '../shared/catalog.js'
import { externalPages } from '../shared/site-links.js'
import { droppedFiles } from './folder-drop.js'

export const categoryIcons = { image: Image, pdf: FileText, video: Film, audio: AudioLines, document: File, spreadsheet: Sheet, presentation: Presentation, archive: Archive }
const navigation = [['/', 'Convert', ArrowDownUp], ['/studio', 'Image Studio', Image], ['/editor', 'Visual Editor', Layers3], ['/tools', 'All tools', LayoutGrid]]
export function Brand() {
  return <Link to="/" className="brand"><img className="brand-icon" src="/fileform-logo.png" width={33} height={33} alt="" /><span>LootOps <span className="brand-accent">Convert</span></span><span className="sr-only"> home</span></Link>
}
export function Header({ theme, toggleTheme }) {
  const [open, setOpen] = useState(false)
  const menu = useRef(null), trigger = useRef(null)
  useEffect(() => {
    if (!open) return
    menu.current?.querySelector('a')?.focus()
    const dismiss = event => { if (!menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) setOpen(false) }
    const resize = () => { if (!matchMedia('(max-width: 940px)').matches) setOpen(false) }
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('resize', resize)
    return () => { document.removeEventListener('pointerdown', dismiss); window.removeEventListener('resize', resize) }
  }, [open])
  const onKeyDown = event => { if (open && event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
  return <header className="topbar" onKeyDown={onKeyDown}><div className="top-inner"><Brand /><nav ref={menu} aria-label="Primary" id="primary-navigation" className={open ? 'primary-nav mobile-open' : 'primary-nav'}>{navigation.map(([path, title, Icon]) => <NavLink key={path} end={path === '/'} to={path} onClick={() => setOpen(false)}><Icon size={15} />{title}</NavLink>)}<NavLink className="mobile-history" to="/history" onClick={() => setOpen(false)}>History</NavLink><a className="mobile-help" href={externalPages['/help']} onClick={() => setOpen(false)}><CircleHelp size={15} /> Help &amp; support</a></nav><div className="top-actions"><a className="icon-btn help-link" href={externalPages['/help']} title="Help center" aria-label="Help center"><CircleHelp size={18} /></a><button className="icon-btn" onClick={toggleTheme} title={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' mode'} aria-label={'Switch to ' + (theme === 'dark' ? 'light' : 'dark') + ' mode'}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button><Link to="/history" className="button small history-top">History</Link><button className="icon-btn mobile-menu" ref={trigger} aria-label="Toggle menu" aria-controls="primary-navigation" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={21} /> : <Menu size={21} />}</button></div></div></header>
}
export function Footer() {
  return <footer className="foot"><div className="foot-inner"><Brand /><nav aria-label="Footer"><Link to="/formats">Formats</Link><Link to="/api-docs">API</Link><a href={externalPages['/privacy']}>Privacy</a><a href={externalPages['/help']}>Help &amp; support</a><a href={externalPages['/about']}>About</a><Link to="/settings">Settings</Link></nav></div></footer>
}
export function Crumbs({ items }) {
  return <nav className="crumbs" aria-label="Breadcrumb"><Link to="/">Home</Link>{items.map(([label, to]) => <span key={label}><ChevronRight size={13} />{to ? <Link to={to}>{label}</Link> : <span aria-current="page">{label}</span>}</span>)}</nav>
}
export function PageIntro({ title, description, children }) {
  return <div className="page-intro"><div><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</div>
}
export function ToolGrid({ capabilities, items = Object.entries(categories) }) {
  return <div className="tool-grid">{items.map(([key, category]) => {
    const Icon = categoryIcons[key]
    return <Link className="tool-card" key={key} to={'/tools/' + key}><span className={'tool-icon tone-' + key}><Icon size={19} /></span><span className="tool-info"><strong>{category.label}</strong><small>{key === 'pdf' ? 'Merge, split, edit' : Object.keys(capabilities?.[key] || {}).length ? Object.keys(capabilities[key]).slice(0, 3).map(x => x.toUpperCase()).join(', ') : key === 'presentation' ? 'LibreOffice required' : 'View tools'}</small></span><ArrowRight size={16} className="tool-arrow" /></Link>
  })}</div>
}
export function Field({ label, children, hint }) {
  const id = useId(), hintId = hint ? id + '-hint' : undefined
  const built = typeof children === 'function'
  const native = ['input', 'textarea', 'select'].includes(children?.type)
  if (built || native) return <div className="field"><label htmlFor={id}>{label}</label>{built ? children(id) : cloneElement(children, { id, 'aria-describedby': hintId })}{hint && <small id={hintId}>{hint}</small>}</div>
  const Tag = children?.type === Select ? 'div' : 'label'
  return <Tag className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</Tag>
}
export function Select({ label, options, value, onChange, disabled = false }) {
  return <label className="select-wrap"><span className="sr-only">{label}</span><select aria-label={label} value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>{options.map(item => { const [key, name] = Array.isArray(item) ? item : [item, item.toUpperCase()]; return <option key={key} value={key}>{name}</option> })}</select><ChevronDown size={14} aria-hidden="true" /></label>
}
export function Slider({ label, value, min = 0, max = 100, step = 1, onChange, suffix = '%', reset }) {
  return <div className="slider-field"><span className="slider-label"><span>{label}</span><span className="slider-value">{value}{suffix}</span></span><input aria-label={label} type="range" min={min} max={max} step={step} value={value} onChange={event => onChange(+event.target.value)} style={{ '--fill': (value - min) / (max - min) * 100 + '%' }} />{reset !== undefined && value !== reset && <button type="button" className="text-action slider-reset" onClick={() => onChange(reset)}>Reset {label.toLowerCase()}</button>}</div>
}
export function Numeric({ label, value, onChange, min = 0, max, step = 1, unit }) {
  return <Field label={label}>{id => <span className="input-suffix"><input id={id} type="number" min={min} max={max} step={step} value={value ?? ''} onChange={event => onChange(event.target.value)} />{unit && <span>{unit}</span>}</span>}</Field>
}
export function Check({ label, checked, onChange }) {
  return <label className="check"><input type="checkbox" checked={!!checked} onChange={event => onChange(event.target.checked)} /><span>{label}</span></label>
}
export function Section({ title, icon: Icon, initial = false, children, summary, className = '' }) {
  return <details className={'inspector-section ' + className} open={initial || undefined}><summary>{Icon && <Icon size={16} />}<span>{title}</span>{summary && <small>{summary}</small>}<ChevronDown size={15} className="disclosure" /></summary><div className="section-content">{children}</div></details>
}
export function Empty({ icon: Icon = FolderOpen, title, children }) {
  return <div className="empty"><span className="empty-icon"><Icon size={22} /></span><strong>{title}</strong>{children && <p>{children}</p>}</div>
}
export function FileType({ name, category }) {
  const Icon = categoryIcons[category] || File
  return <span title={name} className={'file-type tone-' + category}><Icon size={18} /></span>
}
export function Picker({ onFiles, accept, multiple = true, children, compact = false, current = 0, allowFolders = false }) {
  const input = useRef(null), folder = useRef(null), enter = useRef(0)
  const [drag, setDrag] = useState(false), [reading, setReading] = useState(false)
  const open = () => input.current?.click()
  const openFolder = () => folder.current?.click()
  function choose(event) {
    const files = [...event.target.files]
    onFiles(files); event.target.value = ''
  }
  async function drop(event) {
    event.preventDefault()
    enter.current = 0; setDrag(false)
    setReading(true)
    try { onFiles(await droppedFiles(event.dataTransfer, allowFolders)) }
    finally { setReading(false) }
  }
  return <div className={'dropzone' + (drag ? ' dragging' : '') + (compact ? ' compact' : '')} onDragEnter={event => { event.preventDefault(); if (event.dataTransfer.types.includes('Files')) { enter.current++; setDrag(true) } }} onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'copy' }} onDragLeave={() => { if (--enter.current <= 0) { enter.current = 0; setDrag(false) } }} onDrop={drop}>
    <input hidden tabIndex={-1} type="file" aria-label="Upload files" ref={input} accept={accept} multiple={multiple} onChange={choose} />
    {allowFolders && <input hidden tabIndex={-1} type="file" aria-label="Upload folder" ref={folder} webkitdirectory="" multiple onChange={choose} />}
    {reading ? <span role="status" className="reading-files">Reading dropped files…</span> : children?.(open, drag, openFolder) || <><span className="upload-icon"><Upload size={22} strokeWidth={1.8} /></span><strong>{drag ? 'Drop to add files' : current ? 'Add more files' : 'Drop files here'}</strong><span className="drop-hint">{allowFolders ? 'Add individual files or a folder.' : 'Browse files from your device.'}</span><div className="picker-actions"><button className="button primary" onClick={open}><FolderOpen size={16} />Choose files</button>{allowFolders && <button className="button" onClick={openFolder}><FolderPlus size={16} />Choose folder</button>}</div></>}
  </div>
}
export function Alert({ children, onClose }) {
  return <div role="alert" className="alert"><span>{children}</span>{onClose && <button className="icon-btn small" aria-label="Dismiss message" onClick={onClose}><X size={16} /></button>}</div>
}
export function State({ value }) {
  const labels = { ready: 'Ready', uploading: 'Uploading', queued: 'Queued', processing: 'Processing', done: 'Complete', failed: 'Failed', cancelled: 'Cancelled' }
  return <span className={'state ' + value}><i aria-hidden="true" />{labels[value] || value}</span>
}
export function Dialog({ title, children, onClose }) {
  const ref = useRef(), titleId = useId()
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} aria-labelledby={titleId} className="dialog" onCancel={onClose} onClick={event => { if (event.target === ref.current) onClose() }}><div className="dialog-inner"><div className="dialog-head"><h2 id={titleId}>{title}</h2><button className="icon-btn" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>{children}</div></dialog>
}
