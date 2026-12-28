import { lazy, Suspense, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowDownToLine, ArrowRight, Braces, Check, ChevronRight, Clipboard, Code2, FileSearch, FileText, History, Image, Layers3, LockKeyhole, Moon, Search, Sun, Trash2 } from 'lucide-react'
import { asBytes, categories, formatLabel, pdfOperations } from '../shared/catalog.js'
import { Alert, Crumbs, Dialog, Empty, Field, PageIntro, Select, State, ToolGrid } from './ui.jsx'
import { historyItems, saveFile } from './client.js'
import Converter from './converter.jsx'

const DataTools=lazy(()=>import('./data-tools.jsx'))
const faq=[
 ['Where are files processed?','Image Studio previews and standard exports run on your device. The file converter and Image Studio exports marked “Server encoding” send the required file to the conversion server.'],
 ['How long are files kept?','The website deletes the server job as soon as it has retrieved the result. Other completed jobs expire after 15 minutes, with periodic cleanup. Local history stores file names and sizes, without keeping the file itself.'],
 ['Why is a format missing?','The format menu depends on the source file and on the engines available on this installation. The Formats page lists available pairs.'],
 ['Why did a video fail to convert to audio?','The video must contain an audio stream. Some screen recordings and silent clips have no audio track.'],
 ['Do animated images keep all their frames?','Image Studio and the image converter work with a single frame. Convert video to GIF in the Video Converter to create an animation.'],
 ['Can I recover an old download?','Conversion History shows recent results. It does not keep file data. Open the source file again to recreate an output.']
]
export function Tools({matrix}){
  const [query,setQuery]=useState('')
  const list=Object.entries(categories).filter(([key,item])=>!query||[key,item.label,item.title,item.description,...Object.keys(matrix[key]||{})].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  return <main className="page subpage"><Crumbs items={[[ 'All tools' ]]}/><PageIntro title="All tools" description="Choose a file type or open a dedicated workspace."/><SearchBox label="Search tools" value={query} onChange={setQuery}/>
    {query.trim()?<div className="search-results">{list.length?list.map(([key,item])=><Link className="catalog-row" key={key} to={'/tools/'+key}><FileText size={18}/><span><strong>{item.title}</strong><small>{item.description}</small></span><ChevronRight size={17}/></Link>):<Empty icon={Search} title="No matching tools">Try a file extension or a tool name.</Empty>}</div>:<><ToolGrid capabilities={matrix}/><div className="section-heading subheading"><h2>Dedicated workspaces</h2></div><div className="utility-grid">{[[ '/studio','Image Studio','Edit, compare, and export images.',Image],['/editor','Visual Editor','Drag elements onto images and PDF pages.',Layers3],['/tools/pdf','PDF tools','Merge, reorganize, and stamp PDFs.',FileText],['/batch','Batch converter','Convert several files and download a ZIP.',Layers3],['/utilities','Text and data utilities','Format JSON, convert colors, and more.',Braces]].map(([to,title,desc,Icon])=><Link key={to} className="utility-card" to={to}><Icon size={21}/><strong>{title}</strong><span>{desc}</span><ArrowRight size={17}/></Link>)}</div></>}
  </main>
}
export function Batch({matrix}){
  return <main className="page subpage"><Crumbs items={[[ 'All tools','/tools'],['Batch converter']]}/><PageIntro title="Batch converter" description="Convert multiple files in one queue. Set defaults for the batch or select an output per file."/><div className="category-layout"><Converter matrix={matrix}/><aside className="context-panel"><h2>Batch downloads</h2><p>Download results one by one, or save all completed files as a ZIP.</p><Link className="text-action" to="/history">View conversion history <ArrowRight size={15}/></Link></aside></div></main>
}
export function Category({matrix,kind,operation,from,to}){
  const item=categories[kind]
  const entry=pdfOperations.find(row=>row[0]===operation)
  const title=entry?.[1]||(from?formatLabel(from)+' to '+formatLabel(to):item.title)
  const desc=entry?.[2]||(from?'Convert '+formatLabel(from)+' files to '+formatLabel(to)+'. Choose your files to start.':item.description)
  const links=Object.entries(matrix[kind]||{}).flatMap(([f,list])=>list.filter(t=>t!==f).map(t=>[f,t])).slice(0,8)
  return <main className="page subpage"><Crumbs items={[[ 'All tools','/tools'],...(entry||from?[[item.title,'/tools/'+kind]]:[]),[title]]}/><PageIntro title={title} description={desc}>{kind==='image'&&<Link className="button" to="/studio"><Image size={16}/> Open Image Studio</Link>}{kind==='pdf'&&!operation&&!from&&<Link className="button primary" to="/editor?type=pdf"><Layers3 size={16}/> Open PDF Visual Editor</Link>}</PageIntro>
    {kind==='pdf'&&!operation&&!from?<div className="pdf-grid">{pdfOperations.map(([key,label,description])=><Link className="utility-card" key={key} to={'/tools/pdf/'+key}><FileText size={21}/><strong>{label}</strong><span>{description}</span><ArrowRight size={17}/></Link>)}</div>:Object.keys(matrix[kind]||{}).length?<div className="category-layout"><Converter matrix={matrix} category={kind} operation={operation} from={from} to={to}/><aside className="context-panel"><h2>{operation?'PDF workspace':'Available formats'}</h2>{operation?<><p>Files are processed in a private job and removed after the result is retrieved.</p><Link className="text-action" to="/tools/pdf">More PDF tools <ArrowRight size={15}/></Link></>:<><p>Choose an input format to see compatible outputs.</p><div className="format-pills">{Object.keys(matrix[kind]).map(x=><span key={x}>{formatLabel(x)}</span>)}</div><Link className="text-action" to="/formats">View format catalog <ArrowRight size={15}/></Link></>}</aside></div>:<Empty icon={LockKeyhole} title="Conversion engine unavailable">Install LibreOffice and restart Fileform to enable presentation conversion.</Empty>}
    {!operation&&links.length>0&&<section className="related"><h2>Common conversions</h2><div className="related-links">{links.map(([f,t])=><Link key={f+t} to={'/'+f+'-to-'+t}>{formatLabel(f)} <ArrowRight size={13}/> {formatLabel(t)}</Link>)}</div></section>}
  </main>
}
function SearchBox({label,value,onChange}){
  return <label className="search-box"><Search size={17}/><input type="search" aria-label={label} placeholder={label} value={value} onChange={event=>onChange(event.target.value)}/></label>
}
export function Formats({matrix}){
  const [query,setQuery]=useState(''),[tab,setTab]=useState('all')
  const rows=Object.entries(matrix).filter(([kind])=>tab==='all'||tab===kind).flatMap(([kind,group])=>Object.entries(group).map(([ext,outputs])=>({kind,ext,outputs}))).filter(({ext,outputs})=>[ext,...outputs].some(x=>x.includes(query.trim().toLowerCase())))
  return <main className="page subpage"><Crumbs items={[[ 'Supported formats' ]]}/><PageIntro title="Supported formats" description="Browse the input and output formats available on this installation."/><SearchBox label="Search formats" value={query} onChange={setQuery}/><div className="filter-bar" aria-label="Filter by category">{[[ 'all','All formats'],...Object.entries(categories).map(([key,group])=>[key,group.label])].map(([key,label])=><button key={key} className={'button small'+(tab===key?' selected':'')} aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</div>
  {rows.length?<div className="table-shell"><table><thead><tr><th>Input</th><th>Category</th><th>Available output</th></tr></thead><tbody>{rows.map(({kind,ext,outputs})=><tr key={kind+ext}><td><strong>{formatLabel(ext)}</strong></td><td>{categories[kind].label}</td><td><div className="format-pills">{outputs.map(out=>out!==ext?<Link key={out} to={'/'+ext+'-to-'+out}>{formatLabel(out)}</Link>:<span key={out}>{formatLabel(out)}</span>)}</div></td></tr>)}</tbody></table></div>:<Empty icon={Search} title="No matching formats">Try another term or category.</Empty>}</main>
}
export function HistoryPage(){
  const [items,setItems]=useState(historyItems),[query,setQuery]=useState(''),[clear,setClear]=useState(false)
  const rows=items.filter(item=>(item.source+' '+item.filename).toLowerCase().includes(query.trim().toLowerCase()))
  return <main className="page subpage"><Crumbs items={[[ 'History' ]]}/><PageIntro title="Conversion history" description="Recent exports from this browser."><button className="button" onClick={()=>setClear(true)} disabled={!items.length}><Trash2 size={16}/> Clear history</button></PageIntro>
  {!!items.length&&<SearchBox label="Search history" value={query} onChange={setQuery}/>}
  {rows.length?<div className="table-shell"><table><thead><tr><th>Output file</th><th>Source</th><th>Size</th><th>Converted</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><strong>{row.filename}</strong></td><td>{row.source}</td><td>{asBytes(row.bytes)}</td><td>{new Date(row.time).toLocaleString()}</td></tr>)}</tbody></table></div>:<Empty icon={History} title={items.length?'No matching conversions':'No conversions yet'}>{items.length?'Try a different file name.':'Completed conversions will appear here.'}</Empty>}
  {clear&&<Dialog title="Clear conversion history?" onClose={()=>setClear(false)}><p>Remove all conversion records stored in this browser.</p><div className="dialog-actions"><button className="button" onClick={()=>setClear(false)}>Cancel</button><button className="button primary" onClick={()=>{localStorage.removeItem('fileform-history');setItems([]);setClear(false)}}>Clear history</button></div></Dialog>}</main>
}
export function SettingsPage({theme,setTheme}){
  return <main className="page subpage narrow"><Crumbs items={[[ 'Settings' ]]}/><PageIntro title="Settings" description="Preferences for this browser."/><div className="settings-panel"><div><h2>Appearance</h2><p>Choose how Fileform appears on this device.</p></div><div className="segment"><button aria-pressed={theme==='light'} className={theme==='light'?'active':''} onClick={()=>setTheme('light')}><Sun size={15}/> Light</button><button aria-pressed={theme==='dark'} className={theme==='dark'?'active':''} onClick={()=>setTheme('dark')}><Moon size={15}/> Dark</button></div></div><div className="settings-panel"><div><h2>File history</h2><p>View or clear the conversion records saved on this device.</p></div><Link className="button" to="/history">View history</Link></div><div className="settings-panel"><div><h2>Developer access</h2><p>API reference and administrator dashboard.</p></div><div className="filter-bar"><Link className="button" to="/api-docs">API docs</Link><Link className="button" to="/admin">Admin</Link></div></div></main>
}
export function InfoPage({kind}){
  const titles={help:'Help center',faq:'Frequently asked questions',privacy:'Privacy',terms:'Terms of use',about:'About Fileform',contact:'Contact'}
  return <main className="page subpage narrow"><Crumbs items={[[titles[kind]]]}/><PageIntro title={titles[kind]}/>
  {['help','faq'].includes(kind)?<><div className="faq">{faq.map(([question,answer])=><details key={question}><summary>{question}<ChevronRight size={17}/></summary><p>{answer}</p></details>)}</div><div className="settings-panel"><div><h2>Technical reference</h2><p>Read the format catalog or API reference for engine details.</p></div><Link className="button" to="/formats">Supported formats</Link></div><nav className="related-links" aria-label="More information"><Link to="/faq">FAQ</Link><Link to="/about">About</Link><Link to="/contact">Contact</Link><Link to="/terms">Terms of use</Link></nav></>:<div className="prose-panel">
  {kind==='privacy'&&<><h2>Local processing</h2><p>Compatible Image Studio previews and exports run in your browser. Local history stores file names, sizes, and conversion times.</p><h2>Server processing</h2><p>Server conversions store uploads and outputs temporarily to complete the requested job. The site requests deletion after retrieving the result. Completed API jobs expire after 15 minutes. Job tokens authorize result access and deletion.</p><h2>Browser preferences</h2><p>The theme selection persists in local storage. Use History to clear conversion records.</p></>}
  {kind==='terms'&&<><h2>File permissions</h2><p>Submit files that you are authorized to process. Review the result before relying on it in a workflow.</p><h2>Service limits</h2><p>Available formats, file limits, and storage depend on the installation. Keep a local copy of your originals and save outputs while they are available.</p></>}
  {kind==='about'&&<><h2>File conversion and editing</h2><p>Fileform combines a multi-format conversion queue, PDF tools, and a browser-based Image Studio.</p><Link className="text-action" to="/tools">Explore tools <ArrowRight size={16}/></Link></>}
  {kind==='contact'&&<><h2>Contact the site operator</h2><p>Use the support channel provided by whoever hosts this installation. Include the conversion type, browser, and exact error message so they can investigate.</p><Link className="text-action" to="/help">Open help center <ArrowRight size={16}/></Link></>}
  </div>}</main>
}
const apiEndpoints=[
 {id:'capabilities',method:'GET',path:'/api/capabilities',title:'List capabilities',desc:'List available source-to-output formats and upload limits. This endpoint is public.',sample:'curl "$BASE/api/capabilities"'},
 {id:'submit',method:'POST',path:'/api/v1/jobs',title:'Create a job',desc:'Submit multipart form data. Send one source file per conversion. PDF merge accepts up to ten files under the combined upload limit.',sample:'curl -X POST "$BASE/api/v1/jobs" \\\n  -H "Authorization: Bearer $KEY" \\\n  -F "files=@photo.png" \\\n  -F "category=image" -F "output=webp" \\\n  -F \'options={"quality":85}\'',fields:[['files','file','Repeat for PDF merge'],['category','string','Use a key from the format matrix'],['output','string','Destination extension'],['options','JSON string','Engine settings'],['operation','string','PDF tool operation'],['name','string','Optional filename without extension']]},
 {id:'status',method:'GET',path:'/api/v1/jobs/:id',title:'Get job status',desc:'Use the job ID and token from the create response. Status values include queued, processing, done, and failed.',sample:'curl "$BASE/api/v1/jobs/$ID" \\\n  -H "Authorization: Bearer $KEY" \\\n  -H "X-Job-Token: $TOKEN"'},
 {id:'download',method:'GET',path:'/api/v1/jobs/:id/download',title:'Download a result',desc:'Retrieve the converted file once the job is done. The response includes a Content-Disposition download header.',sample:'curl -OJ "$BASE/api/v1/jobs/$ID/download" \\\n  -H "Authorization: Bearer $KEY" \\\n  -H "X-Job-Token: $TOKEN"'},
 {id:'delete',method:'DELETE',path:'/api/v1/jobs/:id',title:'Delete or cancel a job',desc:'Remove a queued or completed job, or cancel processing. Success returns HTTP 204.',sample:'curl -X DELETE "$BASE/api/v1/jobs/$ID" \\\n  -H "Authorization: Bearer $KEY" \\\n  -H "X-Job-Token: $TOKEN"'}
]
const snippets={
 'cURL':apiEndpoints[1].sample,
 JavaScript:`const form = new FormData()
form.append('files', file)
form.append('category', 'image')
form.append('output', 'webp')
const response = await fetch(BASE + '/api/v1/jobs', {
  method: 'POST',
  headers: { Authorization: 'Bearer ' + KEY },
  body: form
})
const job = await response.json()`,
 Python:`import requests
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
export function ApiDocs(){
  const [lang,setLang]=useState('cURL'),[probe,setProbe]=useState(null),[loading,setLoading]=useState(false)
  const [copied,setCopied]=useState('')
  async function copy(id,text){
    try{await navigator.clipboard.writeText(text);setCopied(id)}catch{setCopied('failed')}
  }
  async function tryRequest(){
    setLoading(true);setProbe(null)
    try{const response=await fetch('/api/capabilities');const data=await response.json();setProbe(JSON.stringify(data,null,2))}catch{setProbe('Could not load the format matrix.')}finally{setLoading(false)}
  }
  return <main className="page subpage"><Crumbs items={[[ 'API documentation' ]]}/><PageIntro title="Conversion API" description="Submit jobs, check status, and retrieve results over HTTP."/><div className="docs-layout"><details className="docs-nav" open={window.innerWidth>600}><summary>Reference</summary><nav aria-label="API sections">{apiEndpoints.map(({id,title})=><a key={id} href={'#'+id}>{title}</a>)}<a href="#errors">Errors and limits</a><Link to="/developer">Developer dashboard</Link></nav></details><div className="docs-content"><section className="doc-section"><h2>Authentication</h2><p>Send a configured key as <code>Authorization: Bearer $KEY</code>. For job endpoints, include <code>X-Job-Token</code> using the token returned by the create request.</p><div className="code-card"><div className="code-head"><Select label="Code language" options={Object.keys(snippets).map(x=>[x,x])} value={lang} onChange={setLang}/><button className="icon-btn small" title="Copy example" aria-label="Copy example" onClick={()=>copy('example',snippets[lang])}>{copied==='example'?<Check size={16}/>:<Clipboard size={16}/>}</button></div><pre tabIndex="0" aria-label={lang+' authentication example'}>{snippets[lang]}</pre></div></section>
  {apiEndpoints.map(item=><section className="doc-section" id={item.id} key={item.id}><h2>{item.title}</h2><p>{item.desc}</p><div className="endpoint"><strong>{item.method}</strong><code>{item.path}</code></div>{item.fields&&<div className="table-shell"><table><thead><tr><th>Field</th><th>Type</th><th>Description</th></tr></thead><tbody>{item.fields.map(([key,type,detail])=><tr key={key}><td><code>{key}</code></td><td>{type}</td><td>{detail}</td></tr>)}</tbody></table></div>}<div className="code-card"><div className="code-head"><span>Request</span><button className="icon-btn small" aria-label={'Copy '+item.title+' request'} onClick={()=>copy(item.id,item.sample)}>{copied===item.id?<Check size={16}/>:<Clipboard size={16}/>}</button></div><pre tabIndex="0" aria-label={item.title+' request example'}>{item.sample}</pre></div>{item.id==='capabilities'&&<><button className="button small" onClick={tryRequest} disabled={loading}>{loading?'Loading…':'Try request'}</button>{probe&&<pre className="code-response" tabIndex="0" aria-label="Capabilities response">{probe}</pre>}</>}</section>)}
  {copied==='failed'&&<Alert onClose={()=>setCopied('')}>Clipboard access unavailable.</Alert>}<section className="doc-section" id="errors"><h2>Errors and limits</h2><p>Errors return a JSON object with an <code>error</code> string. The API uses 401 for missing or invalid credentials, 404 for unavailable jobs, 413 for large uploads, 422 for incompatible conversions, 429 for rate limits, and 503 when the queue is full.</p><p>Submit at most 40 MB per request. Completed results are eligible for cleanup 15 minutes after the job was created.</p></section></div></div></main>
}
export function Admin({developer=false}){
  const [token,setToken]=useState(''),[credential,setCredential]=useState(''),[data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[filter,setFilter]=useState('all'),[search,setSearch]=useState(''),[timeRange,setTimeRange]=useState('all')
  async function fetchAdmin(key){
    setError('');setLoading(true)
    try{const response=await fetch('/api/admin',{headers:{Authorization:'Bearer '+key}});const result=await response.json();if(!response.ok)throw Error(result.error);setData(result);setCredential(key);setToken('')}catch(err){setError(err.message);setData(null)}finally{setLoading(false)}
  }
  if(developer)return <main className="page subpage narrow"><Crumbs items={[[ 'API documentation','/api-docs'],['Developer dashboard']]}/><PageIntro title="Developer dashboard" description="Configure integration access for this Fileform installation."/><div className="prose-panel"><h2>API keys</h2><p>Set <code>FILEFORM_API_KEYS</code> to a comma-separated list of operator-managed keys. Restart the service to apply changes. Remove a key from the list to revoke it.</p><Link className="button" to="/api-docs"><Code2 size={17}/> API reference</Link></div><div className="settings-panel"><div><h2>Service metrics</h2><p>View active jobs, conversion results, and resource usage with administrator access.</p></div><Link className="button" to="/admin">Open admin</Link></div></main>
  const rows=data?[...data.recent,...data.history].filter(row=>(filter==='all'||row.status===filter)&&(timeRange==='all'||row.time>=Date.now()-Number(timeRange))&&[row.id,row.category,row.format].join(' ').includes(search.toLowerCase().trim())):[]
  return <main className="page subpage"><Crumbs items={[[ 'Admin dashboard' ]]}/><PageIntro title="Admin dashboard" description="Monitor server conversions and worker activity.">{data&&<button className="button" onClick={()=>fetchAdmin(credential)} disabled={loading}>{loading?'Refreshing…':'Refresh'}</button>}</PageIntro>
  {error&&<Alert onClose={()=>setError('')}>{error}</Alert>}
  {!data?<form className="admin-access" onSubmit={event=>{event.preventDefault();fetchAdmin(token)}}><span className="empty-icon"><LockKeyhole size={23}/></span><h2>Administrator access</h2><Field label="Admin token"><input type="password" value={token} onChange={event=>setToken(event.target.value)} required autoComplete="off"/></Field><button className="button primary" disabled={loading||!token}>{loading?'Checking…':'Open dashboard'}<ArrowRight size={16}/></button></form>:<>
    <div className="metric-grid">{[[ 'Total jobs',data.totals.submitted],['Completed',data.totals.done],['Failed',data.totals.failed],['Active / queued',data.active+' / '+data.queued]].map(([label,value])=><div className="metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <div className="health-grid"><div className="metric"><span><Activity size={15}/> Memory</span><strong>{Math.round(data.memory.used/data.memory.total*100)}%</strong><progress max={data.memory.total} value={data.memory.used}/><small>{asBytes(data.memory.used)} of {asBytes(data.memory.total)} used</small></div><div className="metric"><span><Layers3 size={15}/> Workers</span><strong>{data.active} / {data.workers}</strong><small>{data.cpu.cores} logical CPU cores{data.cpu.load!=null?' · Load '+data.cpu.load.toFixed(2):''}</small></div><div className="metric"><span><ArrowDownToLine size={15}/> Output volume</span><strong>{asBytes(data.totals.outputBytes)}</strong><small>Since this process started</small></div></div>
    <div className="admin-detail"><div className="context-panel"><h2>Completed by file type</h2>{Object.values(data.formats||{}).some(Boolean)?<div className="mini-chart">{Object.entries(data.formats).filter(([,count])=>count>0).sort((a,b)=>b[1]-a[1]).map(([category,count])=><div key={category}><span>{categories[category].label}</span><progress value={count} max={Math.max(...Object.values(data.formats))}/><strong>{count}</strong></div>)}</div>:<p>Completed server jobs will appear here.</p>}</div><div className="context-panel"><h2>Service details</h2><dl className="service-details"><div><dt>Average conversion</dt><dd>{data.totals.done+data.totals.failed? (data.totals.durationMs / (data.totals.done+data.totals.failed) / 1000).toFixed(2)+' s':'—'}</dd></div><div><dt>API requests</dt><dd>{data.api?.requests??0}</dd></div>{data.storage&&<div><dt>Temporary volume available</dt><dd>{asBytes(data.storage.free)}</dd></div>}</dl></div></div>
    <section className="related"><div className="section-heading"><h2>Recent jobs</h2><div className="admin-filters"><SearchBox label="Search jobs" value={search} onChange={setSearch}/><Select label="Job time range" value={timeRange} onChange={setTimeRange} options={[[ 'all','Any time'],['3600000','Last hour'],['86400000','Last 24 hours']]}/><Select label="Job status" options={['all','done','queued','processing','failed','cancelled'].map(value=>[value,value[0].toUpperCase()+value.slice(1)])} value={filter} onChange={setFilter}/></div></div>{rows.length?<div className="table-shell"><table><thead><tr><th>Job</th><th>Category</th><th>Output</th><th>Status</th><th>Time</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><code>{row.id}</code></td><td>{categories[row.category]?.label}</td><td>{formatLabel(row.format)}</td><td><State value={row.status}/></td><td>{new Date(row.time).toLocaleString()}</td></tr>)}</tbody></table></div>:<Empty icon={FileSearch} title="No matching jobs">Server conversions will appear here.</Empty>}</section></>}
  </main>
}
export function Utilities(){
  const [operation,setOperation]=useState('json'),[input,setInput]=useState(''),[output,setOutput]=useState(''),[error,setError]=useState('')
  function run(){
    setError('');setOutput('')
    try{
      if(operation==='json')setOutput(JSON.stringify(JSON.parse(input),null,2))
      if(operation==='encode'){
        const bytes=new TextEncoder().encode(input)
        let binary=''
        for(const value of bytes)binary+=String.fromCharCode(value)
        setOutput(btoa(binary))
      }
      if(operation==='decode')setOutput(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(input),char=>char.charCodeAt(0))))
      if(operation==='color'){
        let hex=input.trim().replace(/^#/,'')
        if(hex.length===3)hex=[...hex].map(char=>char+char).join('')
        if(!/^[a-f\d]{6}$/i.test(hex))throw Error('Enter a three- or six-digit hexadecimal color.')
        const [r,g,b]=hex.match(/../g).map(value=>parseInt(value,16))
        const clr=[r,g,b].map(value=>value/255), max=Math.max(...clr),min=Math.min(...clr), diff=max-min, l=(max+min)/2
        const h=diff===0?0:max===clr[0]?((clr[1]-clr[2])/diff+6)%6:max===clr[1]?(clr[2]-clr[0])/diff+2:(clr[0]-clr[1])/diff+4
        const s=diff?diff/(1-Math.abs(2*l-1)):0
        setOutput('#'+hex.toUpperCase()+'\nrgb('+r+', '+g+', '+b+')\nhsl('+Math.round(h*60)+', '+Math.round(s*100)+'%, '+Math.round(l*100)+'%)')
      }
    }catch(err){setError(err.message)}
  }
  return <main className="page subpage"><Crumbs items={[[ 'All tools','/tools'],['Utilities']]}/><PageIntro title="Text and data utilities" description="Format JSON, encode and decode Base64, or convert a color on your device."/><div className="utility-editor"><Field label="Operation"><Select label="Operation" value={operation} onChange={value=>{setOperation(value);setOutput('');setError('')}} options={[[ 'json','Format JSON'],['encode','Base64 encode'],['decode','Base64 decode'],['color','HEX to RGB and HSL']]}/></Field><div className="utility-text"><Field label="Input"><textarea rows={9} maxLength={500000} value={input} onChange={event=>setInput(event.target.value)} placeholder={operation==='color'?'#4064F8':'Enter text'}/></Field><Field label="Output"><textarea rows={9} readOnly value={output}/></Field></div>{error&&<Alert>{error}</Alert>}<div className="filter-bar"><button className="button primary" onClick={run} disabled={!input}>Run <ArrowRight size={16}/></button><button className="button" disabled={!output} onClick={()=>saveFile(new Blob([output],{type:'text/plain'}),operation==='json'?'formatted.json':'fileform-output.txt')}>Download output</button></div></div><Suspense fallback={<p role="status">Loading tools…</p>}><DataTools/></Suspense></main>
}
