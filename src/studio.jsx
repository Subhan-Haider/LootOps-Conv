import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDownToLine, ArrowLeft, ArrowLeftRight, Crop, Download, FlipHorizontal2, FlipVertical2, Image, Layers3, Lock, Maximize, Minus, Plus, Redo2, RotateCcw, Scan, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Stamp, Undo2, Unlock, X } from 'lucide-react'
import { asBytes, browserInput, extension } from '../shared/catalog.js'
import { Alert, Check, Dialog, Field, Numeric, Picker, Section, Select, Slider } from './ui.jsx'
import { remember, saveFile, saveZip } from './client.js'
import { passToVisualEditor } from './visual-source.js'
import { adjustmentFields, blankMark, canvasBlob, defaults, dimensions, encodeLocal, presets, renderImage, serverExport, sizes, units } from './image-engine.js'
import { cloneLayers, imageKinds, makeLayer, normalizeAngle, paintVisualLayers, readVisualImage, textKinds, uid } from './visual-model.js'
import { projectStudioLayers, reorderStudioLayers, storeStudioLayer } from './studio-objects.js'
import { studioLayerAssets, studioMarkGraphic } from './studio-watermark.js'
import { StudioLayers, StudioObjectToolbar } from './studio-object-controls.jsx'

const VisualCanvas=lazy(()=>import('./visual-canvas.jsx'))
const fitView={zoom:1,panX:0,panY:0}
const noLayers=[]
const insertOptions=[['','Add object'],['image','Image'],['text','Text'],['watermark','Watermark'],['signature','Typed signature'],['draw-signature','Draw signature'],['rectangle','Rectangle'],['circle','Ellipse'],['arrow','Arrow'],['star','Star sticker'],['check','Check sticker']]

const outputOptions=['webp','jpg','png','avif','pdf','ico','bmp','tiff','gif']
const imageMime='image/*'
const positionGrid=[['Top left',10,10],['Top center',50,10],['Top right',90,10],['Middle left',10,50],['Center',50,50],['Middle right',90,50],['Bottom left',10,90],['Bottom center',50,90],['Bottom right',90,90]]
const fileBase=file=>file.name.replace(/\.[^.]+$/,'')
function loadImage(url){
  return new Promise((resolve,reject)=>{
    const image=new window.Image()
    image.onload=()=>resolve(image)
    image.onerror=()=>reject(new Error('This image could not be decoded by your browser.'))
    image.src=url
  })
}

