import { defaults, encodeLocal, renderImage } from './image-engine.js'
import { browserInput, browserOutputs } from '../shared/catalog.js'

const localInput = new Set(browserInput)
const localOutput = new Set(browserOutputs)
export function canConvertLocally(category,ext,out,opts={}){
  return category==='image' && localInput.has(ext) && localOutput.has(out) && !opts.metadata && !(out==='webp'&&opts.lossless) && !(out==='jpg'&&opts.progressive)
}
function correctType(bytes,ext){
  const ascii=(start,len)=>String.fromCharCode(...bytes.slice(start,start+len))
  if(ext==='jpg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255
  if(ext==='png')return bytes[0]===137&&ascii(1,3)==='PNG'
  if(ext==='gif')return ['GIF87a','GIF89a'].includes(ascii(0,6))
  if(ext==='bmp')return ascii(0,2)==='BM'
  if(ext==='webp')return ascii(0,4)==='RIFF'&&ascii(8,4)==='WEBP'
  if(ext==='avif')return ascii(4,4)==='ftyp'&&/avif|avis/.test(ascii(8,24))
  return false
}
export async function convertLocal(file,ext,out,opts,signal){
  const prefix=new Uint8Array(await file.slice(0,32).arrayBuffer())
  if(!correctType(prefix,ext))throw new Error('The contents do not match the selected .'+ext+' format.')
  let image
  try{image=await createImageBitmap(file)}catch{return null}
  try{
    signal.throwIfAborted()
    if(image.width*image.height>32e6||Math.max(image.width,image.height)>8192)return null
    const maxW=Number(opts.width)>0?Math.min(8192,Number(opts.width)):0
    const maxH=Number(opts.height)>0?Math.min(8192,Number(opts.height)):0
    const w=maxW||(maxH?Math.min(8192,Math.round(image.width*maxH/image.height)):image.width)
    const h=maxH||(maxW?Math.min(8192,Math.round(image.height*maxW/image.width)):image.height)
    const settings={...defaults,format:out,quality:opts.quality??85,mode:w===image.width&&h===image.height?'original':'fit',width:w,height:h,prevent:opts.upscale===false}
    const target=renderImage(image,settings).canvas
    const blob=await encodeLocal(target,settings)
    signal.throwIfAborted()
    return blob
  }catch(error){
    if(signal.aborted)throw error
    return null
  }finally{image.close()}
}

