import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowDownToLine, ArrowLeftRight, ArrowRight, CircleStop, FileArchive, FileText, FolderPlus, Layers3, Plus, RotateCcw, Scan, Settings2, ShieldCheck, X } from 'lucide-react'
import { asBytes, categories, categoryFor, extension, formatLabel, formatsFor, pdfOperations } from '../shared/catalog.js'
import { Alert, Check as CheckBox, Dialog, Field, FileType, Numeric, Picker, Select, Slider, State } from './ui.jsx'
import { matches, remember, runJob, saveFile, saveZip } from './client.js'
import { canConvertLocally, convertLocal } from './local-conversion.js'
import { passToVisualEditor } from './visual-source.js'

const PdfPreview=lazy(()=>import('./pdf-preview.jsx'))
const MediaPreview=lazy(()=>import('./media-preview.jsx'))
const busy = status => ['uploading','queued','processing'].includes(status)
function optionsFor(matrix,category,ext){
  return ext ? formatsFor(ext,matrix,category) : [...new Set(Object.entries(matrix).filter(([k])=>category==='any'||k===category).flatMap(([,group])=>Object.values(group).flat()))]
}
function sourceCategory(matrix,ext,output){
  const primary=categoryFor(ext)
  if(matrix[primary]?.[ext]?.includes(output)) return primary
  return Object.keys(matrix).find(key=>matrix[key][ext]?.includes(output))
}
export default function Converter({matrix,category='any',from='',to='',operation='',home=false}) {
  const navigate=useNavigate()
  const [files,setFiles]=useState([]), [input,setInput]=useState(from), [output,setOutput]=useState(to)
  const [options,setOptions]=useState({quality:85}), [error,setError]=useState(''), [editing,setEditing]=useState(false)
  const [result,setResult]=useState(null), [previewSource,setPreviewSource]=useState(null), [packing,setPacking]=useState(false), [batch,setBatch]=useState(false)
  const controllers=useRef(new Map()), stopBatch=useRef(false)
  const pdf=!!operation
  const sources=[...new Set(Object.entries(matrix).filter(([key])=>category==='any'||category===key).flatMap(([,group])=>Object.keys(group)))].sort()
  const outputs=optionsFor(matrix,category,input).sort()
  const active=files.some(file=>busy(file.status)) || batch
  const done=files.filter(file=>file.status==='done')
  const kind=category==='any'?(input?categoryFor(input):undefined):category
  const pdfRender=from==='pdf'&&['png','jpg','txt'].includes(to)
  const showSettings=!pdf && (['image','video','audio'].includes(kind)||files.some(row=>['image','video','audio'].includes(categoryFor(row.ext))))
  const set=(key,value)=>setOptions(prev=>({...prev,[key]:value}))
  function add(newFiles){
    if(!newFiles.length)return
    setError('')
    const allowedFiles=newFiles.filter(file=>matches(file,matrix,category)&&(!input||extension(file.name)===input)&&file.size>0&&file.size<=40*1024**2)
    const remaining=(pdf&&operation!=='merge'?1:pdf?10:30)-files.length
    if(allowedFiles.length!==newFiles.length)setError('Some files were skipped. Use a supported format and keep each file under 40 MB.')
    if(allowedFiles.length>remaining)setError(pdf&&operation!=='merge'?'This PDF tool accepts one document at a time.':'The file queue is full.')
    setFiles(prev=>[...prev,...allowedFiles.slice(0,Math.max(0,remaining)).map(file=>{
      const ext=extension(file.name), choices=optionsFor(matrix,category,ext)
      const target=choices.includes(output)?output:choices.find(x=>x!==ext)||choices[0]
      return {id:crypto.randomUUID(),file,ext,target,name:file.name.replace(/\.[^.]+$/,''),status:'ready'}
    })])
  }
  useEffect(()=>{
    const handler=event=>{if(event.target?.matches?.('input,textarea,[contenteditable]'))return;const pasted=[...(event.clipboardData?.files||[])];if(pasted.length)add(pasted)}
    window.addEventListener('paste',handler)
    return ()=>window.removeEventListener('paste',handler)
  })
  useEffect(()=>()=>{for(const controller of controllers.current.values())controller.abort()},[])
  function update(id,values){setFiles(prev=>prev.map(row=>row.id===id?{...row,...values}:row))}
  function setFormat(value){
    setOutput(value)
    if(value)setFiles(prev=>prev.map(row=>row.status==='ready'||row.status==='failed'?{...row,target:optionsFor(matrix,category,row.ext).includes(value)?value:row.target}:row))
  }
  async function convert(row,others=[]){
    const controller=new AbortController()
    controllers.current.set(row.id,controller)
    const out=pdf?(operation==='split'?'zip':'pdf'):row.target
    const group=category==='any'?sourceCategory(matrix,row.ext,out):category
    const inputs=[row,...others]
    try {
      let converted
      if(canConvertLocally(group,row.ext,out,options)){
        update(row.id,{status:'processing'})
        const blob=await convertLocal(row.file,row.ext,out,options,controller.signal)
        if(blob)converted={blob,filename:(row.name||'converted').replace(/[\\/:]/g,'_')+'.'+out}
      }
      converted ||= await runJob({files:inputs.map(item=>item.file),category:group,output:out,options,operation,name:operation==='merge'?'merged':row.name,signal:controller.signal,onUpdate:status=>inputs.forEach(item=>update(item.id,status))})
      inputs.forEach((item,index)=>update(item.id,{status:'done',...(index===0?converted:{})}))
      remember({...converted,file:row.file})
    }catch(err){
      inputs.forEach(item=>update(item.id,{status:err.name==='AbortError'?'cancelled':'failed',error:err.message}))
    }finally{controllers.current.delete(row.id)}
  }
  async function convertAll(){
    setError('')
    const rows=files.filter(row=>row.status!=='done'&&!busy(row.status))
    if(!rows.length)return
    if(pdf&&operation==='merge'){
      if(rows.length<2){setError('Add at least two PDFs to merge.');return}
      if(rows.reduce((sum,row)=>sum+row.file.size,0)>40*1024**2){setError('Keep combined PDFs under 40 MB.');return}
      await convert(rows[0],rows.slice(1))
      return
    }
    setBatch(true);stopBatch.current=false
    try{for(let i=0;i<rows.length&&!stopBatch.current;i+=2)await Promise.all(rows.slice(i,i+2).map(row=>convert(row)))}finally{setBatch(false)}
  }
  function move(id,offset){
    setFiles(prev=>{
      const list=[...prev], index=list.findIndex(row=>row.id===id), dest=index+offset
      if(dest<0||dest>=list.length)return prev
      ;[list[index],list[dest]]=[list[dest],list[index]]
      return list
    })
  }
  async function downloadAll(){
    setPacking(true)
    try{await saveZip(done.filter(row=>row.blob))}catch{setError('The ZIP could not be created. Download files individually.')}finally{setPacking(false)}
  }
  const previewUrl=useObjectUrl(result?.blob), sourceUrl=useObjectUrl(previewSource?.file)
  const sourceKind=previewSource&&categoryFor(previewSource.ext)
  const zipReady=done.some(row=>row.blob)
  const pending=files.some(row=>row.status!=='done')
  return <div className={'converter-shell'+(home?' home-converter':'')}>
    {(!home||files.length>0)&&<div className="converter-head"><span className="head-icon"><ArrowLeftRight size={17}/></span><strong>{pdf ? pdfOperations.find(([key])=>key===operation)?.[1] : files.length?'Conversion queue':'File converter'}</strong><span className="process-tag"><span/> {files.length?files.length+' '+(files.length===1?'file':'files'):'File settings'}</span></div>}
    <div className="converter-body">
      {!pdf&&<div className="format-strip"><div className="format-field"><span>From</span><Select label="Source format" options={[[ '', 'Auto detect'],...sources]} value={input} disabled={!!from||active||files.length>0} onChange={value=>{setInput(value);if(output&&!optionsFor(matrix,category,value).includes(output))setOutput('')}}/></div><ArrowRight size={17} className="format-arrow"/><div className="format-field"><span>{files.length>1?'Batch output':'To'}</span><Select label="Output format" options={[[ '', 'Select format'],...outputs]} value={output} onChange={setFormat} disabled={!!to||active}/></div>{showSettings&&<button className={'icon-btn setting-trigger'+(editing?' selected':'')} aria-label="Conversion settings" aria-expanded={editing} onClick={()=>setEditing(!editing)}><Settings2 size={19}/></button>}</div>}
      {pdfRender&&to!=='txt'&&<div className="conversion-settings pdf-settings input-grid"><Numeric label="Page number" min={1} max={500} value={options.page??1} onChange={value=>set('page',value)}/><Numeric label="Resolution" min={36} max={250} value={options.dpi??144} unit="DPI" onChange={value=>set('dpi',value)}/></div>}
      {editing&&<div className="conversion-settings"><ConversionSettings kinds={new Set([kind,...files.map(row=>categoryFor(row.ext))])} options={options} set={set}/></div>}
      {pdf&&<div className="conversion-settings pdf-settings">{!['merge','compress'].includes(operation)&&<Field label="Pages" hint="Leave blank for all pages. Enter ranges such as 1, 3-5."><input placeholder="All pages" value={options.pages||''} onChange={event=>set('pages',event.target.value)}/></Field>}{operation==='rotate'&&<Field label="Rotation"><Select label="Rotation" value={String(options.angle||90)} options={['90','180','270'].map(x=>[x,x+'°'])} onChange={value=>set('angle',value)}/></Field>}{operation==='watermark'&&<Field label="Watermark text"><input value={options.text||''} onChange={event=>set('text',event.target.value)} maxLength={100} placeholder="Watermark"/></Field>}{operation==='merge'&&<p className="muted">Add two or more PDFs. Use the row arrows to set the page order.</p>}{operation==='compress'&&<p className="muted">Repackages PDF objects without resampling images. Savings vary by file.</p>}</div>}
      <Picker onFiles={add} accept={(input?[input]:sources).map(x=>'.'+x).join(',')} current={files.length} compact={!!files.length} allowFolders={!pdf||operation==='merge'}>{(open,drag,openFolder)=>files.length?<div className="picker-actions"><button className="button small" onClick={open}><Plus size={16}/>{drag?'Drop files here':'Add files'}</button>{(!pdf||operation==='merge')&&<button className="button small" onClick={openFolder}><FolderPlus size={16}/>Add folder</button>}</div>:null}</Picker>
      {!files.length&&<div className="converter-drop-label">
        <span><ShieldCheck size={14}/> {home||kind==='image'?'Compatible images stay on this device':'Temporary server processing'}</span>
        {home&&<span className="paste-hint"><kbd className="keycap">{/Mac/.test(navigator.platform)?'⌘':'Ctrl'}</kbd><kbd className="keycap">V</kbd> to paste</span>}
        <span>Up to 40 MB per file</span>
      </div>}
      {error&&<Alert onClose={()=>setError('')}>{error}</Alert>}
      {!!files.length&&<div className="queue" aria-label="Conversion queue">{files.map((row,index)=><div className="queue-line" key={row.id}>
        <FileType name={row.file.name} category={categoryFor(row.ext)}/>
        <div className="queue-name"><strong title={row.file.name}>{row.file.name}</strong><small>{asBytes(row.file.size)}{row.blob&&' → '+asBytes(row.blob.size)}{row.status==='ready'&&!pdf&&canConvertLocally(category==='any'?sourceCategory(matrix,row.ext,row.target):category,row.ext,row.target,options)&&' · On device'}</small>{row.error&&row.status==='failed'&&<small className="row-error">{row.error}</small>}</div>
        {!pdf&&row.status!=='done'&&<Select label={'Output for '+row.file.name} disabled={active||!!to} value={row.target} options={optionsFor(matrix,category,row.ext)} onChange={target=>update(row.id,{target})}/>}
        <span aria-live="polite"><State value={row.status}/></span>
        <div className="row-actions">{row.status==='ready'&&['audio','video','pdf','image'].includes(categoryFor(row.ext))&&<button className="icon-btn source-preview-button" aria-label={'Preview source '+row.file.name} title="Preview source file" onClick={()=>setPreviewSource(row)}><Scan size={16}/></button>}{row.status==='done'&&row.blob&&<><button className="icon-btn" aria-label={'Preview '+row.filename} title="Preview output" onClick={()=>setResult(row)}><Scan size={16}/></button><button className="icon-btn" aria-label={'Download '+row.filename} title="Download" onClick={()=>saveFile(row.blob,row.filename)}><ArrowDownToLine size={17}/></button></>}
        {busy(row.status)&&controllers.current.has(row.id)&&<button className="icon-btn" title="Cancel conversion" aria-label={'Cancel '+row.file.name} onClick={()=>controllers.current.get(row.id)?.abort()}><CircleStop size={17}/></button>}
        {row.status==='failed'&&!pdf&&<button className="icon-btn" aria-label={'Retry '+row.file.name} title="Retry conversion" disabled={active} onClick={()=>convert(row)}><RotateCcw size={16}/></button>}
        {row.status==='ready'&&!pdf&&<button className="icon-btn rename-btn" title="Rename output" aria-label={'Rename output for '+row.file.name} onClick={()=>update(row.id,{rename:!row.rename})}><Settings2 size={16}/></button>}
        {operation==='merge'&&row.status==='ready'&&<><button className="icon-btn" aria-label={'Move '+row.file.name+' up'} disabled={index===0} onClick={()=>move(row.id,-1)}>↑</button><button className="icon-btn" aria-label={'Move '+row.file.name+' down'} disabled={index===files.length-1} onClick={()=>move(row.id,1)}>↓</button></>}
        {!active&&<button className="icon-btn" aria-label={'Remove '+row.file.name} title="Remove file" onClick={()=>setFiles(prev=>prev.filter(item=>item.id!==row.id))}><X size={17}/></button>}</div>
        {row.rename&&row.status==='ready'&&<label className="rename-field">Output name<input value={row.name} onChange={event=>update(row.id,{name:event.target.value})} maxLength={100}/></label>}
        {row.status==='uploading'&&<progress max="100" value={row.percent} aria-label={'Upload progress for '+row.file.name}/>}
        {row.status==='processing'&&row.seconds!=null&&<small className="processed-time">{Math.floor(row.seconds)} s of media processed</small>}
      </div>)}</div>}
    </div>
    {(!home||files.length>0)&&<div className="converter-footer"><span className={files.length?"footer-hint":"footer-hint paste-hint"}>{files.length?<><Layers3 size={15}/>{done.length?done.length+' complete':files.length+' in queue'}</>:<> <span className="keycap">{/Mac/.test(navigator.platform)?'⌘':'Ctrl'}</span> <span className="keycap">V</span> <span>to paste a file</span></>}</span><div className="footer-buttons">{active&&<button className="button small" onClick={()=>{stopBatch.current=true;for(const current of controllers.current.values())current.abort()}}>Cancel</button>}{zipReady&&<button className={'button'+(!pending?' primary':'')} disabled={packing} onClick={downloadAll}><FileArchive size={16}/>{packing?'Creating ZIP…':'Download ZIP'}</button>}{(!zipReady||pending)&&<button className="button primary convert-action" disabled={active||!pending} onClick={convertAll}>{active?'Converting…':pdf?'Run tool':'Convert'}<ArrowRight size={17}/></button>}</div></div>}
    {previewSource&&<Dialog title={previewSource.file.name} onClose={()=>setPreviewSource(null)}>{sourceKind==='video'||sourceKind==='audio'?<Suspense fallback={<p role="status">Loading media preview…</p>}><MediaPreview url={sourceUrl} video={sourceKind==='video'} options={options} onTrim={value=>{setOptions(current=>({...current,...value}));setEditing(true)}} onClose={()=>setPreviewSource(null)}/></Suspense>:sourceKind==='pdf'?<><Suspense fallback={<p role="status">Loading PDF preview…</p>}><PdfPreview blob={previewSource.file}/></Suspense><button className="button" onClick={()=>{passToVisualEditor({file:previewSource.file});navigate('/editor')}}><Layers3 size={16}/> Edit PDF visually</button></>:<img className="result-image" alt="Source image preview" src={sourceUrl}/>}</Dialog>}
    {result&&<Dialog title={result.filename} onClose={()=>setResult(null)}>{result.blob.type==='application/pdf'?<Suspense fallback={<p role="status">Loading PDF preview…</p>}><PdfPreview blob={result.blob}/></Suspense>:result.blob.type.startsWith('image/')?<img className="result-image" alt="Converted output" src={previewUrl}/>:result.blob.type.startsWith('video/')?<video className="result-image" src={previewUrl} controls/>:result.blob.type.startsWith('audio/')?<audio src={previewUrl} controls/>:<div className="empty"><FileText size={24}/><p>{result.filename} · {asBytes(result.blob.size)}</p></div>}<div className="dialog-actions">{result.blob.type==='application/pdf'&&<button className="button" onClick={()=>{passToVisualEditor({file:new File([result.blob],result.filename,{type:'application/pdf'})});navigate('/editor')}}><Layers3 size={16}/> Edit PDF visually</button>}<button className="button primary" onClick={()=>saveFile(result.blob,result.filename)}><ArrowDownToLine size={17}/>Download</button></div></Dialog>}
  </div>
}
function useObjectUrl(blob){
  const [url,setUrl]=useState('')
  useEffect(()=>{if(!blob)return;const next=URL.createObjectURL(blob);setUrl(next);return()=>URL.revokeObjectURL(next)},[blob])
  return url
}
function ConversionSettings({kinds,options,set}){
  return <>{kinds.has('image')&&<><Slider label="Image quality" min={1} value={options.quality} onChange={value=>set('quality',value)}/><div className="input-grid"><Numeric label="Maximum width" value={options.width} onChange={value=>set('width',value)} min={1} max={8192} unit="px"/><Numeric label="Maximum height" value={options.height} onChange={value=>set('height',value)} min={1} max={8192} unit="px"/></div><CheckBox label="Lossless WebP" checked={options.lossless} onChange={value=>set('lossless',value)}/><CheckBox label="Keep image metadata" checked={options.metadata} onChange={value=>set('metadata',value)}/></>}{(kinds.has('video')||kinds.has('audio'))&&<div className="input-grid"><Numeric label="Start time" value={options.start} onChange={value=>set('start',value)} unit="s"/><Numeric label="Duration" value={options.duration} onChange={value=>set('duration',value)} unit="s"/>{kinds.has('video')&&<><Numeric label="Maximum height" min={144} max={2160} value={options.height} onChange={value=>set('height',value)} unit="px"/><Numeric label="Frame rate" min={1} max={60} value={options.fps} onChange={value=>set('fps',value)} unit="fps"/><Numeric label="Compression (CRF)" min={15} max={38} value={options.crf} onChange={value=>set('crf',value)}/></>}<Numeric label="Audio bitrate" min={32} max={320} value={options.bitrate} onChange={value=>set('bitrate',value)} unit="kbps"/><Numeric label="Sample rate" min={8000} max={48000} value={options.sampleRate} onChange={value=>set('sampleRate',value)} unit="Hz"/><Numeric label="Volume" min={0} max={300} value={options.volume} onChange={value=>set('volume',value)} unit="%"/></div>}</>
}
const shortcuts=[
  ['/tools/pdf','PDF tools','Merge, split, and organize pages.',FileText],
  ['/batch','Batch converter','Convert multiple files at once.',FileArchive],
  ['/formats','Supported formats','See what you can convert.',ArrowLeftRight]
]
export function Home({matrix}){
  return <main className="home">
    <section className="home-hero" aria-labelledby="home-title">
      <div className="page home-workspace">
        <div className="home-intro">
          <h1 id="home-title">Files in the <span>right format.</span></h1>
          <p>Convert images, documents, video, and audio.</p>
        </div>
        <Converter matrix={matrix} home/>
      </div>
    </section>
    <section className="page home-tools" aria-labelledby="home-tools-title">
      <h2 id="home-tools-title">More file tools</h2>
      <div className="home-shortcuts">
        {shortcuts.map(([to,label,description,Icon])=><Link to={to} key={to}>
          <span className="home-shortcut-icon"><Icon size={18} aria-hidden="true"/></span>
          <span><strong>{label}</strong><small>{description}</small></span>
          <ArrowRight className="home-shortcut-arrow" size={16} aria-hidden="true"/>
        </Link>)}
      </div>
    </section>
  </main>
}
