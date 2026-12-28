import { makeCanvas, normalizeAngle, readVisualImage, uid } from './visual-model.js'
let handoff=null
export const passToVisualEditor=value=>{handoff=value}
export function takeVisualHandoff(){
  const pending=handoff
  handoff=null
  return pending
}
export function isPdf(file){ return file.type==='application/pdf'||/\.pdf$/i.test(file.name) }
export const visualAccept='.pdf,.png,.jpg,.jpeg,.webp,.gif,.bmp,.avif'
export async function loadVisualSource(file){
  if(file.size>40*1024**2)throw Error('Use a source file under 40 MB.')
  if(!isPdf(file)){
    const image=await readVisualImage(file)
    return {type:'image',file,image,pages:[{id:uid(),width:image.width,height:image.height,sourceIndex:0,turn:0,intrinsicRotation:0,layers:[]}]}
  }
  const [{ getDocument, GlobalWorkerOptions },worker]=await Promise.all([import('pdfjs-dist'),import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  GlobalWorkerOptions.workerSrc=worker.default
  const task=getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,enableXfa:false,maxImageSize:16_000_000})
  try{
    const doc=await task.promise
    if(doc.numPages>100)throw Error('Open PDFs with up to 100 pages in the Visual Editor.')
    const pages=[]
    for(let index=0;index<doc.numPages;index++){
      const page=await doc.getPage(index+1), viewport=page.getViewport({scale:1})
      pages.push({id:uid(),sourceIndex:index,width:viewport.width,height:viewport.height,intrinsicRotation:page.rotate,turn:0,layers:[]})
    }
    return {type:'pdf',file,doc,task,pages}
  }catch(error){
    await task.destroy().catch(()=>{})
    if(error.name==='PasswordException')throw Error('Open an unencrypted copy of this PDF.')
    throw error
  }
}
export function sourceImageAt(source,page,maximum=0){
  const image=source.image
  if(!page.turn&&!maximum)return image
  const ratio=maximum?Math.min(1,maximum/Math.max(page.width,page.height)):1
  if(!page.turn&&ratio===1)return image
  const canvas=makeCanvas(page.width*ratio,page.height*ratio),ctx=canvas.getContext('2d')
  ctx.translate(canvas.width/2,canvas.height/2)
  ctx.rotate(page.turn*Math.PI/180)
  ctx.drawImage(image,-image.width*ratio/2,-image.height*ratio/2,image.width*ratio,image.height*ratio)
  return canvas
}
export async function sourcePdfAt(source,page,maximum,signal){
  const pdfPage=await source.doc.getPage(page.sourceIndex+1)
  signal?.throwIfAborted()
  const scale=Math.min(3,maximum/Math.max(page.width,page.height))
  const viewport=pdfPage.getViewport({scale,rotation:normalizeAngle(page.intrinsicRotation+page.turn)})
  const canvas=makeCanvas(viewport.width,viewport.height)
  const job=pdfPage.render({canvas,canvasContext:canvas.getContext('2d'),viewport,background:'#ffffff'})
  const abort=()=>job.cancel()
  signal?.addEventListener('abort',abort,{once:true})
  try{await job.promise;return canvas}finally{signal?.removeEventListener('abort',abort)}
}
export function readAsData(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(reader.result)
    reader.onerror=()=>reject(Error('The image could not be read.'))
    reader.readAsDataURL(file)
  })
}
export async function encodeSymbol(kind,text){
  if(kind==='qr'){
    const {default:qr}=await import('qrcode')
    return qr.toDataURL(text,{margin:3,width:480,errorCorrectionLevel:'M'})
  }
  const {code128}=await import('bwip-js/browser')
  const canvas=document.createElement('canvas')
  code128(canvas,{text,scale:3,height:15,paddingwidth:12,paddingheight:8,backgroundcolor:'ffffff',includetext:true,textxalign:'center'})
  return canvas.toDataURL('image/png')
}
