import { zipSync } from 'fflate'
import { categories, extension, formatsFor } from '../shared/catalog.js'
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms))
export const fallbackMatrix = Object.fromEntries(Object.entries(categories).map(([k,v])=>[k,Object.fromEntries(v.inputs.filter(x=>k!=='presentation'&&(k!=='document'||['txt','md','html'].includes(x))).map(x=>[x,v.outputs]))]))
export function saveFile(blob,name) {
  const url=URL.createObjectURL(blob), a=document.createElement('a')
  a.href=url; a.download=name
  document.body.append(a); a.click(); a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),15000)
}
export async function saveZip(files,name='fileform-outputs.zip') {
  if(files.reduce((bytes,item)=>bytes+item.blob.size,0)>100*1024**2)throw new Error('The ZIP exceeds 100 MB.')
  const entries=Object.create(null)
  for(const item of files){
    const raw=item.filename.replace(/[\\/:]/g,'_')
    const safe=['__proto__','constructor','prototype'].includes(raw) ? '_'+raw : raw
    let entry=safe
    for(let i=2;Object.hasOwn(entries,entry);i++) entry=i+'-'+safe
    entries[entry]=new Uint8Array(await item.blob.arrayBuffer())
  }
  saveFile(new Blob([zipSync(entries,{level:0})],{type:'application/zip'}),name)
}
function upload(form,signal,progress){
  return new Promise((resolve,reject)=>{
    const xhr=new XMLHttpRequest()
    const abort=()=>xhr.abort()
    if(signal.aborted) return reject(new DOMException('Aborted','AbortError'))
    xhr.open('POST','/api/jobs')
    xhr.responseType='json'
    xhr.upload.onprogress=event=>{if(event.lengthComputable)progress({status:'uploading',percent:Math.round(100*event.loaded/event.total)})}
    xhr.onload=()=>xhr.status===202?resolve(xhr.response):reject(new Error(xhr.response?.error||'Upload failed. Try again.'))
    xhr.onerror=()=>reject(new Error('Could not connect to the converter.'))
    xhr.onabort=()=>reject(new DOMException('Aborted','AbortError'))
    xhr.onloadend=()=>signal.removeEventListener('abort',abort)
    signal.addEventListener('abort',abort,{once:true})
    xhr.send(form)
  })
}
export async function runJob({files,category,output,options,operation,name,signal,onUpdate}){
  const body=new FormData()
  for(const file of files) body.append('files',file,file.name)
  body.append('category',category);body.append('output',output);body.append('options',JSON.stringify(options||{}))
  if(operation)body.append('operation',operation)
  if(name)body.append('name',name)
  onUpdate({status:'uploading',percent:0})
  const job=await upload(body,signal,onUpdate)
  const url='/api/jobs/'+job.id
  const headers={'X-Job-Token':job.token}
  try {
    for(;;){
      const response=await fetch(url,{headers,signal})
      const data=await response.json()
      if(!response.ok||data.status==='failed')throw new Error(data.error||'The conversion failed.')
      onUpdate({status:data.status==='done'?'processing':data.status,seconds:data.seconds})
      if(data.status==='done'){
        const result=await fetch(url+'/download',{headers,signal})
        if(!result.ok)throw new Error('The download could not be retrieved.')
        return {filename:data.filename,blob:await result.blob()}
      }
      await delay(650)
    }
  }finally{
    fetch(url,{method:'DELETE',headers}).catch(()=>{})
  }
}
export function historyItems(){
  try{return JSON.parse(localStorage.getItem('fileform-history')||'[]')}catch{return []}
}
export function remember({file,filename,blob}){
  try{localStorage.setItem('fileform-history',JSON.stringify([{id:crypto.randomUUID(),source:file.name,filename,input:file.size,bytes:blob.size,time:Date.now()},...historyItems()].slice(0,100)))}catch{}
}
export function matches(file,matrix,category){
  const ext=extension(file.name)
  if(category==='any')return formatsFor(ext,matrix).length>0
  return Array.isArray(matrix?.[category]?.[ext])
}

