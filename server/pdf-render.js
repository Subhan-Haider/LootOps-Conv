import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { failure } from './engines.js'

const require=createRequire(import.meta.url)
const base=dirname(require.resolve('pdfjs-dist/package.json'))
const assets=(path)=>join(base,path).replaceAll('\\','/')+'/'
export async function renderPdf(path,out,options){
  const task=getDocument({
    data:new Uint8Array(await readFile(path)),
    standardFontDataUrl:assets('standard_fonts'),
    cMapUrl:assets('cmaps'),
    cMapPacked:true,
    wasmUrl:assets('wasm'),
    isEvalSupported:false,
    disableFontFace:true,
    enableXfa:false,
    maxImageSize:16_000_000
  })
  try{
    const doc=await task.promise
    if(doc.numPages>500)throw failure('The PDF limit is 500 pages per job.')
    if(out==='txt'){
      const pages=[]
      let characters=0
      for(let i=1;i<=doc.numPages;i++){
        const page=await doc.getPage(i), content=await page.getTextContent()
        const text=content.items.filter(item=>'str' in item).map(item=>item.str+(item.hasEOL?'\n':' ')).join('').trim()
        characters+=text.length
        if(characters>2_000_000)throw failure('The extracted text exceeds the two million character limit.')
        pages.push(text)
        page.cleanup()
      }
      const text=pages.join('\n\n').trim()
      if(!text)throw failure('This PDF has no selectable text. Scanned pages require OCR.')
      return Buffer.from(text+'\n')
    }
    const pageNumber=Number(options.page||1)
    const dpi=Math.min(250,Math.max(36,Number(options.dpi)||144))
    if(!Number.isInteger(pageNumber)||pageNumber<1||pageNumber>doc.numPages)throw failure('Choose a valid PDF page number.')
    const page=await doc.getPage(pageNumber), viewport=page.getViewport({scale:dpi/72})
    const width=Math.ceil(viewport.width),height=Math.ceil(viewport.height)
    if(width<1||height<1||width*height>16e6||Math.max(width,height)>8192)throw failure('The rendered page is too large. Choose a lower DPI.')
    const canvas=createCanvas(width,height)
    await page.render({canvas,canvasContext:canvas.getContext('2d'),viewport,background:'#ffffff'}).promise
    return canvas.toBuffer(out==='jpg'?'image/jpeg':'image/png')
  }finally{await task.destroy()}
}

