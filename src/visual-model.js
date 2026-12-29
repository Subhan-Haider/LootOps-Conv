export const blendModes = [
  ['source-over','Normal'],['multiply','Multiply'],['screen','Screen'],['overlay','Overlay'],['darken','Darken'],['lighten','Lighten']
]
export const fontOptions=[['Arial','Arial'],['Georgia','Georgia'],['monospace','Monospace']]
export const textKinds=new Set(['text','watermark','signature','page-number'])
export const imageKinds=new Set(['image','logo','qr','barcode'])
export const labelByKind={
  text:'Text',watermark:'Watermark',signature:'Signature','page-number':'Page number',
  image:'Image',logo:'Logo',qr:'QR code',barcode:'Barcode',rectangle:'Rectangle',
  circle:'Ellipse',arrow:'Arrow',line:'Line',highlight:'Highlight',drawing:'Drawing',star:'Star sticker',check:'Check icon'
}
export const uid=()=>crypto.randomUUID()
export const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))
export const round=value=>Math.round(value*100)/100
export const makeCanvas=(width,height)=>Object.assign(document.createElement('canvas'),{width:Math.max(1,Math.ceil(width)),height:Math.max(1,Math.ceil(height))})
export function normalizeAngle(angle){ return ((angle%360)+360)%360 }
export function makeLayer(kind,page,extra={}){
  const d=Math.min(page.width,page.height), title=labelByKind[kind]||'Element'
  const widths={watermark:.53,text:.49,signature:.43,'page-number':.17,rectangle:.3,circle:.25,line:.42,arrow:.43,highlight:.43,star:.18,check:.17,image:.36,logo:.26,qr:.25,barcode:.43}
  const heights={watermark:.12,text:.16,signature:.16,'page-number':.08,rectangle:.22,circle:.25,line:.065,arrow:.09,highlight:.09,star:.18,check:.16,image:.24,logo:.18,qr:.25,barcode:.16}
  const bottom=kind==='page-number'
  const stroke=['arrow','line','drawing','check'].includes(kind)?'#3553e7':''
  const fill=kind==='highlight'?'#ffda40':textKinds.has(kind)?'#182239':kind==='star'?'#ffc556':'#4160ed'
  return {
    id:uid(),kind,name:title,x:page.width/2,y:bottom?page.height-d*.055:page.height/2,w:Math.max(3,d*(widths[kind]||.3)),h:Math.max(3,d*(heights[kind]||.2)),
    angle:0,opacity:kind==='watermark'?.55:kind==='highlight'?.4:1,hidden:false,locked:false,group:'',blend:kind==='highlight'?'multiply':'source-over',
    fill,stroke,strokeWidth:Math.max(1,d*.008),text:kind==='watermark'?'Watermark':kind==='signature'?'Your name':kind==='page-number'?'':kind==='qr'?'https://example.com':kind==='barcode'?'1234567890':'Add text',
    font:kind==='signature'?'Georgia':'Arial',fontSize:Math.max(4,d*(bottom?.033:.065)),align:'center',points:[],src:'',...extra
  }
}
function set(ctx,name,value){
  if(typeof ctx.setAttr==='function')ctx.setAttr(name,value)
  else ctx[name]=value
}
let textMeasure
export function layerFont(layer,size){
  return (layer.kind==='signature'?'italic ':'')+size+'px '+(layer.font||'Arial')
}
function splitLine(str,width,measure){
  const lines=[]
  let current=''
  for(const part of Array.from(str)){
    if(current && measure(current+part)>width){
      const before=current.lastIndexOf(' ')
      if(before>0){lines.push(current.slice(0,before));current=current.slice(before+1)+part}
      else{lines.push(current);current=part===' '?'':part}
    }else current+=part
  }
  lines.push(current)
  return lines
}
export function wrapLayerText(layer,pageNumber=1){
  if(typeof document==='undefined'){
    const size=Math.max(1,Math.min(Number(layer.fontSize)||12,layer.h*.85))
    return {lines:String(layer.kind==='page-number'&&!layer.text?pageNumber:layer.text||'').split('\n'),size,lineHeight:size*1.18}
  }
  textMeasure ||= makeCanvas(1,1).getContext('2d')
  const content=String(layer.kind==='page-number'&&!layer.text?pageNumber:layer.text||'').slice(0,1000)
  let size=Math.max(1,Math.min(Number(layer.fontSize)||12,layer.h*.84))
  let lines=['']
  for(let i=0;i<9;i++){
    textMeasure.font=layerFont(layer,size)
    lines=content.split('\n').flatMap(line=>splitLine(line,Math.max(1,layer.w-2),part=>textMeasure.measureText(part).width))
    if(lines.length*size*1.18<=layer.h||size<=1)break
    size=Math.max(1,Math.min(size*.88,layer.h/(1.18*lines.length)))
  }
  return {lines,size,lineHeight:size*1.18}
}
function poly(ctx,points,closed=false){
  ctx.beginPath()
  ctx.moveTo(points[0],points[1])
  for(let i=2;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1])
  if(closed)ctx.closePath()
}
export function starPoints(w,h,offset=0){
  return Array.from({length:10},(_,i)=>{
    const angle=i*Math.PI/5-Math.PI/2,ratio=i%2?.42:1
    return [w/2+Math.cos(angle)*Math.max(0,w/2-offset)*ratio,h/2+Math.sin(angle)*Math.max(0,h/2-offset)*ratio]
  }).flat()
}
export function paintVisualElement(ctx,layer,pageNumber,assets){
  const {kind,w,h,fill,stroke}=layer, sw=Math.min(layer.strokeWidth||0,h/2,w/2), inset=stroke?sw/2:0
  ctx.save()
  if(layer.flipX||layer.flipY){
    ctx.translate(layer.flipX?w:0,layer.flipY?h:0)
    ctx.scale(layer.flipX?-1:1,layer.flipY?-1:1)
  }
  if(imageKinds.has(kind)){
    const image=assets.get(layer.src)
    if(image){
      if(layer.crop){
        const width=image.naturalWidth||image.width, height=image.naturalHeight||image.height
        const x=clamp(layer.crop.x,0,1-.001), y=clamp(layer.crop.y,0,1-.001)
        const cropWidth=clamp(layer.crop.w,.001,1-x), cropHeight=clamp(layer.crop.h,.001,1-y)
        ctx.drawImage(image,x*width,y*height,cropWidth*width,cropHeight*height,0,0,w,h)
      }else ctx.drawImage(image,0,0,w,h)
    }
    ctx.restore();return
  }
  if(textKinds.has(kind)){
    const {lines,size,lineHeight}=wrapLayerText(layer,pageNumber)
    const align=layer.align||'center'
    set(ctx,'font',layerFont(layer,size))
    set(ctx,'fillStyle',fill||'#182239')
    set(ctx,'textAlign',align)
    set(ctx,'textBaseline','top')
    if(layer.textBackground){
      set(ctx,'fillStyle',layer.textBackground)
      ctx.fillRect(0,0,w,h)
      set(ctx,'fillStyle',fill||'#182239')
    }
    const x=align==='left'?0:align==='right'?w:w/2
    lines.forEach((line,index)=>ctx.fillText(line,x,(h-lines.length*lineHeight)/2+lineHeight*index,w))
    ctx.restore();return
  }
  set(ctx,'strokeStyle',stroke||fill||'#3553e7')
  set(ctx,'fillStyle',fill||stroke||'#3553e7')
  set(ctx,'lineWidth',Math.max(.1,sw))
  set(ctx,'lineJoin','round')
  set(ctx,'lineCap','round')
  if(kind==='line'||kind==='arrow'){
    poly(ctx,[sw/2,h/2,w-sw/2,h/2]);ctx.stroke()
    if(kind==='arrow'){
      const head=Math.min(w*.28,h*.46,Math.max(sw*3,5))
      set(ctx,'fillStyle',stroke||fill)
      poly(ctx,[w-sw/2,h/2,w-sw/2-head,h/2-head,w-sw/2-head,h/2+head],true)
      ctx.fill()
    }
  }else if(kind==='drawing'||kind==='check'){
    const points=kind==='check'?[.12,.52,.40,.8,.88,.20]:layer.points
    if(points.length>=4){poly(ctx,points.map((value,index)=>value*(index%2?h:w)));ctx.stroke()}
  }else{
    ctx.beginPath()
    if(kind==='circle')ctx.ellipse(w/2,h/2,Math.max(.1,w/2-inset),Math.max(.1,h/2-inset),0,0,2*Math.PI)
    else if(kind==='star')poly(ctx,starPoints(w,h,inset),true)
    else ctx.rect(inset,inset,Math.max(.1,w-2*inset),Math.max(.1,h-2*inset))
    if(fill)ctx.fill()
    if(stroke&&sw)ctx.stroke()
  }
  ctx.restore()
}
export function initialPlacement(item) {
  const {x,y,w,h,angle}=item
  return {...item,placement:{x,y,w,h,angle}}
}
export function cloneLayers(layers,offset=0,regroup=true){
  const groups=new Map()
  return layers.map(layer=>{
    if(regroup&&layer.group&&!groups.has(layer.group))groups.set(layer.group,uid())
    return initialPlacement({...layer,id:uid(),x:layer.x+offset,y:layer.y+offset,group:regroup?(groups.get(layer.group)||''):layer.group})
  })
}
export function rotatePage(page){
  return {...page,width:page.height,height:page.width,turn:normalizeAngle(page.turn+90),
    layers:page.layers.map(layer=>initialPlacement({...layer,x:round(page.height-layer.y),y:layer.x,angle:normalizeAngle(layer.angle+90)}))}
}
export function readVisualImage(file){
  return createImageBitmap(file).then(image=>{
    if(image.width*image.height>32e6||Math.max(image.width,image.height)>8192){image.close();throw Error('Use images under 32 megapixels and 8192 pixels per side.')}
    return image
  })
}
export function alignLayers(layers,picked,page,mode){
  const member=layers.filter(layer=>picked.includes(layer.id)&&!layer.locked)
  return layers.map(layer=>{
    if(!member.includes(layer))return layer
    const rad=layer.angle*Math.PI/180, dx=(Math.abs(layer.w*Math.cos(rad))+Math.abs(layer.h*Math.sin(rad)))/2, dy=(Math.abs(layer.w*Math.sin(rad))+Math.abs(layer.h*Math.cos(rad)))/2
    if(mode==='left')return {...layer,x:round(dx)}
    if(mode==='center')return {...layer,x:round(page.width/2)}
    if(mode==='right')return {...layer,x:round(page.width-dx)}
    if(mode==='top')return {...layer,y:round(dy)}
    if(mode==='middle')return {...layer,y:round(page.height/2)}
    return {...layer,y:round(page.height-dy)}
  })
}
export function pickGroup(layers,layer){
  return !layer?.group?layer?[layer.id]:[]:layers.filter(item=>item.group===layer.group&&!item.hidden).map(item=>item.id)
}
export function paintVisualLayers(canvas,page,index,assets){
  const ctx=canvas.getContext('2d')
  ctx.save()
  ctx.scale(canvas.width/page.width,canvas.height/page.height)
  for(const item of page.layers){
    if(item.hidden||item.opacity<=0)continue
    ctx.save()
    ctx.translate(item.x,item.y)
    ctx.rotate((item.angle||0)*Math.PI/180)
    ctx.translate(-item.w/2,-item.h/2)
    ctx.globalAlpha=item.opacity??1
    ctx.globalCompositeOperation=item.blend||'source-over'
    paintVisualElement(ctx,item,index,assets)
    ctx.restore()
  }
  ctx.restore()
  return canvas
}
export async function paintRaster(page,index,background,assets,format='png'){
  const canvas=makeCanvas(page.width,page.height),ctx=canvas.getContext('2d')
  if(format==='jpeg'){ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)}
  if(background)ctx.drawImage(background,0,0,page.width,page.height)
  paintVisualLayers(canvas,page,index,assets)
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(data=>data?.type==='image/'+format?resolve(data):reject(Error('The browser could not export this format.')),'image/'+format,.92))
  return blob
}
