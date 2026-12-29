import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowDownToLine, ArrowLeftRight, ArrowRight, Braces, Check, ChevronLeft, ChevronRight, Clipboard, Code2, FileArchive, FileMinus2, FileOutput, FileSearch, FileStack, FileText, Hash, History, Image, Layers3, LayoutGrid, ListOrdered, LockKeyhole, MapPinned, Minimize2, Moon, RotateCw, Scissors, Search, Stamp, Sun, Trash2 } from 'lucide-react'
import { asBytes, categories, categoryFor, extension, formatLabel, normalize, pdfOperations } from '../shared/catalog.js'
import { externalPages } from '../shared/site-links.js'
import { Alert, categoryIcons, Crumbs, Dialog, Empty, Field, FileType, PageIntro, Select, State, ToolGrid } from './ui.jsx'
import { historyChanged, historyItems, saveFile } from './client.js'
import Converter, { maxBatchFiles, zipMinimumFiles } from './converter.jsx'

const DataTools = lazy(() => import('./data-tools.jsx'))
const faq = [
  ['Where are files processed?', 'Image Studio previews and exports run on your device. File converter formats that require server processing send the required file to the conversion server.'],
  ['How long are files kept?', 'The website deletes the server job as soon as it has retrieved the result. Other completed jobs expire after 15 minutes, with periodic cleanup. Local history stores file names, sizes, and small image previews on this device.'],
  ['Why is a format missing?', 'The format menu depends on the source file and on the engines available on this installation. The Formats page lists available pairs.'],
  ['Why did a video fail to convert to audio?', 'The video must contain an audio stream. Some screen recordings and silent clips have no audio track.'],
  ['Do animated images keep all their frames?', 'Image Studio and the image converter work with a single frame. Convert video to GIF in the Video Converter to create an animation.'],
  ['Can I recover an old download?', 'Conversion History shows recent results and saved image previews. Open the source file again to recreate an output.']
]
const workspaces = [
  ['/studio', 'Image Studio', 'Resize, adjust, and export images.', Image],
  ['/editor', 'Visual Editor', 'Add text, shapes, and signatures to files.', Layers3],
  ['/tools/pdf', 'PDF tools', 'Merge, reorganize, and stamp PDF pages.', FileText],
  ['/batch', 'Batch converter', 'Convert multiple files in one queue.', ArrowLeftRight],
  ['/utilities', 'Text and data utilities', 'Format JSON, encode data, and create QR codes.', Braces],
  ['/sitemap-generator', 'Sitemap Generator', 'Find pages on a website and export sitemap.xml.', MapPinned],
  ['/llms-txt-generator', 'llms.txt Generator', 'Create a Markdown index of public website pages.', FileText]
]
const pdfToolIcons = { merge: FileStack, extract: FileOutput, split: Scissors, remove: FileMinus2, reorder: ListOrdered, rotate: RotateCw, number: Hash, watermark: Stamp, compress: Minimize2 }
const pdfTools = pdfOperations.map(([key, title, description]) => ['/tools/pdf/' + key, title, description, pdfToolIcons[key]])

function DirectoryCards({ items }) {
  return <div className="directory-grid">{items.map(([to, title, description, Icon]) => <Link className="directory-card" key={to} to={to}>
    <span className="directory-icon"><Icon size={22} aria-hidden="true" /></span>
    <span className="directory-copy"><strong>{title}</strong><small>{description}</small></span>
    <ArrowRight size={17} className="directory-arrow" aria-hidden="true" />
  </Link>)}</div>
}