export default function Studio(){
  const [params]=useSearchParams(), navigate=useNavigate()
  const [entries,setEntries]=useState([]),[active,setActive]=useState(''),[error,setError]=useState('')
  const [busy,setBusy]=useState(false),[adding,setAdding]=useState(false),[view,setView]=useState('preview'),[split,setSplit]=useState(50),[canvasView,setCanvasView]=useState(fitView)
  const [rendered,setRendered]=useState(null),[measurement,setMeasurement]=useState(null),[status,setStatus]=useState('')
  const [selection,setSelection]=useState([]),[tool,setTool]=useState('select'),[inspector,setInspector]=useState('settings')
  const [grid,setGrid]=useState(false),[rulers,setRulers]=useState(false),[snap,setSnap]=useState(true)
  const [crop,setCrop]=useState(false),[editingText,setEditingText]=useState(null)
  const pane=useRef(null), canvasRef=useRef(null), controller=useRef(null), urls=useRef([]), auto=useRef(false)
  const objectInput=useRef(null), viewport=useRef(null), imported=useRef(new Map())
  const selected=entries.find(item=>item.id===active)||entries[0]
  const s=selected?.settings||defaults
  const storedLayers=s.layers||noLayers
  const backgroundKey=JSON.stringify({...s,layers:undefined,marks:undefined})
  const viewDims=rendered?.source===selected?.id&&rendered?.key===backgroundKey?rendered:null
  const page=useMemo(()=>viewDims?{
    id:viewDims.source,width:viewDims.width,height:viewDims.height,
    layers:projectStudioLayers(storedLayers,viewDims.width,viewDims.height)
  }:null,[viewDims,storedLayers])
  const assets=useMemo(()=>studioLayerAssets(storedLayers,imported.current),[storedLayers])
  const picked=page?.layers.filter(layer=>selection.includes(layer.id))||[]
  const ready=!!viewDims
  const zoom=Math.round(canvasView.zoom*100)
  const outputBytes=measurement?.page===page?measurement.bytes:null
  const markBusy=busy||adding
  useEffect(()=>()=>{urls.current.forEach(url=>URL.revokeObjectURL(url));for(const image of imported.current.values())image.close();controller.current?.abort()},[])
  useEffect(()=>{setSelection([]);setCrop(false);setCanvasView(fitView);setTool('select')},[selected?.id])
  async function add(files){
    if(!files.length)return
    setAdding(true);setError('')
    const next=[]
    for(const file of files.slice(0,Math.max(0,20-entries.length))){
      if(!browserInput.includes(extension(file.name))||!file.size||file.size>40*1024**2){setError('Use JPG, PNG, WebP, AVIF, GIF, or BMP images up to 40 MB.');continue}
      const url=URL.createObjectURL(file)
      try {
        const image=await loadImage(url)
        if(image.naturalWidth*image.naturalHeight>32e6||Math.max(image.naturalWidth,image.naturalHeight)>8192)throw Error('Use images up to 32 megapixels and 8192 px per side.')
        urls.current.push(url)
        next.push({id:crypto.randomUUID(),image,url,file,settings:defaults,name:fileBase(file),past:[],future:[]})
      }catch(err){URL.revokeObjectURL(url);setError(err.message)}
    }
    if(files.length>20-entries.length)setError('The studio accepts up to 20 images at once.')
    if(next.length){setEntries(current=>[...current,...next]);setActive(next[0].id)}
    setAdding(false)
  }
  async function example(){
    setAdding(true)
    try {
      const response=await fetch('/alpine-lake.jpg')
      if(!response.ok)throw Error('The sample image could not be loaded.')
      await add([new File([await response.blob()],'alpine-lake.jpg',{type:'image/jpeg'})])
    }catch(err){setError(err.message)}finally{setAdding(false)}
  }
  useEffect(()=>{if(params.get('sample')==='1'&&!auto.current){auto.current=true;example()}},[params])
  useEffect(()=>{
    const paste=event=>{
      if(event.target?.matches?.('input,textarea,[contenteditable]'))return
      const files=[...(event.clipboardData?.files||[])]
      if(files.length&&!markBusy){
        if(page&&viewport.current?.contains(event.target))void addObjectImage(files[0])
        else add(files)
      }
    }
    window.addEventListener('paste',paste)
    return()=>window.removeEventListener('paste',paste)
  })
  function change(values,id=selected?.id){
    setEntries(current=>current.map(item=>{
      if(item.id!==id)return item
      const patch=typeof values==='function'?values(item.settings):values
      return {...item,settings:{...item.settings,...patch},past:[...item.past,item.settings].slice(-65),future:[]}
    }))
  }
  function undo(redo=false){
    setEntries(current=>current.map(item=>{
      if(item.id!==selected?.id)return item
      const stack=redo?item.future:item.past
      if(!stack.length)return item
      return { ...item, settings:stack.at(-1), past:redo?[...item.past,item.settings]:stack.slice(0,-1), future:redo?stack.slice(0,-1):[...item.future,item.settings] }
    }))
  }
  function selectObjects(ids){
    setSelection(ids)
    setCrop(false)
  }
  function selectObject(id,extend=false){
    selectObjects(extend?(selection.includes(id)?selection.filter(item=>item!==id):[...selection,id]):[id])
    setView('preview')
    setTool('select')
  }
  function changeLayers(update,id=selected?.id){
    change(settings=>({layers:update(settings.layers||noLayers)}),id)
  }
  function appendObject(layer,target=page){
    const item=storeStudioLayer(layer,target.width,target.height)
    changeLayers(layers=>[...layers,item],target.id)
    selectObjects([item.id])
    setView('preview')
    setTool('select')
    setInspector('layers')
  }
  function updateObjects(changes){
    if(!page)return
    const patches=new Map(changes.map(patch=>[patch.id,patch]))
    changeLayers(layers=>projectStudioLayers(layers,page.width,page.height).map(layer=>{
      const patch=patches.get(layer.id)
      if(!patch)return storeStudioLayer(layer,page.width,page.height)
      const scale=Math.min((patch.w??layer.w)/layer.w,(patch.h??layer.h)/layer.h)
      const details=scale!==1?{fontSize:layer.fontSize*scale,strokeWidth:layer.strokeWidth*scale}:{}
      return storeStudioLayer({...layer,...details,...patch},page.width,page.height)
    }))
  }
  function patchObject(id,patch){
    updateObjects([{id,...patch}])
  }
  function addWatermark(mark={...blankMark}){
    if(!page)return
    const size=Math.min(page.width,page.height)
    const graphic=studioMarkGraphic(mark)
    appendObject(makeLayer(mark.image?'logo':'image',page,{
      src:uid(),mark,name:mark.logo||'Watermark',x:page.width/2,y:page.height/2,
      w:graphic.width*size,h:graphic.height*size,angle:mark.rotate,opacity:mark.opacity/100
    }))
  }
  async function addObjectImage(file,point){
    if(!file||!page)return
    if(file.size>40*1024**2){setError('Use an object image under 40 MB.');return}
    const target=page
    try{
      const image=await readVisualImage(file)
      const src=uid()
      imported.current.set(src,image)
      const scale=Math.min(target.width*.42/image.width,target.height*.42/image.height)
      appendObject(makeLayer('image',target,{src,name:file.name,w:image.width*scale,h:image.height*scale,...point}),target)
    }catch(err){setError(err.message)}
  }
  async function addLogo([file]){
    if(!file||!page)return
    if(file.size>5*1024**2){setError('Use a logo smaller than 5 MB.');return}
    const url=URL.createObjectURL(file)
    try{
      const image=await loadImage(url)
      if(image.naturalWidth*image.naturalHeight>8e6)throw Error('Use a logo under 8 megapixels.')
      urls.current.push(url)
      addWatermark({...blankMark,text:'',logo:file.name,image,size:12})
    }catch(err){URL.revokeObjectURL(url);setError(err.message)}
  }
  function insertObject(kind){
    if(!kind||!page)return
    if(kind==='image'){objectInput.current?.click();return}
    if(kind==='watermark'){addWatermark();return}
    if(kind==='draw-signature'){setView('preview');setTool('signature');selectObjects([]);return}
    appendObject(makeLayer(kind,page))
  }
  function editObject(id){
    const layer=page?.layers.find(item=>item.id===id&&!item.locked)
    if(layer&&(textKinds.has(layer.kind)||(layer.mark&&!layer.mark.image))){
      setEditingText({id,text:layer.mark?.text??layer.text})
    }
  }
  function editMark(layer,patch){
    const mark={...layer.mark,...patch}
    const previous=studioMarkGraphic(layer.mark)
    const next=studioMarkGraphic(mark)
    const changeMark={mark,src:uid(),w:layer.w*next.width/previous.width,h:layer.h*next.height/previous.height}
    if(patch.opacity!=null)changeMark.opacity=mark.opacity/100
    if(patch.rotate!=null)changeMark.angle=mark.rotate
    if(patch.x!=null)changeMark.x=page.width*mark.x/100
    if(patch.y!=null)changeMark.y=page.height*mark.y/100
    patchObject(layer.id,changeMark)
  }
  function toggleMarkTiles(layer,repeat){
    changeLayers(layers=>{
      const remaining=layers.filter(item=>item.tileOf!==layer.id)
      if(!repeat)return remaining
      const original=remaining.find(item=>item.id===layer.id)
      const copies=[.2,.5,.8].flatMap(x=>[.2,.5,.8].filter(y=>x!==.5||y!==.5).map(y=>({
        ...original,id:uid(),x,y,tileOf:layer.id
      })))
      return [...remaining.map(item=>item.id===layer.id?{...item,x:.5,y:.5}:item),...copies]
    })
  }
  function objectAction(action,id){
    if(!page)return
    const current=id?page.layers.filter(item=>item.id===id):picked
    const unlocked=current.filter(item=>!item.locked)
    if(action==='crop'){setCrop(!crop);return}
    if(action==='lock'||action==='hide'){
      const key=action==='lock'?'locked':'hidden'
      const value=!current.every(item=>item[key])
      updateObjects(current.map(item=>({id:item.id,[key]:value})))
      return
    }
    if(action==='duplicate'){
      const copies=cloneLayers(current,12).map(item=>({...item,locked:false,tileOf:undefined}))
      changeLayers(layers=>[...layers,...copies.map(item=>storeStudioLayer(item,page.width,page.height))])
      selectObjects(copies.map(item=>item.id))
      return
    }
    const ids=unlocked.map(item=>item.id)
    if(!ids.length)return
    if(action==='delete'){
      changeLayers(layers=>layers.filter(item=>!ids.includes(item.id)))
      selectObjects(selection.filter(item=>!ids.includes(item)))
      return
    }
    if(action==='rotate'||action==='flipX'||action==='flipY'){
      updateObjects(unlocked.map(item=>action==='rotate'?{id:item.id,angle:normalizeAngle(item.angle+90)}:{id:item.id,[action]:!item[action]}))
      return
    }
    changeLayers(layers=>reorderStudioLayers(layers,ids,action))
  }
  function reorderObjects(id,targetId){
    changeLayers(layers=>{
      const from=layers.findIndex(item=>item.id===id)
      const to=layers.findIndex(item=>item.id===targetId)
      if(from<0||to<0||from===to)return layers
      const ordered=[...layers]
      const [item]=ordered.splice(from,1)
      ordered.splice(to,0,item)
      return ordered
    })
  }
  useEffect(()=>{
    if(!selected){setRendered(null);return}
    let ignore=false
    const timer=setTimeout(()=>{
      try{
        const result=renderImage(selected.image,{...JSON.parse(backgroundKey),marks:[]},1800)
        if(!ignore)setRendered({...result,source:selected.id,key:backgroundKey})
      }catch(err){if(!ignore){setRendered(null);setError(err.message)}}
    },85)
    return()=>{ignore=true;clearTimeout(timer)}
  },[selected?.id,backgroundKey])
  const composite=useMemo(()=>{
    if(!page)return null
    if(!page.layers.length)return viewDims.canvas
    const canvas=document.createElement('canvas')
    canvas.width=viewDims.canvas.width
    canvas.height=viewDims.canvas.height
    canvas.getContext('2d').drawImage(viewDims.canvas,0,0)
    return paintVisualLayers(canvas,page,1,assets)
  },[page,viewDims,assets])
  useEffect(()=>{
    if(!composite||viewDims.scaled||serverExport(s))return
    let ignore=false
    const timer=setTimeout(async()=>{
      try{
        const encoded=await encodeLocal(composite,s)
        const decoded=['jpg','webp','png'].includes(s.format)?await loadImageFromBlob(encoded):null
        if(!ignore)setMeasurement({page,bytes:encoded.size,decoded})
      }catch{/* The export action reports encoder errors. */}
    },100)
    return()=>{ignore=true;clearTimeout(timer)}
  },[composite,page,viewDims,s])
  useEffect(()=>{
    const node=canvasRef.current
    if(!node||!composite)return
    node.width=composite.width
    node.height=composite.height
    node.getContext('2d').drawImage(measurement?.page===page&&measurement.decoded||composite,0,0)
  },[composite,measurement,page,view])
  useEffect(()=>{
    if(!page||view!=='preview')return
    function keyboard(event){
      if(event.target?.closest?.('input,textarea,select,[contenteditable],dialog'))return
      const key=event.key.toLowerCase()
      const modifier=event.ctrlKey||event.metaKey
      if(modifier&&(key==='z'||key==='y')){
        event.preventDefault();undo(key==='y'||event.shiftKey);return
      }
      if(modifier&&key==='d'&&picked.length){
        event.preventDefault();objectAction('duplicate');return
      }
      if(key==='escape'){selectObjects([]);setTool('select');return}
      if(!picked.length||modifier||event.altKey)return
      if(key==='delete'||key==='backspace'){
        event.preventDefault();objectAction('delete');return
      }
      if(!key.startsWith('arrow')||event.target?.closest?.('button'))return
      const step=event.shiftKey?10:1
      const dx=key==='arrowleft'?-step:key==='arrowright'?step:0
      const dy=key==='arrowup'?-step:key==='arrowdown'?step:0
      event.preventDefault()
      const changes=picked.filter(layer=>!layer.locked).map(layer=>({id:layer.id,x:layer.x+dx,y:layer.y+dy}))
      if(changes.length)updateObjects(changes)
    }
    window.addEventListener('keydown',keyboard)
    return()=>window.removeEventListener('keydown',keyboard)
  })
  function updateDimension(key,value){
    const values={[key]:value}
    if(s.ratio&&value&&selected){
      const {aw,ah}=dimensions(selected.image,s)
      const other=key==='width'?'height':'width'
      values[other]=String(Math.round(Number(value)*(key==='width'?ah/aw:aw/ah)*100)/100)
    }
    change(values)
  }
  function setUnit(unit){
    const pixels=s.unit==='px'?1:s.dpi/units[s.unit]
    const next=unit==='px'?1:s.dpi/units[unit]
    change({unit,width:s.width?String(+(s.width*pixels/next).toFixed(2)):'',height:s.height?String(+(s.height*pixels/next).toFixed(2)):''})
  }
  function applyPreset(value){
    if(value==='original'){change({mode:'original',width:'',height:'',scale:100});return}
    if(!value)return
    const [width,height]=value.split('#')[0].split('x')
    change({mode:'pad',width,height,unit:'px'})
  }
  function applyAll(){
    setEntries(current=>current.map(item=>item.id===selected.id?item:{...item,settings:s,past:[...item.past,item.settings].slice(-65),future:[]}))
    setStatus('Settings applied to '+entries.length+' images.')
  }
  async function exportImages(all=false){
    if(!selected)return
    const jobs=all?entries:[selected], exported=[]
    controller.current=new AbortController()
    const {signal}=controller.current
    setError('');setBusy(true)
    for(const [index,item] of jobs.entries()){
      if(signal.aborted)break
      setStatus('Exporting '+(index+1)+' of '+jobs.length+'…')
      try{
        const opt=item.settings
        const {canvas:target,width,height}=renderImage(item.image,{...opt,marks:[]})
        const layers=opt.layers||noLayers
        paintVisualLayers(target,{width,height,layers:projectStudioLayers(layers,width,height)},1,studioLayerAssets(layers,imported.current))
        const {encodeStudio}=await import('./studio-export.js')
        const result={blob:await encodeStudio(target,opt),filename:(item.name||'image').replace(/[\\/:]/g,'_')+'.'+opt.format}
        if(signal.aborted)break
        exported.push(result);await remember({...result,file:item.file})
      }catch(err){if(!signal.aborted)setError('Could not export '+item.file.name+'. '+err.message)}
    }
    try{
      if(exported.length){
        if(all)await saveZip(exported,'lootops-convert-images.zip')
        else saveFile(exported[0].blob,exported[0].filename)
        setStatus(exported.length+' '+(exported.length===1?'image':'images')+' exported.')
      }else setStatus('')
    }catch(err){setError(err.message)}finally{setBusy(false)}
  }
  async function openVisual(){
    if(!selected)return
    setBusy(true)
    try{
      const {canvas:target,width,height}=renderImage(selected.image,{...s,marks:[]})
      const blob=await canvasBlob(target,'image/png')
      const file=new File([blob],(selected.name||'image')+'.png',{type:'image/png'})
      const layers=projectStudioLayers(storedLayers,width,height)
      const clonedAssets=new Map()
      try{
        for(const [id,image] of assets)clonedAssets.set(id,await createImageBitmap(image))
      }catch(err){for(const image of clonedAssets.values())image.close();throw err}
      passToVisualEditor({file,layers,assets:clonedAssets})
      navigate('/editor')
    }catch(err){setError(err.message)}finally{setBusy(false)}
  }
  function setZoom(value){
    setCanvasView(current=>({zoom:(typeof value==='function'?value(Math.round(current.zoom*100)):value)/100,panX:0,panY:0}))
  }
  const previewSize=usePreviewSize(pane)
  const ratio=viewDims?viewDims.width/viewDims.height:1.5
  const fitW=Math.max(100,Math.min(previewSize.width-44,(previewSize.height-60)*ratio,viewDims?.width||1440))
  const stageWidth=fitW*zoom/100
  const selectedMark=picked.length===1&&picked[0].mark?picked[0]:null
  const cropLayer=crop&&picked.length===1&&imageKinds.has(picked[0].kind)?picked[0]:null
  return <main className={'studio-page'+(!selected?' studio-intro-page':'')}><div className="studio-top"><div><Link to="/" className="icon-btn" title="Back to converter" aria-label="Back to converter"><ArrowLeft size={19}/></Link><div className="studio-title"><h1>Image Studio</h1>{selected?<span className="studio-filename" title={selected.file.name}>{selected.file.name}</span>:<p>Resize, adjust, and export images.</p>}</div></div><div className="studio-history"><div className="studio-undo-group"><button className="icon-btn" disabled={!selected?.past.length||busy} title="Undo" aria-label="Undo" onClick={()=>undo()}><Undo2 size={18}/></button><button className="icon-btn" disabled={!selected?.future.length||busy} title="Redo" aria-label="Redo" onClick={()=>undo(true)}><Redo2 size={18}/></button></div><button className="button small studio-visual-link" aria-label="Visual editor for current image" title="Edit on visual canvas" disabled={!selected||busy} onClick={openVisual}><Layers3 size={15}/><span>Visual editor</span></button><button className="button small studio-reset" aria-label="Reset edits" title="Reset edits" disabled={!selected||busy} onClick={()=>{change(defaults);setError('');setZoom(100)}}><RotateCcw size={15}/><span>Reset</span></button>{selected&&<button className="button primary studio-mobile-export" disabled={busy||!ready} onClick={()=>exportImages()}><ArrowDownToLine size={16}/>{busy?'Exporting…':'Export'}</button>}</div></div>
  {error&&<div className="studio-alert"><Alert onClose={()=>setError('')}>{error}</Alert></div>}
  <div className={'studio-grid'+(!selected?' studio-grid-empty':'')}>
    <aside className="file-rail" aria-label="Image files"><div className="rail-head"><strong>Files</strong><span>{entries.length}</span></div><Picker onFiles={files=>!markBusy&&add(files)} accept={imageMime} compact>{open=><button className="button small" disabled={markBusy} onClick={open}><Plus size={16}/> Add images</button>}</Picker><div className="rail-list">{entries.map(item=><div key={item.id} className={'rail-row'+(selected?.id===item.id?' active':'')}><button className="rail-file" title={item.file.name} aria-pressed={selected?.id===item.id} onClick={()=>{setActive(item.id);selectObjects([])}}><img src={item.url} alt=""/><span><strong>{item.file.name}</strong><small>{asBytes(item.file.size)}</small></span></button><button className="icon-btn rail-remove" aria-label={'Remove '+item.file.name} disabled={busy} onClick={()=>{selectObjects([]);URL.revokeObjectURL(item.url);setEntries(current=>current.filter(entry=>entry.id!==item.id))}}><X size={14}/></button></div>)}</div>{entries.length>1&&<button className="button small apply-all" onClick={applyAll} disabled={busy}><Layers3 size={15}/> Apply to all</button>}</aside>
    <section className="preview-column" aria-label="Image preview"><div className="preview-bar"><div className="segment" aria-label="Preview mode">{[['preview','Edited'],['original','Original'],['compare','Compare']].map(([key,label])=><button className={view===key?'active':''} aria-pressed={view===key} disabled={!selected} key={key} onClick={()=>setView(key)}>{key==='compare'&&<ArrowLeftRight size={14}/>} {label}</button>)}</div>{selected&&<span className="render-label" aria-live="polite">{ready?'Preview ready':'Rendering…'}</span>}</div>
    {selected&&view==='preview'&&<div className="studio-canvas-options">
      <input type="file" ref={objectInput} accept={imageMime} hidden onChange={event=>{const [file]=event.target.files;event.target.value='';void addObjectImage(file)}}/>
      <Select label="Add object" options={insertOptions} value="" onChange={insertObject} disabled={!page||busy}/>
      <div className="studio-canvas-toggles" role="group" aria-label="Canvas options">
        {[['Grid',grid,setGrid],['Rulers',rulers,setRulers],['Snap',snap,setSnap]].map(([label,value,set])=><button key={label} type="button" className="button small" aria-pressed={value} onClick={()=>set(!value)}>{label}</button>)}
      </div>
      {tool==='signature'&&<button type="button" className="button small" onClick={()=>setTool('select')}>Cancel signature</button>}
    </div>}
    <div className={'preview-stage'+(selected?' image-loaded':'')+(selected&&view==='preview'?' studio-object-stage':'')} ref={pane}>
      {selected&&view==='preview'?<Suspense fallback={<p className="studio-canvas-loading" role="status">Opening canvas…</p>}>
        {page&&<VisualCanvas page={page}
          background={!page.layers.length&&measurement?.page===page&&measurement.decoded||viewDims.canvas}
          assets={assets} selection={selection} onSelect={selectObjects} onUpdate={updateObjects}
          onDraw={values=>appendObject(makeLayer('drawing',page,values))} onEdit={editObject}
          view={canvasView} onView={setCanvasView} tool={tool} grid={grid} rulers={rulers} snapGrid={grid&&snap} snapObjects={snap}
          onFileDrop={(files,point)=>void addObjectImage(files[0],point)} viewportRef={viewport} sourceType="image"/>
        }
        {!!picked.length&&<div className="studio-floating-tools">
          <StudioObjectToolbar picked={picked} onAction={objectAction} cropLayer={cropLayer}
            onPatch={patch=>updateObjects(picked.filter(layer=>!layer.locked).map(layer=>({id:layer.id,...patch})))}
            onCrop={value=>cropLayer&&patchObject(cropLayer.id,{crop:value})} onCloseCrop={()=>setCrop(false)}/>
        </div>}
      </Suspense>:selected?<div className="stage-scroller"><div className="preview-frame" style={{width:stageWidth,height:stageWidth/ratio}}>
        <canvas ref={canvasRef} className={'render-canvas'+(view==='original'?' hidden-layer':'')} aria-label="Edited image"/>
        {view!=='preview'&&<img src={selected.url} alt="Original preview" className="original-layer" style={view==='compare'?{clipPath:'inset(0 '+(100-split)+'% 0 0)'}:{}}/>}
        {view==='compare'&&<><span className="compare-label left">Original</span><span className="compare-label right">Edited</span><span className="split-line" style={{left:split+'%'}}><span><ArrowLeftRight size={16}/></span></span><input className="split-input" aria-label="Before and after divider" type="range" min={0} max={100} value={split} onChange={event=>setSplit(+event.target.value)}/></>}
      </div></div>:<div className="studio-empty">
        <Picker accept={imageMime} onFiles={files=>!markBusy&&add(files)}>{(open,drag)=><>
          <span className="upload-icon"><Image size={27} strokeWidth={1.8}/></span>
          <strong>{drag?'Drop to open images':'Open an image'}</strong>
          <span className="drop-hint">Drag, drop, or paste images to start editing.</span>
          <button className="button primary" disabled={markBusy} onClick={open}><Plus size={18}/>{adding?'Opening…':'Choose images'}</button>
          <small className="studio-upload-formats">JPG, PNG, WebP, AVIF, GIF, BMP</small>
        </>}</Picker>
      </div>}
    </div>
    <div className="preview-footer"><span>{viewDims?viewDims.width+' × '+viewDims.height+' px':selected?'Calculating size…':'Image preview'}</span><div className="zoom-tools"><button className="icon-btn small" aria-label="Zoom out" disabled={!selected||zoom<=25} onClick={()=>setZoom(v=>Math.max(25,v-25))}><Minus size={16}/></button><button className="button small zoom-value" title="Fit to screen" aria-label="Fit to screen" disabled={!selected} onClick={()=>setZoom(100)}>{zoom===100?'Fit':zoom+'%'}</button><button className="icon-btn small" aria-label="Zoom in" disabled={!selected||zoom>=250} onClick={()=>setZoom(v=>v+25)}><Plus size={16}/></button><span className="toolbar-divider"/><button className="icon-btn small" aria-label="Fullscreen preview" disabled={!selected} onClick={()=>document.fullscreenElement?document.exitFullscreen():pane.current?.requestFullscreen()?.catch(()=>setError('Fullscreen is unavailable.'))}><Maximize size={16}/></button></div></div>
    </section>
    <aside className="studio-inspector" aria-label="Image settings and layers"><div className="inspector-head studio-inspector-tabs" role="group" aria-label="Inspector">
      <button type="button" aria-pressed={inspector==='settings'} onClick={()=>setInspector('settings')}><SlidersHorizontal size={16}/> Image settings</button>
      <button type="button" aria-pressed={inspector==='layers'} onClick={()=>setInspector('layers')}><Layers3 size={16}/> Layers</button>
    </div>
    {selected?<><div className="inspector-scroll" hidden={inspector!=='settings'}><Section title="Export format" icon={Download} initial summary={s.format.toUpperCase()}><Field label="Format"><Select label="Export format" options={outputOptions} value={s.format} onChange={format=>change({format})}/></Field><Field label="Output name"><input value={selected.name} onChange={event=>setEntries(current=>current.map(item=>item.id===selected.id?{...item,name:event.target.value}:item))} maxLength={100}/></Field>{['jpg','webp','avif'].includes(s.format)&&!(s.format==='webp'&&s.lossless)&&<><Slider label="Quality" min={1} value={s.quality} onChange={quality=>change({quality})}/><div className="quality-presets">{[[100,'Maximum'],[85,'Balanced'],[55,'Smallest']].map(([quality,label])=><button key={quality} className={'button small'+(quality===s.quality?' selected':'')} onClick={()=>change({quality})}>{label}</button>)}</div></>}{s.format==='webp'&&<Check label="Lossless" checked={s.lossless} onChange={lossless=>change({lossless})}/>}</Section>
    <Section title="Resize" icon={Scan} summary={s.mode==='original'?'Original':null}><Field label="Resize mode"><Select label="Resize mode" value={s.mode} onChange={mode=>change({mode})} options={[[ 'original','Original size'],['pad','Custom size · pad'],['stretch','Custom size · stretch'],['fit','Fit within bounds'],['fill','Fill · crop'],['circle','Circular crop']]}/></Field><Field label="Dimensions preset"><Select label="Dimensions preset" value="" onChange={applyPreset} options={sizes.map(([key,label],index)=>[key?(key==='original'?key:key+'#'+index):key,label]).map(([key,label])=>[key,label]).filter(Boolean)}/></Field>
    {s.mode==='original'?<Slider label="Scale" min={10} max={200} value={s.scale} onChange={scale=>change({scale})}/>:<><div className="size-inputs"><Numeric label="Width" value={s.width} onChange={v=>updateDimension('width',v)} min={0.01} max={8192} step={s.unit==='px'?1:0.01}/><button className="icon-btn size-lock" aria-label={s.ratio?'Unlock aspect ratio':'Lock aspect ratio'} aria-pressed={s.ratio} onClick={()=>change({ratio:!s.ratio})}>{s.ratio?<Lock size={16}/>:<Unlock size={16}/>}</button><Numeric label="Height" value={s.height} onChange={v=>updateDimension('height',v)} min={0.01} max={8192} step={s.unit==='px'?1:0.01}/></div><Field label="Units"><Select label="Units" options={Object.keys(units)} value={s.unit} onChange={setUnit}/></Field><Field label="Alignment"><Select label="Alignment" options={['center','top','bottom','left','right'].map(x=>[x,x[0].toUpperCase()+x.slice(1)])} value={s.align} onChange={align=>change({align})}/></Field><Check label="Prevent enlargement" checked={s.prevent} onChange={prevent=>change({prevent})}/></>}
    </Section>
    <Section title="Transform" icon={Crop}><div className="transform-actions"><button className="button small" onClick={()=>change({rotate:(+s.rotate+90)%360})}><RotateCcw size={15}/>90°</button><button className="icon-btn" aria-label="Flip horizontally" aria-pressed={s.flipX} onClick={()=>change({flipX:!s.flipX})}><FlipHorizontal2 size={17}/></button><button className="icon-btn" aria-label="Flip vertically" aria-pressed={s.flipY} onClick={()=>change({flipY:!s.flipY})}><FlipVertical2 size={17}/></button></div><Numeric label="Rotation" min={-360} max={360} value={s.rotate} unit="°" onChange={rotate=>change({rotate})}/><Field label="Crop ratio"><Select label="Crop ratio" options={[[ 'none','None'],['custom','Custom crop'],['1:1','Square'],['4:3','4:3'],['16:9','16:9'],['9:16','9:16']]} value={s.crop} onChange={crop=>change({crop})}/></Field>{s.crop==='custom'&&<>{[['cropX','Crop left'],['cropY','Crop top'],['cropW','Crop width'],['cropH','Crop height']].map(([key,label])=><Slider key={key} label={label} min={key==='cropW'||key==='cropH'?1:0} max={key==='cropX'||key==='cropY'?99:100} value={s[key]} onChange={value=>change({[key]:value})}/>)}</>}<Slider label="Corner radius" max={200} suffix=" px" value={s.round} onChange={round=>change({round})}/><Slider label="Border width" max={100} suffix=" px" value={s.border} onChange={border=>change({border})}/>{!!s.border&&<Color label="Border color" value={s.borderColor} onChange={borderColor=>change({borderColor})}/>}</Section>
    <Section title="Auto-crop padding" icon={Scan}><Check label="Trim edges" checked={s.trim} onChange={trim=>change({trim})}/>{s.trim&&<><Slider label="Color tolerance" value={s.tolerance} onChange={tolerance=>change({tolerance})}/><Slider label="Transparency threshold" max={255} suffix="" value={s.threshold} onChange={threshold=>change({threshold})}/><Numeric label="Keep padding" unit="px" max={1000} value={s.padding} onChange={padding=>change({padding:Number(padding)})}/></>}</Section>
    <Section title="Filters & adjustments" icon={Sparkles}><div className="filter-grid">{Object.entries(presets).map(([name,filter])=><button className={'filter-tile'+(s.filter===name?' active':'')} aria-pressed={s.filter===name} key={name} onClick={()=>change({filter:name})}><img alt="" src={selected.url} style={{filter}}/><span>{name}</span></button>)}</div>{s.filter!=='Original'&&<Slider label="Filter intensity" value={s.intensity} onChange={intensity=>change({intensity})}/>}<button className="text-action" onClick={()=>change({filter:'Original',adjust:defaults.adjust,intensity:100})}>Reset filters</button>{adjustmentFields.map(([key,label,min,max,suffix])=><Slider key={key} label={label} value={s.adjust[key]} min={min} max={max} suffix={suffix} reset={defaults.adjust[key]} onChange={value=>change({adjust:{...s.adjust,[key]:value}})}/>)}</Section>
    <Section title="Watermark" className="studio-watermark-details" icon={Stamp} summary={page?.layers.some(layer=>layer.mark)?String(page.layers.filter(layer=>layer.mark&&!layer.tileOf).length):null}>
      <div className="mark-actions">
        <button className="button small" disabled={!page} onClick={()=>{addWatermark();setInspector('settings')}}><Plus size={15}/> Add text</button>
        <Picker onFiles={addLogo} accept=".png,.jpg,.jpeg,.webp" multiple={false} compact>{open=><button className="button small" disabled={!page} onClick={open}><Image size={15}/> Add logo</button>}</Picker>
      </div>
      {selectedMark?<StudioWatermarkSettings layer={selectedMark} page={page} onChange={patch=>editMark(selectedMark,patch)} onTiles={value=>toggleMarkTiles(selectedMark,value)}/>:
        <p className="muted">Select a watermark on the canvas to edit its style.</p>}
    </Section>
    <Section title="Advanced export" icon={Settings2}><Check label="Transparent background" checked={s.transparent&&!['jpg','bmp'].includes(s.format)} onChange={transparent=>change({transparent})}/><Color label="Background color" value={s.background} onChange={background=>change({background})}/>{s.format==='jpg'&&<Check label="Progressive JPEG" checked={s.progressive} onChange={progressive=>change({progressive})}/>}
    {s.format==='png'&&<Slider min={0} max={9} label="PNG compression" value={s.compression} suffix="" onChange={compression=>change({compression})}/>}
    {s.format==='pdf'&&<><Field label="Page size"><Select label="PDF page size" value={s.pdfSize} options={[[ 'image','Match image'],['a4','A4'],['letter','US Letter']]} onChange={pdfSize=>change({pdfSize})}/></Field><Field label="Orientation"><Select label="Orientation" value={s.pdfOrientation} options={[[ 'portrait','Portrait'],['landscape','Landscape']]} onChange={pdfOrientation=>change({pdfOrientation})}/></Field><Numeric label="Margins" unit="pt" max={200} value={s.pdfMargin} onChange={pdfMargin=>change({pdfMargin})}/></>}
    <Numeric label="DPI for physical units and PDF sizing" value={s.dpi} min={1} max={1200} onChange={value=>change({dpi:Math.max(1,Math.min(1200,Number(value)||96))})}/><p className="muted">Exports remove source metadata. GIF exports a single frame.</p></Section></div>
    <div className="inspector-scroll" hidden={inspector!=='layers'}>
      <StudioLayers layers={page?.layers||noLayers} selection={selection} onSelect={selectObject} onAction={objectAction} onPatch={patchObject} onReorder={reorderObjects}/>
      {selectedMark&&!selectedMark.locked&&<button type="button" className="button small" onClick={()=>{setInspector('settings');requestAnimationFrame(()=>{
        const options=pane.current?.closest('.studio-grid')?.querySelector('.inspector-scroll:not([hidden]) .studio-watermark-details')
        if(options){options.open=true;options.scrollIntoView({block:'nearest'})}
      })}}>Watermark settings</button>}
    </div>
    <div className="inspector-export">
      <div className="export-size"><span>Original <strong>{asBytes(selected.file.size)}</strong></span><span>Output <strong>{outputBytes?asBytes(outputBytes):viewDims?.scaled||serverExport(s)?'On export':'Measuring…'}</strong></span>{outputBytes>0&&outputBytes<selected.file.size&&<span className="savings">−{Math.round((1-outputBytes/selected.file.size)*100)}%</span>}</div>
      <button className="button primary" disabled={busy||!ready} onClick={()=>exportImages()}><ArrowDownToLine size={17}/>{busy?'Exporting…':'Convert & download'}</button>
      {entries.length>1&&<button className="button small" disabled={busy||!ready} onClick={()=>exportImages(true)}><Layers3 size={15}/> Download all as ZIP</button>}
      {busy&&<button className="text-action" onClick={()=>controller.current?.abort()}>Cancel export</button>}
      <span className="local-note"><ShieldCheck size={14}/> Processed on this device</span><span className="sr-only" role="status">{status}</span>
    </div></>:null}</aside>
  </div>
  {editingText&&<Dialog title="Edit object text" onClose={()=>setEditingText(null)}>
    <form className="studio-text-form" onSubmit={event=>{
      event.preventDefault()
      const layer=page?.layers.find(item=>item.id===editingText.id&&!item.locked)
      if(layer?.mark)editMark(layer,{text:editingText.text})
      else if(layer)patchObject(layer.id,{text:editingText.text})
      setEditingText(null)
    }}>
      <Field label="Object text"><textarea rows={3} maxLength={140} value={editingText.text} onChange={event=>setEditingText({...editingText,text:event.target.value})}/></Field>
      <button className="button primary" type="submit">Save text</button>
    </form>
  </Dialog>}
  </main>
}
function StudioWatermarkSettings({layer,page,onChange,onTiles}){
  const mark=layer.mark
  const x=Math.round(layer.x/page.width*100),y=Math.round(layer.y/page.height*100)
  return <fieldset className="studio-mark-fields" disabled={layer.locked}>
    <legend className="sr-only">Selected watermark style</legend>
    {!mark.image&&<>
      <Field label="Watermark text"><input value={mark.text} onChange={event=>onChange({text:event.target.value})} maxLength={140}/></Field>
      <Field label="Watermark font"><Select label="Watermark font" options={['Inter','Arial','Georgia','monospace'].map(font=>[font,font])} value={mark.font} onChange={font=>onChange({font})}/></Field>
      <Field label="Weight"><Select label="Weight" options={[[ '400','Regular'],['600','Semibold'],['700','Bold']]} value={mark.weight} onChange={weight=>onChange({weight})}/></Field>
      <Color label="Text color" value={mark.color} onChange={color=>onChange({color})}/>
      <Check label="Text background" checked={!!mark.background} onChange={value=>onChange({background:value?'#151927':''})}/>
      {mark.background&&<Color label="Text background color" value={mark.background} onChange={background=>onChange({background})}/>}
      <Slider label="Outline" max={10} value={mark.outline} suffix="" onChange={outline=>onChange({outline})}/>
      <Slider label="Shadow" value={mark.shadow} onChange={shadow=>onChange({shadow})}/>
      <Slider label="Letter spacing" max={12} value={mark.spacing} suffix=" px" onChange={spacing=>onChange({spacing})}/>
    </>}
    <Slider label="Size" min={1} max={40} value={mark.size} onChange={size=>onChange({size})}/>
    <Slider label="Opacity" value={Math.round(layer.opacity*100)} onChange={opacity=>onChange({opacity})}/>
    <Slider label="Rotation" min={0} max={360} value={normalizeAngle(layer.angle)} suffix="°" onChange={rotate=>onChange({rotate})}/>
    <Slider label="Edge margin" max={25} value={mark.margin} onChange={margin=>onChange({margin,x:Math.min(100-margin,Math.max(margin,x)),y:Math.min(100-margin,Math.max(margin,y))})}/>
    <div className="position-grid" aria-label="Watermark position">{positionGrid.map(([label,cx,cy])=><button key={label} title={label} aria-label={label} aria-pressed={x===cx&&y===cy} type="button" onClick={()=>onChange({x:cx,y:cy})}><span/></button>)}</div>
    {!layer.tileOf&&<Check label="Repeat as tiles" checked={page.layers.some(item=>item.tileOf===layer.id)} onChange={onTiles}/>}
  </fieldset>
}
function usePreviewSize(ref){
  const [size,setSize]=useState({width:750,height:490})
  useEffect(()=>{
    const observer=new ResizeObserver(([entry])=>setSize({width:entry.contentRect.width,height:entry.contentRect.height}))
    if(ref.current)observer.observe(ref.current)
    return()=>observer.disconnect()
  },[])
  return size
}
function Color({label,value,onChange}){
  return <Field label={label}><span className="color-input"><input type="color" value={value} onChange={event=>onChange(event.target.value)}/><span>{value.toUpperCase()}</span></span></Field>
}
async function loadImageFromBlob(blob){
  const url=URL.createObjectURL(blob)
  try{return await loadImage(url)}finally{URL.revokeObjectURL(url)}
}
