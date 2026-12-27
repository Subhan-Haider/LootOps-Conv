import { useEffect, useRef, useState } from 'react'
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Alert } from './ui.jsx'

GlobalWorkerOptions.workerSrc=pdfWorker
export default function PdfPreview({blob}){
  const [doc,setDoc]=useState(null), [index,setIndex]=useState(1), [loading,setLoading]=useState(true), [error,setError]=useState('')
  const canvas=useRef()
  useEffect(()=>{
    let task, aborted=false
    setDoc(null);setIndex(1);setLoading(true);setError('')
    blob.arrayBuffer().then(data=>{
      if(aborted)return
      task=getDocument({data:new Uint8Array(data),isEvalSupported:false,enableXfa:false,maxImageSize:16_000_000})
      return task.promise
    }).then(document=>{if(!aborted&&document)setDoc(document)}).catch(()=>{if(!aborted){setError('The PDF preview could not be opened.');setLoading(false)}})
    return()=>{aborted=true;task?.destroy().catch(()=>{})}
  },[blob])
  useEffect(()=>{
    if(!doc)return
    let draw, cancelled=false
    setLoading(true)
    doc.getPage(index).then(page=>{
      if(cancelled)return
      const base=page.getViewport({scale:1})
      const viewport=page.getViewport({scale:Math.min(1.4,820/Math.max(base.width,base.height))})
      const target=canvas.current
      target.width=viewport.width;target.height=viewport.height
      draw=page.render({canvas:target,canvasContext:target.getContext('2d'),viewport,background:'#ffffff'})
      return draw.promise
    }).then(()=>{if(!cancelled)setLoading(false)}).catch(()=>{
      if(!cancelled){setLoading(false);setError('This PDF page could not be previewed.')}
    })
    return()=>{cancelled=true;draw?.cancel()}
  },[doc,index])
  return <div className="pdf-preview"><div className="filter-bar"><button className="icon-btn small" aria-label="Previous page" disabled={index<=1||loading} onClick={()=>setIndex(i=>i-1)}><ChevronLeft size={16}/></button><span aria-live="polite">{loading?'Rendering…':doc?'Page '+index+' of '+doc.numPages:'Preview unavailable'}</span><button className="icon-btn small" aria-label="Next page" disabled={!doc||index>=doc.numPages||loading} onClick={()=>setIndex(i=>i+1)}><ChevronRight size={16}/></button></div>{error&&<Alert>{error}</Alert>}<canvas ref={canvas} role="img" aria-label={'Preview of PDF page '+index} hidden={!!error||loading}/></div>
}