export function Tools({ matrix }) {
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const matches = values => values.join(' ').toLowerCase().includes(term)
  const list = Object.entries(categories).filter(([key, item]) => matches([key, item.label, item.title, item.description, ...Object.keys(matrix[key] || {}), ...Object.values(matrix[key] || {}).flat()]))
  const workspaceResults = workspaces.filter(([, title, description]) => matches([title, description]))
  const pdfResults = term ? pdfTools.filter(([, title, description]) => matches([title, description])) : []
  const count = list.length + workspaceResults.length + pdfResults.length
  return <main className="page subpage tools-page">
    <Crumbs items={[['All tools']]} />
    <header className="tools-intro">
      <div><h1>All tools</h1><p>Convert, edit, and organize your files in one workspace.</p></div>
      <SearchBox label="Search tools" value={query} onChange={setQuery} />
    </header>
    {term && <p className="tool-search-count" role="status">{count} {count === 1 ? 'tool' : 'tools'} found</p>}
    {list.length > 0 && <section className="tool-directory-section" aria-label="File types">
      <div className="section-heading"><h2>File types</h2><Link className="text-action" to="/formats">Supported formats <ArrowRight size={15} /></Link></div>
      <ToolGrid capabilities={matrix} items={list} />
    </section>}
    {workspaceResults.length > 0 && <section className="tool-directory-section" aria-label="Dedicated workspaces">
      <div className="section-heading"><h2>Dedicated workspaces</h2></div>
      <DirectoryCards items={workspaceResults} />
    </section>}
    {pdfResults.length > 0 && <section className="tool-directory-section" aria-label="PDF page tools"><div className="section-heading"><h2>PDF page tools</h2></div><DirectoryCards items={pdfResults} /></section>}
    {!count && <div className="tool-search-empty"><Empty icon={Search} title="No matching tools">Try a file extension or a tool name.</Empty><button className="button" onClick={() => setQuery('')}>Clear search</button></div>}
  </main>
}
export function Batch({ matrix }) {
  return <main className="page subpage batch-page">
    <Crumbs items={[['All tools', '/tools'], ['Batch converter']]} />
    <header className="batch-intro">
      <div><h1>Batch converter</h1><p>Convert multiple files at once with shared or individual output formats.</p></div>
      <Link className="button" to="/formats">Supported formats <ArrowRight size={16} /></Link>
    </header>
    <div className="batch-layout">
      <Converter matrix={matrix} batchMode />
      <aside className="batch-sidebar" aria-label="Batch information">
        <section className="batch-info-card">
          <h2>Batch limits</h2>
          <dl className="batch-limits">
            <div><dt>Files per queue</dt><dd>{maxBatchFiles}</dd></div>
            <div><dt>Maximum file size</dt><dd>40 MB</dd></div>
          </dl>
        </section>
        <section className="batch-info-card">
          <h2>Download options</h2>
          <div className="batch-download-option"><span className="batch-info-icon"><ArrowDownToLine size={19} /></span><div><strong>Individual files</strong><small>Download 1–{zipMinimumFiles - 1} results separately or together.</small></div></div>
          <div className="batch-download-option"><span className="batch-info-icon"><FileArchive size={19} /></span><div><strong>ZIP archive</strong><small>Bundle {zipMinimumFiles} or more completed files.</small></div></div>
          <Link className="batch-history-link" to="/history"><History size={17} /> Conversion history <ArrowRight size={15} /></Link>
        </section>
      </aside>
    </div>
  </main>
}
export function Category({ matrix, kind, operation, from, to }) {
  const item = categories[kind]
  const entry = pdfOperations.find(row => row[0] === operation)
  const title = entry?.[1] || (from ? formatLabel(from) + ' to ' + formatLabel(to) : item.title)
  const desc = entry?.[2] || (from ? 'Convert ' + formatLabel(from) + ' files to ' + formatLabel(to) + '. Choose your files to start.' : item.description)
  const links = Object.entries(matrix[kind] || {}).flatMap(([f, list]) => list.filter(t => t !== f).map(t => [f, t])).slice(0, 8)
  return <main className="page subpage category-page"><Crumbs items={[['All tools', '/tools'], ...(entry || from ? [[item.title, '/tools/' + kind]] : []), [title]]} /><PageIntro title={title} description={desc}>{kind === 'image' && <Link className="button" to="/studio"><Image size={16} /> Open Image Studio</Link>}{kind === 'pdf' && !operation && !from && <Link className="button primary" to="/editor?type=pdf"><Layers3 size={16} /> Open PDF Visual Editor</Link>}</PageIntro>
    {kind === 'pdf' && !operation && !from ? <section className="tool-directory-section" aria-label="PDF page tools"><div className="section-heading"><h2>PDF page tools</h2></div><DirectoryCards items={pdfTools} /></section> : Object.keys(matrix[kind] || {}).length ? <div className="category-layout"><Converter matrix={matrix} category={kind} operation={operation} from={from} to={to} /><aside className="context-panel"><h2>{operation ? 'PDF workspace' : 'Available formats'}</h2>{operation ? <><p>Files are processed in a private job and removed after the result is retrieved.</p><Link className="text-action" to="/tools/pdf">More PDF tools <ArrowRight size={15} /></Link></> : <><p>Choose an input format to see compatible outputs.</p><div className="format-pills">{Object.keys(matrix[kind]).map(x => <span key={x}>{formatLabel(x)}</span>)}</div><Link className="text-action" to="/formats">View format catalog <ArrowRight size={15} /></Link></>}</aside></div> : <Empty icon={LockKeyhole} title="Conversion engine unavailable">Install LibreOffice and restart LootOps Convert to enable presentation conversion.</Empty>}
    {!operation && links.length > 0 && <section className="related"><h2>Common conversions</h2><div className="related-links">{links.map(([f, t]) => <Link key={f + t} to={'/' + f + '-to-' + t}>{formatLabel(f)} <ArrowRight size={13} /> {formatLabel(t)}</Link>)}</div></section>}
  </main>
}
function SearchBox({ label, value, onChange }) {
  return <label className="search-box"><Search size={17} /><input type="search" aria-label={label} placeholder={label} value={value} onChange={event => onChange(event.target.value)} /></label>
}
export function Formats({ matrix }) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('all')
  const term = normalize(query.trim().replace(/^\./, ''))
  const groups = Object.entries(categories).map(([key, category]) => ({
    key,
    label: category.label,
    Icon: categoryIcons[key],
    inputs: Object.entries(matrix[key] || {}).filter(([, outputs]) => outputs.length).sort(([a], [b]) => a.localeCompare(b))
  })).filter(group => group.inputs.length)
  const total = groups.reduce((count, group) => count + group.inputs.length, 0)
  const filters = [{ key: 'all', label: 'All formats', Icon: LayoutGrid, count: total }, ...groups.map(group => ({ ...group, count: group.inputs.length }))]
  const selected = filters.find(filter => filter.key === tab) || filters[0]
  const results = groups.filter(group => selected.key === 'all' || group.key === selected.key).map(group => ({
    ...group, inputs: group.inputs.filter(([ext, outputs]) => !term || group.label.toLowerCase().includes(term) || [ext, ...outputs].some(format => format.includes(term)))
  })).filter(group => group.inputs.length)
  const resultCount = results.reduce((count, group) => count + group.inputs.length, 0)
  return <main className="page subpage formats-page">
    <Crumbs items={[['Supported formats']]} />
    <div className="formats-intro">
      <div>
        <h1>Supported formats</h1>
        <p>Explore compatible file types and choose an output to start converting.</p>
      </div>
      <SearchBox label="Search formats" value={query} onChange={setQuery} />
    </div>
    <div className="formats-layout">
      <aside className="formats-sidebar">
        <h2>Categories</h2>
        <div className="formats-filters" role="group" aria-label="Filter by category">
          {filters.map(({ key, label, Icon, count }) => <button key={key} type="button" aria-pressed={selected.key === key} onClick={() => setTab(key)}>
            <Icon size={17} aria-hidden="true" /><span>{label}</span><small>{count}</small>
          </button>)}
        </div>
      </aside>
      <div className="formats-results">
        <div className="formats-results-heading">
          <h2>{selected.label}</h2>
          <span role="status">{resultCount} {resultCount === 1 ? 'input format' : 'input formats'}</span>
        </div>
        {results.length ? results.map(({ key, label, Icon, inputs }) => <section className="format-group" key={key} aria-label={label}>
          <div className="format-group-heading">
            <span className={'format-group-icon tone-' + key}><Icon size={19} aria-hidden="true" /></span>
            <h3>{label}</h3>
            <Link className="text-action" to={'/tools/' + key}>Open {key === 'pdf' ? 'tools' : 'converter'} <ArrowRight size={15} /></Link>
          </div>
          <div className="format-list">
            {inputs.map(([ext, outputs]) => <article className="format-catalog-row" key={ext}>
              <div className="format-origin"><span className={'format-origin-icon tone-' + key}><Icon size={17} aria-hidden="true" /></span><strong>{formatLabel(ext)}</strong></div>
              <ArrowRight size={16} className="format-catalog-arrow" aria-hidden="true" />
              <div className="format-destinations" role="group" aria-label={'Available outputs for ' + formatLabel(ext)}>
                {outputs.map(out => out !== ext ? <Link key={out} className={term && out.includes(term) ? 'format-match' : ''} to={'/' + ext + '-to-' + out} aria-label={formatLabel(ext) + ' to ' + formatLabel(out)}>{formatLabel(out)}</Link> : <span key={out} title="Same format">{formatLabel(out)}</span>)}
              </div>
            </article>)}
          </div>
        </section>) : <Empty icon={Search} title="No matching formats">Try another format or category.</Empty>}
      </div>
    </div>
  </main>
}
export function HistoryPage() {
  const [items, setItems] = useState(historyItems)
  const [query, setQuery] = useState('')
  const [clear, setClear] = useState(false)
  const [page, setPage] = useState(1)
  const [preview, setPreview] = useState(null)
  useEffect(() => {
    const refresh = () => setItems(historyItems())
    window.addEventListener(historyChanged, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(historyChanged, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])
  const pageSize = 12
  const rows = items.filter(item => (item.source + ' ' + item.filename).toLowerCase().includes(query.trim().toLowerCase()))
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pageCount)
  const start = (current - 1) * pageSize
  const visible = rows.slice(start, start + pageSize)
  return <main className="page subpage history-page">
    <Crumbs items={[['History']]} />
    <header className="history-intro">
      <div><h1>Conversion history</h1><p>Browse your recent file exports from this browser.</p></div>
      <button className="button history-clear" onClick={() => setClear(true)} disabled={!items.length}><Trash2 size={16} /> Clear history</button>
    </header>
    <section className="history-panel" aria-label="Recent conversions">
      <div className="history-toolbar">
        <div className="history-toolbar-title"><h2>Recent conversions</h2><span>{items.length}</span></div>
        <SearchBox label="Search history" value={query} onChange={value => { setQuery(value); setPage(1) }} />
      </div>
      {visible.length ? <div className="history-list">
        <table className="history-table">
          <thead><tr><th scope="col">Output file</th><th scope="col">Conversion</th><th scope="col">Size</th><th scope="col">Converted</th></tr></thead>
          <tbody>{visible.map(row => {
            const from = extension(row.source || '')
            const to = extension(row.filename || '')
            const timestamp = new Date(row.time)
            const validDate = Number.isFinite(timestamp.getTime())
            const category = categoryFor(to) || Object.keys(categories).find(key => categories[key].outputs.includes(to))
            return <tr key={row.id}>
              <td className="history-file"><div className="history-file-info"><HistoryThumbnail row={row} category={category} onPreview={setPreview} /><div><strong title={row.filename}>{row.filename}</strong><small title={row.source}>{row.source}</small></div></div></td>
              <td className="history-conversion"><div className="history-format-pair"><span>{formatLabel(from)}</span><ArrowRight size={14} aria-hidden="true" /><span>{formatLabel(to)}</span></div></td>
              <td className="history-size">{asBytes(row.bytes)}</td>
              <td className="history-date">{validDate ? <time dateTime={timestamp.toISOString()}><span>{timestamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span><small>{timestamp.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</small></time> : <span>Unknown date</span>}</td>
            </tr>
          })}</tbody>
        </table>
        <div className="history-pagination"><span role="status">Showing {start + 1}–{Math.min(start + pageSize, rows.length)} of {rows.length}</span>
          <nav aria-label="History pagination">
            <button type="button" className="button" aria-label="Previous page" disabled={current === 1} onClick={() => setPage(current - 1)}><ChevronLeft size={16} /></button>
            <span>Page {current} of {pageCount}</span>
            <button type="button" className="button" aria-label="Next page" disabled={current === pageCount} onClick={() => setPage(current + 1)}><ChevronRight size={16} /></button>
          </nav>
        </div>
      </div> : <div className="history-empty"><Empty icon={History} title={items.length ? 'No matching conversions' : 'No conversions yet'}>{items.length ? 'Try a different file name or format.' : 'Completed conversions will appear here.'}</Empty>{!items.length && <Link className="button primary" to="/">Convert files <ArrowRight size={16} /></Link>}</div>}
    </section>
    {preview && <Dialog title={preview.filename} onClose={() => setPreview(null)}><div className="history-preview"><img src={preview.thumbnail} alt={'Saved preview of ' + preview.filename} /></div><p className="muted">Saved image preview</p></Dialog>}
    {clear && <Dialog title="Clear conversion history?" onClose={() => setClear(false)}><p>Remove all conversion records and saved previews from this browser.</p><div className="dialog-actions"><button className="button" onClick={() => setClear(false)}>Cancel</button><button className="button primary" onClick={() => { localStorage.removeItem('fileform-history'); setItems([]); setPage(1); setQuery(''); setClear(false) }}>Clear history</button></div></Dialog>}
  </main>
}
function HistoryThumbnail({ row, category, onPreview }) {
  const [failed, setFailed] = useState(false)
  const available = typeof row.thumbnail === 'string' && /^data:image\/(webp|png|jpeg);base64,/.test(row.thumbnail)
  if (!available || failed) return <FileType name={row.filename} category={category} />
  return <button type="button" className="history-thumbnail" title="Open saved image preview" aria-label={'Preview ' + row.filename} onClick={() => onPreview(row)}>
    <img src={row.thumbnail} alt="" onError={() => setFailed(true)} />
  </button>
}
export function SettingsPage({ theme, setTheme }) {
  return <main className="page subpage narrow settings-page"><Crumbs items={[['Settings']]} /><PageIntro title="Settings" description="Preferences for this browser." /><div className="settings-panel"><div><h2>Appearance</h2><p>Choose how LootOps Convert appears on this device.</p></div><div className="segment"><button aria-pressed={theme === 'light'} className={theme === 'light' ? 'active' : ''} onClick={() => setTheme('light')}><Sun size={15} /> Light</button><button aria-pressed={theme === 'dark'} className={theme === 'dark' ? 'active' : ''} onClick={() => setTheme('dark')}><Moon size={15} /> Dark</button></div></div><div className="settings-panel"><div><h2>File history</h2><p>View or clear the conversion records saved on this device.</p></div><Link className="button" to="/history">View history</Link></div><div className="settings-panel"><div><h2>Developer access</h2><p>API reference and administrator dashboard.</p></div><div className="filter-bar"><Link className="button" to="/api-docs">API docs</Link><Link className="button" to="/admin">Admin</Link></div></div></main>
}
export function InfoPage({ kind }) {
  const titles = { faq: 'Frequently asked questions', terms: 'Terms of use' }
  return <main className="page subpage narrow info-page"><Crumbs items={[[titles[kind]]]} /><PageIntro title={titles[kind]} />
    {kind === 'faq' ? <><div className="faq">{faq.map(([question, answer]) => <details key={question}><summary>{question}<ChevronRight size={17} /></summary><p>{answer}</p></details>)}</div><div className="settings-panel"><div><h2>Technical reference</h2><p>Read the format catalog or API reference for engine details.</p></div><Link className="button" to="/formats">Supported formats</Link></div><nav className="related-links" aria-label="More information"><a href={externalPages['/about']}>About</a><a href={externalPages['/support']}>Help &amp; support</a><Link to="/terms">Terms of use</Link></nav></> : <div className="prose-panel">
      <h2>File permissions</h2><p>Submit files that you are authorized to process. Review the result before relying on it in a workflow.</p><h2>Service limits</h2><p>Available formats, file limits, and storage depend on the installation. Keep a local copy of your originals and save outputs while they are available.</p>
    </div>}</main>
}
const apiEndpoints = [
  { id: 'capabilities', method: 'GET', path: '/api/capabilities', title: 'List capabilities', desc: 'List available source-to-output formats and upload limits. This endpoint is public.', sample: 'curl "$BASE/api/capabilities"' },
  { id: 'submit', method: 'POST', path: '/api/v1/jobs', title: 'Create a job', desc: 'Submit multipart form data. Send one source file per conversion. PDF merge accepts up to ten files under the combined upload limit.', sample: 'curl -X POST "$BASE/api/v1/jobs" \\\n  -H "Authorization: Bearer $KEY" \\\n  -F "files=@photo.png" \\\n  -F "category=image" -F "output=webp" \\\n  -F \'options={"quality":85}\'', fields: [['files', 'file', 'Repeat for PDF merge'], ['category', 'string', 'Use a key from the format matrix'], ['output', 'string', 'Destination extension'], ['options', 'JSON string', 'Engine settings'], ['operation', 'string', 'PDF tool operation'], ['name', 'string', 'Optional filename without extension']] },
  { id: 'status', method: 'GET', path: '/api/v1/jobs/:id', title: 'Get job status', desc: 'Use the job ID and token from the create response. Status values include queued, processing, done, and failed.', sample: 'curl "$BASE/api/v1/jobs/$ID" \\\n  -H "Authorization: Bearer $KEY" \\\n  -H "X-Job-Token: $TOKEN"' },
  { id: 'download', method: 'GET', path: '/api/v1/jobs/:id/download', title: 'Download a result', desc: 'Retrieve the converted file once the job is done. The response includes a Content-Disposition download header.', sample: 'curl -OJ "$BASE/api/v1/jobs/$ID/download" \\\n  -H "Authorization: Bearer $KEY" \\\n  -H "X-Job-Token: $TOKEN"' },
  { id: 'delete', method: 'DELETE', path: '/api/v1/jobs/:id', title: 'Delete or cancel a job', desc: 'Remove a queued or completed job, or cancel processing. Success returns HTTP 204.', sample: 'curl -X DELETE "$BASE/api/v1/jobs/$ID" \\\n  -H "Authorization: Bearer $KEY" \\\n  -H "X-Job-Token: $TOKEN"' }
]
const snippets = {
  'cURL': apiEndpoints[1].sample,
  JavaScript: `const form = new FormData()
form.append('files', file)
form.append('category', 'image')
form.append('output', 'webp')
const response = await fetch(BASE + '/api/v1/jobs', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + KEY },
  body: form
})
const job = await response.json()`,
  Python: `import requests
with open("photo.png", "rb") as file:
    response = requests.post(
        BASE + "/api/v1/jobs",
        headers={"Authorization": f"Bearer {KEY}"},
        files={"files": file},
        data={"category": "image", "output": "webp"},
        timeout=30,
    )
response.raise_for_status()
job = response.json()`
}
export function ApiDocs() {
  const [lang, setLang] = useState('cURL'), [probe, setProbe] = useState(null), [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState('')
  async function copy(id, text) {
    try { await navigator.clipboard.writeText(text); setCopied(id) } catch { setCopied('failed') }
  }
  async function tryRequest() {
    setLoading(true); setProbe(null)
    try {
      const response = await fetch('/api/capabilities')
      const data = await response.json()
      setProbe({ status: response.status, body: JSON.stringify(data, null, 2) })
    } catch { setProbe({ status: null, body: 'Could not load the format matrix.' }) }
    finally { setLoading(false) }
  }
  const baseUrl = window.location.origin
  const errors = [
    ['401', 'Unauthorized', 'Missing or invalid API credentials.'],
    ['404', 'Not found', 'The job is unavailable or has expired.'],
    ['413', 'Payload too large', 'The upload exceeds the allowed size.'],
    ['422', 'Unprocessable content', 'The requested conversion is incompatible.'],
    ['429', 'Too many requests', 'The client reached the rate limit.'],
    ['503', 'Service unavailable', 'The conversion queue is busy.']
  ]
  function copyButton(id, text, label) {
    return <button className="api-copy" type="button" aria-label={label} onClick={() => copy(id, text)}>
      {copied === id ? <Check size={15} /> : <Clipboard size={15} />}<span>{copied === id ? 'Copied' : 'Copy'}</span>
    </button>
  }
  return <main className="page subpage api-page">
    <Crumbs items={[['API documentation']]} />
    <header className="api-intro">
      <div><h1>Conversion API</h1><p>Submit conversion jobs, monitor their progress, and download results through the LootOps Convert REST API.</p></div>
      <Link className="button" to="/developer"><Code2 size={17} /> Developer dashboard <ArrowRight size={15} /></Link>
    </header>
    <div className="api-base">
      <span>Base URL</span><code>{baseUrl}</code>{copyButton('base', baseUrl, 'Copy base URL')}
    </div>
    <div className="docs-layout">
      <details className="docs-nav" open={window.innerWidth > 750}>
        <summary>API reference</summary>
        <nav aria-label="API sections">
          <strong>Getting started</strong><a href="#authentication">Authentication</a>
          <strong>Endpoints</strong>
          {apiEndpoints.map(({ id, title, method }) => <a key={id} href={'#' + id}><span className={'api-nav-method method-' + method.toLowerCase()}>{method}</span><span>{title}</span></a>)}
          <strong>Reference</strong><a href="#errors">Errors and limits</a>
        </nav>
      </details>
      <div className="docs-content">
        {copied === 'failed' && <Alert onClose={() => setCopied('')}>Clipboard access unavailable.</Alert>}
        <section className="doc-section" id="authentication">
          <div className="api-section-copy">
            <h2>Authentication</h2>
            <p>Use the base URL as <code>BASE</code> and your configured API key as <code>KEY</code> in the examples. Send the key in the Authorization header and include the job token when accessing an existing job.</p>
            <div className="api-headers">
              <div><strong>Authorization</strong><code>Bearer $KEY</code></div>
              <div><strong>X-Job-Token</strong><code>$TOKEN</code></div>
            </div>
            <Link className="text-action" to="/developer">Manage API access <ArrowRight size={15} /></Link>
          </div>
          <div className="code-card api-code-card">
            <div className="code-head">
              <div className="api-languages" role="group" aria-label="Code language">
                {Object.keys(snippets).map(language => <button key={language} type="button" aria-pressed={lang === language} onClick={() => setLang(language)}>{language}</button>)}
              </div>
              {copyButton('example', snippets[lang], 'Copy example')}
            </div>
            <pre tabIndex="0" aria-label={lang + ' authentication example'}><code>{snippets[lang]}</code></pre>
          </div>
        </section>
        {apiEndpoints.map(item => <section className="doc-section" id={item.id} key={item.id}>
          <div className="api-section-copy">
            <div className="endpoint"><strong className={'method-' + item.method.toLowerCase()}>{item.method}</strong><code>{item.path}</code></div>
            <h2>{item.title}</h2><p>{item.desc}</p>
            {item.fields && <><h3>Request body</h3><div className="api-field-list">{item.fields.map(([key, type, detail]) => <div key={key}><div><code>{key}</code><span>{type}</span></div><p>{detail}</p></div>)}</div></>}
            {item.id === 'capabilities' && <button className="button api-try" onClick={tryRequest} disabled={loading}>{loading ? 'Loading…' : 'Try request'} <ArrowRight size={15} /></button>}
          </div>
          <div className="api-example">
            <div className="code-card api-code-card">
              <div className="code-head"><span>Request · cURL</span>{copyButton(item.id, item.sample, 'Copy ' + item.title + ' request')}</div>
              <pre tabIndex="0" aria-label={item.title + ' request example'}><code>{item.sample}</code></pre>
            </div>
            {item.id === 'capabilities' && probe && <div className="code-card api-code-card">
              <div className="code-head"><span>Response {probe.status && '· ' + probe.status}</span>{copyButton('response', probe.body, 'Copy capabilities response')}</div>
              <pre className="code-response" tabIndex="0" aria-label="Capabilities response"><code>{probe.body}</code></pre>
            </div>}
          </div>
        </section>)}
        <section className="doc-section api-errors" id="errors">
          <h2>Errors and limits</h2>
          <p>Errors return a JSON object containing an <code>error</code> string. Upload up to 40 MB per request. Completed jobs are eligible for cleanup 15 minutes after creation.</p>
          <div className="api-error-list">{errors.map(([status, label, description]) => <div key={status}><code>{status}</code><strong>{label}</strong><p>{description}</p></div>)}</div>
        </section>
      </div>
    </div>
  </main>
}
export function Admin({ developer = false }) {
  const [token, setToken] = useState(''), [credential, setCredential] = useState(''), [data, setData] = useState(null), [error, setError] = useState(''), [loading, setLoading] = useState(false), [filter, setFilter] = useState('all'), [search, setSearch] = useState(''), [timeRange, setTimeRange] = useState('all')
  async function fetchAdmin(key) {
    setError(''); setLoading(true)
    try { const response = await fetch('/api/admin', { headers: { Authorization: 'Bearer ' + key } }); const result = await response.json(); if (!response.ok) throw Error(result.error); setData(result); setCredential(key); setToken('') } catch (err) { setError(err.message); setData(null) } finally { setLoading(false) }
  }
  if (developer) return <main className="page subpage narrow developer-page"><Crumbs items={[['API documentation', '/api-docs'], ['Developer dashboard']]} /><PageIntro title="Developer dashboard" description="Configure integration access for this LootOps Convert installation." /><div className="prose-panel"><h2>API keys</h2><p>Set <code>FILEFORM_API_KEYS</code> to a comma-separated list of operator-managed keys. Restart the service to apply changes. Remove a key from the list to revoke it.</p><Link className="button" to="/api-docs"><Code2 size={17} /> API reference</Link></div><div className="settings-panel"><div><h2>Service metrics</h2><p>View active jobs, conversion results, and resource usage with administrator access.</p></div><Link className="button" to="/admin">Open admin</Link></div></main>
  const rows = data ? [...data.recent, ...data.history].filter(row => (filter === 'all' || row.status === filter) && (timeRange === 'all' || row.time >= Date.now() - Number(timeRange)) && [row.id, row.category, row.format].join(' ').includes(search.toLowerCase().trim())) : []
  return <main className="page subpage admin-page"><Crumbs items={[['Admin dashboard']]} /><PageIntro title="Admin dashboard" description="Monitor server conversions and worker activity.">{data && <button className="button" onClick={() => fetchAdmin(credential)} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh'}</button>}</PageIntro>
    {error && <Alert onClose={() => setError('')}>{error}</Alert>}
    {!data ? <form className="admin-access" onSubmit={event => { event.preventDefault(); fetchAdmin(token) }}><span className="empty-icon"><LockKeyhole size={23} /></span><h2>Administrator access</h2><Field label="Admin token"><input type="password" value={token} onChange={event => setToken(event.target.value)} required autoComplete="off" /></Field><button className="button primary" disabled={loading || !token}>{loading ? 'Checking…' : 'Open dashboard'}<ArrowRight size={16} /></button></form> : <>
      <div className="metric-grid">{[['Total jobs', data.totals.submitted], ['Completed', data.totals.done], ['Failed', data.totals.failed], ['Active / queued', data.active + ' / ' + data.queued]].map(([label, value]) => <div className="metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      <div className="health-grid"><div className="metric"><span><Activity size={15} /> Memory</span><strong>{Math.round(data.memory.used / data.memory.total * 100)}%</strong><progress max={data.memory.total} value={data.memory.used} /><small>{asBytes(data.memory.used)} of {asBytes(data.memory.total)} used</small></div><div className="metric"><span><Layers3 size={15} /> Workers</span><strong>{data.active} / {data.workers}</strong><small>{data.cpu.cores} logical CPU cores{data.cpu.load != null ? ' · Load ' + data.cpu.load.toFixed(2) : ''}</small></div><div className="metric"><span><ArrowDownToLine size={15} /> Output volume</span><strong>{asBytes(data.totals.outputBytes)}</strong><small>Since this process started</small></div></div>
      <div className="admin-detail"><div className="context-panel"><h2>Completed by file type</h2>{Object.values(data.formats || {}).some(Boolean) ? <div className="mini-chart">{Object.entries(data.formats).filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]).map(([category, count]) => <div key={category}><span>{categories[category].label}</span><progress value={count} max={Math.max(...Object.values(data.formats))} /><strong>{count}</strong></div>)}</div> : <p>Completed server jobs will appear here.</p>}</div><div className="context-panel"><h2>Service details</h2><dl className="service-details"><div><dt>Average conversion</dt><dd>{data.totals.done + data.totals.failed ? (data.totals.durationMs / (data.totals.done + data.totals.failed) / 1000).toFixed(2) + ' s' : '—'}</dd></div><div><dt>API requests</dt><dd>{data.api?.requests ?? 0}</dd></div>{data.storage && <div><dt>Temporary volume available</dt><dd>{asBytes(data.storage.free)}</dd></div>}</dl></div></div>
      <section className="related"><div className="section-heading"><h2>Recent jobs</h2><div className="admin-filters"><SearchBox label="Search jobs" value={search} onChange={setSearch} /><Select label="Job time range" value={timeRange} onChange={setTimeRange} options={[['all', 'Any time'], ['3600000', 'Last hour'], ['86400000', 'Last 24 hours']]} /><Select label="Job status" options={['all', 'done', 'queued', 'processing', 'failed', 'cancelled'].map(value => [value, value[0].toUpperCase() + value.slice(1)])} value={filter} onChange={setFilter} /></div></div>{rows.length ? <div className="table-shell"><table><thead><tr><th>Job</th><th>Category</th><th>Output</th><th>Status</th><th>Time</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td><code>{row.id}</code></td><td>{categories[row.category]?.label}</td><td>{formatLabel(row.format)}</td><td><State value={row.status} /></td><td>{new Date(row.time).toLocaleString()}</td></tr>)}</tbody></table></div> : <Empty icon={FileSearch} title="No matching jobs">Server conversions will appear here.</Empty>}</section></>}
  </main>
}
export function Utilities() {
  const [operation, setOperation] = useState('json'), [input, setInput] = useState(''), [output, setOutput] = useState(''), [error, setError] = useState('')
  function run() {
    setError(''); setOutput('')
    try {
      if (operation === 'json') setOutput(JSON.stringify(JSON.parse(input), null, 2))
      if (operation === 'encode') {
        const bytes = new TextEncoder().encode(input)
        let binary = ''
        for (const value of bytes) binary += String.fromCharCode(value)
        setOutput(btoa(binary))
      }
      if (operation === 'decode') setOutput(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(input), char => char.charCodeAt(0))))
      if (operation === 'color') {
        let hex = input.trim().replace(/^#/, '')
        if (hex.length === 3) hex = [...hex].map(char => char + char).join('')
        if (!/^[a-f\d]{6}$/i.test(hex)) throw Error('Enter a three- or six-digit hexadecimal color.')
        const [r, g, b] = hex.match(/../g).map(value => parseInt(value, 16))
        const clr = [r, g, b].map(value => value / 255), max = Math.max(...clr), min = Math.min(...clr), diff = max - min, l = (max + min) / 2
        const h = diff === 0 ? 0 : max === clr[0] ? ((clr[1] - clr[2]) / diff + 6) % 6 : max === clr[1] ? (clr[2] - clr[0]) / diff + 2 : (clr[0] - clr[1]) / diff + 4
        const s = diff ? diff / (1 - Math.abs(2 * l - 1)) : 0
        setOutput('#' + hex.toUpperCase() + '\nrgb(' + r + ', ' + g + ', ' + b + ')\nhsl(' + Math.round(h * 60) + ', ' + Math.round(s * 100) + '%, ' + Math.round(l * 100) + '%)')
      }
    } catch (err) { setError(err.message) }
  }
  return <main className="page subpage utilities-page"><Crumbs items={[['All tools', '/tools'], ['Utilities']]} /><PageIntro title="Text and data utilities" description="Format JSON, encode and decode Base64, or convert a color on your device."><Link className="button" to="/sitemap-generator"><MapPinned size={17}/> Sitemap Generator</Link></PageIntro><div className="utility-editor"><Field label="Operation"><Select label="Operation" value={operation} onChange={value => { setOperation(value); setOutput(''); setError('') }} options={[['json', 'Format JSON'], ['encode', 'Base64 encode'], ['decode', 'Base64 decode'], ['color', 'HEX to RGB and HSL']]} /></Field><div className="utility-text"><Field label="Input"><textarea rows={9} maxLength={500000} value={input} onChange={event => setInput(event.target.value)} placeholder={operation === 'color' ? '#4064F8' : 'Enter text'} /></Field><Field label="Output"><textarea rows={9} readOnly value={output} /></Field></div>{error && <Alert>{error}</Alert>}<div className="filter-bar"><button className="button primary" onClick={run} disabled={!input}>Run <ArrowRight size={16} /></button><button className="button" disabled={!output} onClick={() => saveFile(new Blob([output], { type: 'text/plain' }), operation === 'json' ? 'formatted.json' : 'lootops-convert-output.txt')}>Download output</button></div></div><Suspense fallback={<p role="status">Loading tools…</p>}><DataTools /></Suspense></main>
}
