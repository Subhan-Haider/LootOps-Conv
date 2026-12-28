import { bitmap, icon } from '../shared/bitmap.js'

export const defaults={format:'webp',quality:85,mode:'original',width:'',height:'',ratio:true,unit:'px',dpi:96,scale:100,prevent:false,background:'#ffffff',transparent:true,align:'center',rotate:0,flipX:false,flipY:false,crop:'none',cropX:0,cropY:0,cropW:100,cropH:100,round:0,border:0,borderColor:'#ffffff',trim:false,tolerance:30,threshold:6,padding:0,filter:'Original',intensity:100,adjust:{brightness:100,contrast:100,saturation:100,exposure:0,blur:0,temperature:0,tint:0,highlights:0,shadows:0,gamma:100,hue:0,vibrance:0,sharpness:0,denoise:0,opacity:100,vignette:0},marks:[],compression:6,progressive:false,lossless:false,pdfSize:'image',pdfMargin:0,pdfOrientation:'portrait'}
export const blankMark={text:'Your watermark',logo:'',font:'Inter',size:7,weight:'600',color:'#ffffff',opacity:75,rotate:0,outline:0,shadow:0,background:'',spacing:0,margin:4,x:90,y:90,tile:false}
export const adjustmentFields=[
 ['brightness','Brightness',0,200],['contrast','Contrast',0,200],['saturation','Saturation',0,200],['exposure','Exposure',-100,100],['sharpness','Sharpness',0,100],['blur','Blur',0,20,' px'],['temperature','Temperature',-100,100],['tint','Tint',-100,100],['highlights','Highlights',-100,100],['shadows','Shadows',-100,100],['gamma','Gamma',25,250],['hue','Hue',-180,180,'°'],['vibrance','Vibrance',-100,100],['denoise','Noise reduction',0,100],['opacity','Opacity',0,100],['vignette','Vignette',0,100]
]
export const presets={
  Original:'none', Grayscale:'grayscale(1)', 'Black and white':'grayscale(1) contrast(2.4)', Sepia:'sepia(.85)', Vintage:'sepia(.5) saturate(.7) contrast(.88)', Cinematic:'saturate(.65) contrast(1.27) hue-rotate(-13deg)', Warm:'sepia(.3) saturate(1.35)', Cool:'hue-rotate(14deg) saturate(.85)', 'High contrast':'contrast(1.55)', Retro:'sepia(.22) saturate(1.4) contrast(1.15)', Invert:'invert(1)', Pixelate:'none', Duotone:'grayscale(1) sepia(.85) hue-rotate(170deg) saturate(2.5)', Emboss:'grayscale(1)', 'Edge detection':'grayscale(1)'
}
export const sizes=[['', 'Choose preset'],['original','Original size'],...[16,32,64,128,256,512,1024].map(v=>[v+'x'+v,v+' × '+v]),['1920x1080','Full HD · 1920 × 1080'],['2560x1440','QHD · 2560 × 1440'],['3840x2160','4K · 3840 × 2160'],['1080x1080','Instagram post'],['1080x1920','Instagram story'],['1280x720','YouTube thumbnail'],['2560x1440','YouTube banner'],['200x200','TikTok profile'],['512x512','Discord profile'],['512x512','Roblox game icon'],['1920x1080','Roblox thumbnail'],['32x32','Website favicon'],['600x600','Square ID photo · 2 in at 300 DPI']]
export const units={px:1,in:1,cm:2.54,mm:25.4}
const limit=(v,min,max)=>Math.max(min,Math.min(max,v))
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h})
const rounded=n=>Math.max(1,Math.round(n))
export const dimensions=(image,s)=>{
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height
  const rotate=((Number(s.rotate)||0)%360)*Math.PI/180
  const cos=Math.abs(Math.cos(rotate)),sin=Math.abs(Math.sin(rotate))
  const aw=rounded(w*cos+h*sin),ah=rounded(w*sin+h*cos)
  const scale=s.mode==='original'?s.scale/100:1
  const pixels=s.unit==='px'?1:s.dpi/units[s.unit]
  return {width:rounded((Number(s.width)||aw/pixels)*pixels*scale),height:rounded((Number(s.height)||ah/pixels)*pixels*scale),aw,ah,w,h,rotate}
}
function edgeCrop(source,s){
  const preview=canvas(...[source.width,source.height].map(size=>rounded(size*Math.min(1,800/Math.max(source.width,source.height)))))
  const ctx=preview.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(source,0,0,preview.width,preview.height)
  const {width:w,height:h}=preview
  const {data}=ctx.getImageData(0,0,w,h)
  const corner=data.slice(0,4)
  let x0=w,y0=h,x1=-1,y1=-1
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4
    if(data[i+3]<=s.threshold)continue
    if(corner[3]>s.threshold&&Math.abs(data[i]-corner[0])+Math.abs(data[i+1]-corner[1])+Math.abs(data[i+2]-corner[2])<=s.tolerance*3)continue
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)
  }
  if(x1<0)return [0,0,source.width,source.height]
  const left=Math.max(0,Math.floor(x0*source.width/w-s.padding))
  const top=Math.max(0,Math.floor(y0*source.height/h-s.padding))
  return [left,top,Math.min(source.width-left,Math.ceil((x1+1)*source.width/w+s.padding)-left),Math.min(source.height-top,Math.ceil((y1+1)*source.height/h+s.padding)-top)]
}
function pixelAdjust(target,s){
  const a=s.adjust
  if(!a.temperature&&!a.tint&&!a.highlights&&!a.shadows&&a.gamma===100&&!a.sharpness&&!a.denoise&&!['Emboss','Edge detection'].includes(s.filter))return
  const ctx=target.getContext('2d',{willReadFrequently:true})
  const {width:w,height:h}=target
  const image=ctx.getImageData(0,0,w,h), data=image.data
  const convolve=a.sharpness||a.denoise||['Emboss','Edge detection'].includes(s.filter)
  const original=convolve?data.slice():data
  const gamma=Array.from({length:256},(_,i)=>255*(i/255)**(100/a.gamma))
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*4
    if(!data[i+3])continue
    const light=(data[i]+data[i+1]+data[i+2])/765
    const shift=a.highlights*light**2*.7+a.shadows*(1-light)**2*.7
    for(let c=0;c<3;c++){
      let value=gamma[data[i+c]]+shift+(c===0?a.temperature*.46+a.tint*.15:c===1?-a.tint*.34:-a.temperature*.46+a.tint*.15)
      if(convolve&&x>0&&x<w-1&&y>0&&y<h-1){
        const edge=original[i+c]*4-original[i+c-4]-original[i+c+4]-original[i+c-w*4]-original[i+c+w*4]
        const effect=s.filter==='Emboss'?128+original[i+c+w*4+4]-original[i+c-w*4-4]:Math.abs(edge)*2
        if(['Emboss','Edge detection'].includes(s.filter))value+=(effect-value)*(s.intensity/100)
        value+=edge*(a.sharpness/140-a.denoise/500)
      }
      data[i+c]=value
    }
  }
  ctx.putImageData(image,0,0)
}
export function drawMark(ctx,mark,w,h){
  const size=Math.max(9,Math.min(w,h)*mark.size/100)
  const xs=mark.tile?[.2,.5,.8]:[limit(mark.x/100,mark.margin/100,1-mark.margin/100)]
  const ys=mark.tile?[.2,.5,.8]:[limit(mark.y/100,mark.margin/100,1-mark.margin/100)]
  for(const x of xs)for(const y of ys){
    ctx.save();ctx.translate(w*x,h*y);ctx.rotate(mark.rotate*Math.PI/180);ctx.globalAlpha=mark.opacity/100
    const shadow=mark.shadow/100*size
    if(shadow){ctx.shadowColor='#000a';ctx.shadowBlur=shadow;ctx.shadowOffsetY=shadow/3}
    if(mark.image){
      const factor=size*3/Math.max(mark.image.naturalWidth,mark.image.naturalHeight)
      const mw=mark.image.naturalWidth*factor,mh=mark.image.naturalHeight*factor
      ctx.drawImage(mark.image,-mw/2,-mh/2,mw,mh)
    }else{
      ctx.font=mark.weight+' '+size+'px '+mark.font
      ctx.textAlign='center';ctx.textBaseline='middle'
      if('letterSpacing' in ctx)ctx.letterSpacing=mark.spacing+'px'
      const mw=Math.min(ctx.measureText(mark.text).width,w*.84)
      if(mark.background){ctx.fillStyle=mark.background;ctx.fillRect(-mw/2-size*.25,-size*.65,mw+size*.5,size*1.3)}
      if(mark.outline){ctx.strokeStyle='#161923';ctx.lineWidth=mark.outline*size/20;ctx.strokeText(mark.text,0,0,w*.84)}
      ctx.fillStyle=mark.color;ctx.fillText(mark.text,0,0,w*.84)
    }
    ctx.restore()
  }
}
export function renderImage(image,s,previewLimit=0){
  const {width:requestedW,height:requestedH,aw,ah,w,h,rotate}=dimensions(image,s)
  if(w*h>32e6||requestedW*requestedH>32e6||requestedW>8192||requestedH>8192)throw new Error('Use images and output dimensions below 32 megapixels and 8192 px per output side.')
  const sourceScale=previewLimit?Math.min(1,previewLimit/Math.max(aw,ah)):1
  const source=canvas(rounded(aw*sourceScale),rounded(ah*sourceScale))
  const sourceCtx=source.getContext('2d')
  sourceCtx.imageSmoothingQuality='high'
  sourceCtx.translate(source.width/2,source.height/2);sourceCtx.rotate(rotate)
  sourceCtx.scale(s.flipX?-1:1,s.flipY?-1:1)
  sourceCtx.drawImage(image,-w*sourceScale/2,-h*sourceScale/2,w*sourceScale,h*sourceScale)
  let [sx,sy,sw,sh]=s.trim?edgeCrop(source,{...s,padding:s.padding*sourceScale}):[0,0,source.width,source.height]
  if(s.crop==='custom'){
    sx+=Math.round(sw*s.cropX/100);sy+=Math.round(sh*s.cropY/100)
    sw=rounded(sw*Math.min(s.cropW,100-s.cropX)/100);sh=rounded(sh*Math.min(s.cropH,100-s.cropY)/100)
  }else if(s.crop!=='none'){
    const [cw,ch]=s.crop.split(':').map(Number), ratio=cw/ch
    if(sw/sh>ratio){sx+=(sw-sh*ratio)/2;sw=sh*ratio}
    else{sy+=(sh-sw/ratio)/2;sh=sw/ratio}
  }
  const scale=s.scale/100
  let outW=s.mode==='original'?rounded(sw/sourceScale*scale):requestedW
  let outH=s.mode==='original'?rounded(sh/sourceScale*scale):requestedH
  if(s.mode==='circle')outW=outH=Math.min(outW,outH)
  const downscale=s.prevent?1:Infinity
  if(s.mode==='fit'){const f=Math.min(outW/(sw/sourceScale),outH/(sh/sourceScale),downscale);outW=rounded(sw/sourceScale*f);outH=rounded(sh/sourceScale*f)}
  if(s.prevent&&['stretch','fill','circle'].includes(s.mode)){outW=Math.min(outW,rounded(sw/sourceScale));outH=Math.min(outH,rounded(sh/sourceScale))}
  const full={width:outW,height:outH}
  const previewScale=previewLimit?Math.min(1,previewLimit/Math.max(outW,outH)):1
  const result=canvas(rounded(outW*previewScale),rounded(outH*previewScale))
  const ctx=result.getContext('2d',{willReadFrequently:true})
  const rw=result.width,rh=result.height
  if(s.mode==='circle'){
    ctx.beginPath();ctx.arc(rw/2,rh/2,rw/2,0,Math.PI*2);ctx.clip()
  }else if(s.round){
    ctx.beginPath();ctx.roundRect(0,0,rw,rh,s.round*previewScale);ctx.clip()
  }
  if(!s.transparent||['jpg','bmp'].includes(s.format)){
    ctx.fillStyle=s.background;ctx.fillRect(0,0,rw,rh)
  }
  ctx.imageSmoothingQuality='high'
  const fit=s.mode==='pad'?Math.min(rw/sw,rh/sh,downscale*previewScale/sourceScale):['fill','circle'].includes(s.mode)?Math.max(rw/sw,rh/sh):0
  const dw=fit?sw*fit:rw,dh=fit?sh*fit:rh
  const [ax,ay]=({center:[.5,.5],top:[.5,0],bottom:[.5,1],left:[0,.5],right:[1,.5]})[s.align]||[.5,.5]
  const a=s.adjust
  ctx.globalAlpha=a.opacity/100
  const filters='brightness('+a.brightness/100*(2**(a.exposure/100))+') contrast('+a.contrast/100+') saturate('+Math.max(0,a.saturation/100+a.vibrance/160)+') hue-rotate('+a.hue+'deg) blur('+a.blur*previewScale+'px)'
  const preset=presets[s.filter]
  ctx.filter=filters+(preset&&preset!=='none'&&s.intensity===100?' '+preset:'')
  if(s.filter==='Pixelate'&&s.intensity){
    const factor=(1+Math.round(s.intensity/8))*previewScale
    const blocks=canvas(rounded(dw/(factor||1)),rounded(dh/(factor||1)))
    blocks.getContext('2d').drawImage(source,sx,sy,sw,sh,0,0,blocks.width,blocks.height)
    ctx.imageSmoothingEnabled=false;ctx.drawImage(blocks,(rw-dw)*ax,(rh-dh)*ay,dw,dh);ctx.imageSmoothingEnabled=true
  }else{
    ctx.drawImage(source,sx,sy,sw,sh,(rw-dw)*ax,(rh-dh)*ay,dw,dh)
    if(preset&&preset!=='none'&&s.intensity>0&&s.intensity<100){
      ctx.save();ctx.filter=filters+' '+preset;ctx.globalAlpha=a.opacity*s.intensity/10000;ctx.drawImage(source,sx,sy,sw,sh,(rw-dw)*ax,(rh-dh)*ay,dw,dh);ctx.restore()
    }
  }
  ctx.filter='none';ctx.globalAlpha=1
  pixelAdjust(result,s)
  if(a.vignette){
    const radius=Math.hypot(rw,rh)/2, gradient=ctx.createRadialGradient(rw/2,rh/2,radius*.25,rw/2,rh/2,radius)
    gradient.addColorStop(0,'transparent');gradient.addColorStop(1,'rgba(0,0,0,'+a.vignette/100+')')
    ctx.save();ctx.globalCompositeOperation='source-atop';ctx.fillStyle=gradient;ctx.fillRect(0,0,rw,rh);ctx.restore()
  }
  for(const mark of s.marks)drawMark(ctx,mark,rw,rh)
  if(s.border){
    ctx.strokeStyle=s.borderColor;ctx.lineWidth=s.border*previewScale*2
    if(s.mode==='circle'){ctx.beginPath();ctx.arc(rw/2,rh/2,rw/2,0,Math.PI*2);ctx.stroke()}
    else if(s.round){ctx.beginPath();ctx.roundRect(0,0,rw,rh,s.round*previewScale);ctx.stroke()}
    else ctx.strokeRect(0,0,rw,rh)
  }
  return {canvas:result,...full,scaled:previewScale<1}
}
export function canvasBlob(canvas,type,quality){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob&&blob.type===type?resolve(blob):reject(new Error('Your browser cannot encode '+type+'.')),type,quality))
}
export async function encodeLocal(target,s){
  if(s.format==='bmp'){
    const ctx=target.getContext('2d')
    return new Blob([bitmap(ctx.getImageData(0,0,target.width,target.height).data,target.width,target.height)],{type:'image/bmp'})
  }
  if(s.format==='ico'){
    const scale=Math.min(1,256/Math.max(target.width,target.height)), out=canvas(rounded(target.width*scale),rounded(target.height*scale))
    out.getContext('2d').drawImage(target,0,0,out.width,out.height)
    const data=new Uint8Array(await (await canvasBlob(out,'image/png')).arrayBuffer())
    return new Blob([icon(data)],{type:'image/x-icon'})
  }
  if(s.format==='pdf'){
    const {PDFDocument}=await import('pdf-lib')
    const doc=await PDFDocument.create(), image=await doc.embedPng(await (await canvasBlob(target,'image/png')).arrayBuffer())
    const margin=Number(s.pdfMargin)||0, custom=[target.width*72/s.dpi+margin*2,target.height*72/s.dpi+margin*2]
    let size=({a4:[595.28,841.89],letter:[612,792]})[s.pdfSize]||custom
    if(s.pdfSize!=='image'&&s.pdfOrientation==='landscape')size=[size[1],size[0]]
    const page=doc.addPage(size), factor=Math.min((size[0]-margin*2)/target.width,(size[1]-margin*2)/target.height)
    if(factor<=0)throw new Error('Choose smaller PDF margins.')
    const w=target.width*factor,h=target.height*factor
    page.drawImage(image,{x:(size[0]-w)/2,y:(size[1]-h)/2,width:w,height:h})
    return new Blob([await doc.save()],{type:'application/pdf'})
  }
  return canvasBlob(target,'image/'+(s.format==='jpg'?'jpeg':s.format),s.quality/100)
}
export const serverExport=s=>['avif','gif','tiff'].includes(s.format)||(s.format==='webp'&&s.lossless)||(s.format==='jpg'&&s.progressive)||(s.format==='png'&&s.compression!==6)

