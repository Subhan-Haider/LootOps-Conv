import { useEffect, useState } from 'react'
import { ArrowRight, Clipboard, Download, FileCheck2, QrCode } from 'lucide-react'
import { Alert, Field, Picker, Select } from './ui.jsx'
import { saveFile } from './client.js'

export default function DataTools(){
  const [mode,setMode]=useState('generate'),[text,setText]=useState(''),[result,setResult]=useState(''),[code,setCode]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [copy,setCopy]=useState(false)
  useEffect(()=>{setResult('');setCode('');setError('');setCopy(false)},[mode])
  async function generate(){
    setBusy(true);setError('');setCode('')
    try{
      const {default:qr}=await import('qrcode')
      setCode(await qr.toDataURL(text,{width:512,margin:3,errorCorrectionLevel:'M'}))
    }catch{setError('This text is too long for a QR code. Use a shorter value.')}finally{setBusy(false)}
  }
  async function process(files){
    const [file]=files
    if(!file)return
    setBusy(true);setError('');setResult('');setCopy(false)
    try{
      if(file.size>40*1024**2)throw Error('Use a file smaller than 40 MB.')
      if(mode==='checksum'){
        const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))
        setResult(Array.from(hash,byte=>byte.toString(16).padStart(2,'0')).join(''))
      }else{
        const {default:decode}=await import('jsqr')
        const image=await createImageBitmap(file)
        try{
          const scale=Math.min(1,1800/Math.max(image.width,image.height))
          const canvas=document.createElement('canvas')
          canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale))
          const ctx=canvas.getContext('2d',{willReadFrequently:true})
          ctx.drawImage(image,0,0,canvas.width,canvas.height)
          const scan=decode(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)
          if(!scan)throw Error('No readable QR code was found. Try a sharper image.')
          setResult(scan.data)
        }finally{image.close()}
      }
    }catch(err){setError(err.message)}finally{setBusy(false)}
  }
  async function download(){
    if(!code)return
    const encoded=code.split(',')[1]
    const blob=new Blob([Uint8Array.from(atob(encoded),char=>char.charCodeAt(0))],{type:'image/png'})
    saveFile(blob,'lootops-convert-qr.png')
  }
  return <section className="related"><div className="section-heading"><h2>QR codes and file integrity</h2></div><div className="utility-editor"><Field label="Tool"><Select label="Data tool" value={mode} options={[[ 'generate','Generate QR code'],['scan','Scan QR image'],['checksum','SHA-256 file checksum']]} onChange={setMode} disabled={busy}/></Field>
    {mode==='generate'?<><Field label="Text or URL"><input value={text} onChange={event=>setText(event.target.value)} maxLength={2000} placeholder="https://example.com"/></Field><div className="filter-bar"><button className="button primary" disabled={!text||busy} onClick={generate}><QrCode size={16}/>{busy?'Generating…':'Generate QR code'}</button>{code&&<button className="button" onClick={download}><Download size={16}/> Download PNG</button>}</div>{code&&<img className="qr-result" src={code} alt="Generated QR code"/>}</>:<Picker onFiles={files=>!busy&&process(files)} multiple={false} accept={mode==='scan'?'image/*':undefined}>{open=><><span className="upload-icon">{mode==='scan'?<QrCode size={21}/>:<FileCheck2 size={21}/>}</span><strong>{mode==='scan'?'Drop a QR code image':'Drop the file to verify'}</strong><button className="button primary" onClick={open} disabled={busy}>{busy?'Processing…':'Choose a file'} <ArrowRight size={16}/></button></>}</Picker>}
    {result&&<><Field label={mode==='scan'?'Decoded text':'SHA-256 checksum'}><textarea readOnly value={result} rows={3}/></Field><button className="button small" onClick={async()=>{try{await navigator.clipboard.writeText(result);setCopy(true)}catch{setError('Clipboard access unavailable. Select and copy the result.')}}}><Clipboard size={15}/>{copy?'Copied':'Copy result'}</button></>}{error&&<Alert onClose={()=>setError('')}>{error}</Alert>}
  </div></section>
}

