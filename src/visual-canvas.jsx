import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Group, Image as CanvasImage, Layer, Line, Rect, Shape, Stage, Text, Transformer } from 'react-konva/lib/ReactKonvaCore'
import 'konva/lib/shapes/Image'
import 'konva/lib/shapes/Line'
import 'konva/lib/shapes/Rect'
import 'konva/lib/shapes/Text'
import 'konva/lib/shapes/Transformer'
import { paintVisualElement, pickGroup } from './visual-model.js'

const GRID_STEP = 20
const RULER_SIZE = 23
const ANCHORS = ['top-left','top-center','top-right','middle-left','middle-right','bottom-left','bottom-center','bottom-right']
const DEFAULT_VIEW = { zoom:1, panX:0, panY:0 }
const EMPTY_GUIDES = { x:null, y:null }

const clamp = (value,min,max) => Math.max(min,Math.min(max,value))
const quantize = value => Math.round(value*1000)/1000
const measure = (a,b) => Math.hypot(a.x-b.x,a.y-b.y)
const center = (a,b) => ({ x:(a.x+b.x)/2, y:(a.y+b.y)/2 })
const extent = (start,end) => ({ x:Math.min(start.x,end.x), y:Math.min(start.y,end.y), w:Math.abs(start.x-end.x), h:Math.abs(start.y-end.y) })
const editable = target => target instanceof HTMLElement && !!target.closest('input,textarea,select,[contenteditable="true"],button')

function documentBounds(layers){
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(const {x,y,w,h,angle=0} of layers){
    const radians=angle*Math.PI/180
    const cos=Math.abs(Math.cos(radians)),sin=Math.abs(Math.sin(radians))
    const halfWidth=(cos*w+sin*h)/2,halfHeight=(sin*w+cos*h)/2
    left=Math.min(left,x-halfWidth)
    right=Math.max(right,x+halfWidth)
    top=Math.min(top,y-halfHeight)
    bottom=Math.max(bottom,y+halfHeight)
  }
  return {left,right,top,bottom}
}

function alignment(page,moving,scale,snapGrid,snapObjects){
  const movingIds=new Set(moving.map(layer=>layer.id))
  const x=[],y=[]
  if(snapObjects){
    x.push(0,page.width/2,page.width)
    y.push(0,page.height/2,page.height)
    for(const layer of page.layers){
      if(movingIds.has(layer.id)||layer.hidden)continue
      const {left,right,top,bottom}=documentBounds([layer])
      x.push(left,(left+right)/2,right)
      y.push(top,(top+bottom)/2,bottom)
    }
  }
  return {bounds:documentBounds(moving),x,y,snapGrid,threshold:6/scale}
}

function offsetToGuide(offset,stops,anchors,threshold,snapGrid){
  let result=offset,guide=null,bestDistance=threshold
  for(const anchor of anchors){
    const position=anchor+offset
    for(const stop of stops){
      const gap=stop-position
      const distance=Math.abs(gap)
      if(distance<=bestDistance){
        bestDistance=distance
        result=offset+gap
        guide=stop
      }
    }
  }
  if(guide===null&&snapGrid){
    const start=anchors[0]
    result=Math.round((start+offset)/GRID_STEP)*GRID_STEP-start
  }
  return {result,guide}
}

function shapeTarget(node){
  let current=node
  while(current){
    const id=current.getAttr('visualLayerId')
    if(id)return {id}
    if(current.getClassName()==='Transformer')return {transformer:true}
    current=current.getParent()
  }
  return {}
}

function retainEdgeRatio(previous,proposed,anchor){
  const {rotation=0}=proposed
  if(anchor==='middle-left'||anchor==='middle-right'){
    const height=previous.height*proposed.width/previous.width
    const shift=(proposed.height-height)/2
    return {...proposed,height,x:proposed.x-Math.sin(rotation)*shift,y:proposed.y+Math.cos(rotation)*shift}
  }
  if(anchor==='top-center'||anchor==='bottom-center'){
    const width=previous.width*proposed.height/previous.height
    const shift=(proposed.width-width)/2
    return {...proposed,width,x:proposed.x+Math.cos(rotation)*shift,y:proposed.y+Math.sin(rotation)*shift}
  }
  return proposed
}

function rulerTicks(length,origin,scale){
  const ideal=42/scale
  const power=10**Math.floor(Math.log10(ideal))
  const major=([1,2,5,10].find(value=>value*power>=ideal)||10)*power
  const step=major/5
  const first=Math.ceil((RULER_SIZE-origin)/scale/step)
  const last=Math.floor((length-origin)/scale/step)
  return Array.from({length:Math.max(0,last-first+1)},(_,index)=>{
    const increment=first+index
    const value=increment*step
    return {position:origin+value*scale,value,major:increment%5===0}
  })
}

function Rulers({width,height,x,y,scale,colors,unit}){
  const axes=[
    {name:'x',ticks:rulerTicks(width,x,scale)},
    {name:'y',ticks:rulerTicks(height,y,scale)}
  ]
  return <Group listening={false}>
    <Rect width={width} height={RULER_SIZE} fill={colors.panel}/>
    <Rect width={RULER_SIZE} height={height} fill={colors.panel}/>
    <Line points={[RULER_SIZE,RULER_SIZE,width,RULER_SIZE]} stroke={colors.border} strokeWidth={1}/>
    <Line points={[RULER_SIZE,RULER_SIZE,RULER_SIZE,height]} stroke={colors.border} strokeWidth={1}/>
    <Text x={5} y={7} text={unit} fill={colors.muted} fontSize={10} fontFamily="system-ui"/>
    {axes.map(({name,ticks})=>ticks.map(({position,value,major})=>{
      const edge=RULER_SIZE-1
      const tickStart=edge-(major?7:4)
      const drawX=name==='x'
      const shift=2
      const members=drawX?[position,tickStart,position,edge]:[tickStart,position,edge,position]
      return <Group key={name+position}>
        <Line points={members} stroke={colors.muted} strokeWidth={1} opacity={major ? .8 : .42}/>
        {major&&<Text x={drawX?position+shift:3} y={drawX?3:position-shift} rotation={drawX?0:-90} offsetX={drawX?0:12} text={String(quantize(value))} fill={colors.muted} fontSize={9} fontFamily="system-ui"/>}
      </Group>
    }))}
  </Group>
}

let checkerTile
function drawPaper(context,shape){
  if(!checkerTile){
    checkerTile=Object.assign(document.createElement('canvas'),{width:32,height:32})
    const tile=checkerTile.getContext('2d')
    tile.fillStyle='#fff'
    tile.fillRect(0,0,32,32)
    tile.fillStyle='#e9edf1'
    tile.fillRect(0,0,16,16)
    tile.fillRect(16,16,16,16)
  }
  context.setAttr('fillStyle',context.createPattern(checkerTile,'repeat'))
  context.fillRect(0,0,shape.width(),shape.height())
}

function drawGrid(context,shape){
  const {width,height,gridStep,color,gridWidth}=shape.getAttrs()
  context.setAttr('strokeStyle',color)
  context.setAttr('globalAlpha',.36)
  context.setAttr('lineWidth',gridWidth)
  context.beginPath()
  for(let x=gridStep;x<width;x+=gridStep){context.moveTo(x,0);context.lineTo(x,height)}
  for(let y=gridStep;y<height;y+=gridStep){context.moveTo(0,y);context.lineTo(width,y)}
  context.stroke()
}

function hitLayer(context,shape){
  context.beginPath()
  context.rect(0,0,shape.width(),shape.height())
  context.closePath()
  context.fillStrokeShape(shape)
}

function resetNodes(nodes,layers){
  for(const layer of layers){
    const node=nodes.get(layer.id)
    node?.position({x:layer.x,y:layer.y})
    node?.rotation(layer.angle||0)
    node?.scale({x:1,y:1})
  }
}

function useColors(wrapper){
  const [colors,setColors]=useState({panel:'#fff',muted:'#626d81',border:'#c4cbd5',accent:'#4667ef'})
  useEffect(()=>{
    const root=document.documentElement
    const refresh=()=>{
      const style=getComputedStyle(wrapper.current||root)
      const token=(name,fallback)=>style.getPropertyValue(name).trim()||fallback
      setColors({
        panel:token('--panel','#fff'),
        muted:token('--muted','#626d81'),
        border:token('--line-strong','#c4cbd5'),
        accent:token('--accent','#4667ef')
      })
    }
    refresh()
    const observer=new MutationObserver(refresh)
    observer.observe(root,{attributes:true,attributeFilter:['data-theme','class']})
    return ()=>observer.disconnect()
  },[wrapper])
  return colors
}

export default function VisualCanvas({
  page,pageNumber=1,background,assets,selection=[],onSelect,onUpdate,onDraw,onEdit,onContext,view=DEFAULT_VIEW,onView,
  tool='select',grid=false,rulers=false,snapGrid=false,snapObjects=true,className='',viewportRef,sourceType,onFileDrop
}){
  const wrapper=useRef(null),stage=useRef(null),transformer=useRef(null),nodes=useRef(new Map())
  const gesture=useRef(null),pointers=useRef(new Map()),lastTap=useRef(null),latestView=useRef(view)
  const spaceDown=useRef(false),shiftDown=useRef(false),cancelTransform=useRef(false)
  const [size,setSize]=useState({width:0,height:0})
  const [spaceHeld,setSpaceHeld]=useState(false),[panning,setPanning]=useState(false)
  const [dropActive,setDropActive]=useState(false)
  const [guides,setGuides]=useState(EMPTY_GUIDES),[draft,setDraft]=useState(null),[marquee,setMarquee]=useState(null)
  const colors=useColors(wrapper)
  const pageWidth=page?.width||1,pageHeight=page?.height||1
  const rulerSpace=rulers?RULER_SIZE:0
  const inset=size.width<540?24:54
  const fitScale=Math.max(.001,Math.min(2,Math.max(1,size.width-rulerSpace-inset)/pageWidth,Math.max(1,size.height-rulerSpace-inset)/pageHeight))
  const scale=view.zoom==='actual'?1:fitScale*(Number(view.zoom)||1)
  const x=(size.width+rulerSpace-pageWidth*scale)/2+(view.panX||0)
  const y=(size.height+rulerSpace-pageHeight*scale)/2+(view.panY||0)
  const coarse=typeof window!=='undefined'&&window.matchMedia('(pointer:coarse)').matches
  const activeTool=spaceHeld?'hand':tool
  const imageSource=sourceType?sourceType==='image':page?.sourceIndex==null
  const selectedLayers=(page?.layers||[]).filter(layer=>selection.includes(layer.id)&&!layer.hidden)
  const transformable=selectedLayers.filter(layer=>!layer.locked)
  const transformIds=transformable.map(layer=>layer.id).join(',')
  const visibleGridStep=GRID_STEP*Math.max(1,Math.ceil(9/(scale*GRID_STEP)))

  function keepWrapper(element){
    wrapper.current=element
    if(typeof viewportRef==='function')viewportRef(element)
    else if(viewportRef)viewportRef.current=element
  }

  useLayoutEffect(()=>{
    const element=wrapper.current
    if(!element)return
    const refresh=()=>setSize({width:element.clientWidth,height:element.clientHeight})
    refresh()
    const observer=new ResizeObserver(refresh)
    observer.observe(element)
    return ()=>observer.disconnect()
  },[])

  useLayoutEffect(()=>{
    latestView.current=view
    transformer.current?.forceUpdate()
  },[view,scale,x,y])

  useLayoutEffect(()=>{
    const control=transformer.current
    if(!control)return
    const selected=transformIds.split(',').map(id=>nodes.current.get(id)).filter(Boolean)
    control.nodes(activeTool==='select'?selected:[])
    control.forceUpdate()
    control.getLayer()?.batchDraw()
    return ()=>control.nodes([])
  },[page?.id,transformIds,activeTool])

  useEffect(()=>{
    if(!page?.id)return
    function down(event){
      if(event.key==='Shift')shiftDown.current=true
      if(event.code!=='Space'||editable(event.target)||event.altKey||event.ctrlKey||event.metaKey||transformer.current?.isTransforming())return
      event.preventDefault()
      spaceDown.current=true
      setSpaceHeld(true)
    }
    function up(event){
      if(event.key==='Shift')shiftDown.current=false
      if(event.code==='Space'){
        spaceDown.current=false
        setSpaceHeld(false)
      }
    }
    function blur(){
      shiftDown.current=false
      spaceDown.current=false
      setSpaceHeld(false)
    }
    window.addEventListener('keydown',down)
    window.addEventListener('keyup',up)
    window.addEventListener('blur',blur)
    return ()=>{
      window.removeEventListener('keydown',down)
      window.removeEventListener('keyup',up)
      window.removeEventListener('blur',blur)
    }
  },[page?.id])

  function nextView(value){
    latestView.current=value
    onView?.(value)
  }

  function updateZoom(previousPoint,nextPoint,startScale,previousView,nextScale){
    const bounded=clamp(nextScale,Math.min(fitScale*.15,.15),Math.max(4,fitScale*8))
    const centerX=(size.width+rulerSpace)/2,centerY=(size.height+rulerSpace)/2
    const fromX=centerX-pageWidth*startScale/2+(previousView.panX||0)
    const fromY=centerY-pageHeight*startScale/2+(previousView.panY||0)
    const docX=(previousPoint.x-fromX)/startScale,docY=(previousPoint.y-fromY)/startScale
    nextView({
      zoom:bounded/fitScale,
      panX:nextPoint.x-docX*bounded-centerX+pageWidth*bounded/2,
      panY:nextPoint.y-docY*bounded-centerY+pageHeight*bounded/2
    })
  }

  const zoomAt=useRef(null)
  zoomAt.current=event=>{
    if(!page||editable(event.target))return
    event.preventDefault()
    const point=localPoint(event)
    const previous=latestView.current
    const previousScale=previous.zoom==='actual'?1:fitScale*(Number(previous.zoom)||1)
    const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?size.height:1)
    const proposed=previousScale*Math.exp(clamp(-delta*.002,-.45,.45))
    updateZoom(point,point,previousScale,previous,proposed)
  }

  useEffect(()=>{
    const element=wrapper.current
    if(!element)return
    const wheel=event=>zoomAt.current?.(event)
    element.addEventListener('wheel',wheel,{passive:false})
    return ()=>element.removeEventListener('wheel',wheel)
  },[])

  useEffect(()=>{
    gesture.current=null
    pointers.current.clear()
    lastTap.current=null
    setGuides(EMPTY_GUIDES)
    setDraft(null)
    setMarquee(null)
    setPanning(false)
    setDropActive(false)
  },[page?.id])

  function localPoint(event){
    const rect=wrapper.current.getBoundingClientRect()
    return {x:event.clientX-rect.left,y:event.clientY-rect.top}
  }

  function documentPoint(point){
    return {x:(point.x-x)/scale,y:(point.y-y)/scale}
  }

  function pagePoint(point){
    const doc=documentPoint(point)
    return {x:clamp(doc.x,0,pageWidth),y:clamp(doc.y,0,pageHeight)}
  }

  function selectionAt(point){
    return shapeTarget(stage.current?.getIntersection(point))
  }

  function capture(pointerId){
    try{wrapper.current?.setPointerCapture(pointerId)}catch{}
  }

  function startPinch(event){
    const [first,second]=[...pointers.current.values()]
    if(gesture.current?.kind==='move')resetNodes(nodes.current,gesture.current.layers)
    if(transformer.current?.isTransforming()){
      cancelTransform.current=true
      transformer.current.stopTransform()
    }
    setDraft(null)
    setMarquee(null)
    setGuides(EMPTY_GUIDES)
    const previous=latestView.current
    gesture.current={
      kind:'pinch',
      center:center(first,second),
      distance:Math.max(1,measure(first,second)),
      scale:previous.zoom==='actual'?1:fitScale*(Number(previous.zoom)||1),
      view:previous
    }
    capture(event.pointerId)
    setPanning(true)
  }

  function pointerDown(event){
    if(!page||event.button>1)return
    const screen=localPoint(event)
    if(event.pointerType==='touch'){
      pointers.current.set(event.pointerId,screen)
      if(pointers.current.size>1){startPinch(event);return}
    }
    const target=selectionAt(screen)
    if(target.transformer&&event.button===0&&!spaceDown.current&&tool==='select')return
    wrapper.current.focus({preventScroll:true})
    if(event.button===1||tool==='hand'||spaceDown.current){
      event.preventDefault()
      gesture.current={kind:'pan',screen,view:latestView.current}
      setPanning(true)
      capture(event.pointerId)
      return
    }
    const doc=documentPoint(screen)
    const within=doc.x>=0&&doc.x<=pageWidth&&doc.y>=0&&doc.y<=pageHeight
    if(tool==='drawing'||tool==='signature'){
      if(!within)return
      const stroke=tool==='signature'?'#14233a':'#3456df'
      const strokeWidth=clamp(Math.min(pageWidth,pageHeight)*.004,1.25,8)
      const line={kind:'draw',points:[doc.x,doc.y],stroke,strokeWidth,signature:tool==='signature'}
      gesture.current=line
      setDraft(line)
      capture(event.pointerId)
      return
    }
    const layer=page.layers.find(item=>item.id===target.id)
    if(!layer){
      if(!event.shiftKey)onSelect?.([])
      gesture.current={kind:'marquee',initial:doc,latest:doc,prior:event.shiftKey?selection:[]}
      capture(event.pointerId)
      return
    }
    const ids=pickGroup(page.layers,layer)
    const already=selection.includes(layer.id)
    const next=event.shiftKey?(already?selection.filter(id=>!ids.includes(id)):[...new Set([...selection,...ids])]):already?selection:ids
    onSelect?.(next)
    if(event.shiftKey&&!next.includes(layer.id))return
    if(layer.locked)return
    const layers=page.layers.filter(item=>next.includes(item.id)&&!item.hidden&&!item.locked)
    gesture.current={
      kind:'move',initial:doc, screen, layers,
      snap:alignment(page,layers,scale,snapGrid,snapObjects),
      dx:0,dy:0,moved:false,
      tappedLayer:layer.id,clickSelection:ids,additive:event.shiftKey
    }
    capture(event.pointerId)
  }

  function pointerMove(event){
    const current=gesture.current
    if(!current)return
    const screen=localPoint(event)
    if(pointers.current.has(event.pointerId))pointers.current.set(event.pointerId,screen)
    if(current.kind==='pinch'){
      if(pointers.current.size<2)return
      const [first,second]=[...pointers.current.values()]
      const distance=Math.max(1,measure(first,second))
      updateZoom(current.center,center(first,second),current.scale,current.view,current.scale*distance/current.distance)
      return
    }
    if(current.kind==='pan'){
      nextView({...current.view,panX:(current.view.panX||0)+screen.x-current.screen.x,panY:(current.view.panY||0)+screen.y-current.screen.y})
      return
    }
    const doc=documentPoint(screen)
    if(current.kind==='marquee'){
      current.latest=doc
      if(Math.hypot(doc.x-current.initial.x,doc.y-current.initial.y)*scale>3)setMarquee(extent(current.initial,doc))
      return
    }
    if(current.kind==='draw'){
      const point=pagePoint(screen),length=current.points.length
      if(Math.hypot(point.x-current.points[length-2],point.y-current.points[length-1])*scale<1.3||length>=5000)return
      current.points=[...current.points,point.x,point.y]
      setDraft({...current})
      return
    }
    if(!current.moved&&measure(current.screen,screen)<3)return
    current.moved=true
    const {bounds,snapGrid:useGrid,x:xs,y:ys,threshold}=current.snap
    const shiftX=offsetToGuide(doc.x-current.initial.x,xs,[bounds.left,(bounds.left+bounds.right)/2,bounds.right],threshold,useGrid)
    const shiftY=offsetToGuide(doc.y-current.initial.y,ys,[bounds.top,(bounds.top+bounds.bottom)/2,bounds.bottom],threshold,useGrid)
    current.dx=shiftX.result
    current.dy=shiftY.result
    for(const layer of current.layers){
      nodes.current.get(layer.id)?.position({x:layer.x+current.dx,y:layer.y+current.dy})
    }
    transformer.current?.forceUpdate()
    setGuides({x:shiftX.guide,y:shiftY.guide})
  }

  function finishDrawing(current){
    if(current.points.length<4)return
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    for(let index=0;index<current.points.length;index+=2){
      const xPos=current.points[index],yPos=current.points[index+1]
      left=Math.min(left,xPos);right=Math.max(right,xPos);top=Math.min(top,yPos);bottom=Math.max(bottom,yPos)
    }
    const pad=current.strokeWidth/2
    left-=pad;right+=pad;top-=pad;bottom+=pad
    const w=right-left,h=bottom-top
    const points=current.points.map((value,index)=>index%2?(value-top)/h:(value-left)/w)
    onDraw?.({
      kind:'drawing',name:current.signature?'Signature':'Drawing',
      x:(left+right)/2,y:(top+bottom)/2,w,h,points,stroke:current.stroke,fill:current.stroke,strokeWidth:current.strokeWidth
    })
  }

  function pointerEnd(event,cancelled=false){
    pointers.current.delete(event.pointerId)
    const current=gesture.current
    if(!current)return
    if(current.kind==='pinch'&&pointers.current.size===1&&!cancelled){
      gesture.current={kind:'pan',screen:[...pointers.current.values()][0],view:latestView.current}
      return
    }
    gesture.current=null
    setGuides(EMPTY_GUIDES)
    setDraft(null)
    setMarquee(null)
    setPanning(false)
    if(current.kind==='move'){
      if(cancelled){resetNodes(nodes.current,current.layers);transformer.current?.forceUpdate();return}
      if(current.moved){
        const positions=current.layers.map(layer=>({id:layer.id,x:quantize(layer.x+current.dx),y:quantize(layer.y+current.dy)}))
        if(current.dx||current.dy)onUpdate?.(positions)
      }else{
        if(!current.additive)onSelect?.(current.clickSelection)
        if(event.pointerType==='touch'){
          const now=performance.now()
          const prior=lastTap.current
          if(prior?.id===current.tappedLayer&&now-prior.time<=320){
            lastTap.current=null
            onEdit?.(current.tappedLayer)
          }else lastTap.current={id:current.tappedLayer,time:now}
        }
      }
    }
    if(cancelled)return
    if(current.kind==='draw'){finishDrawing(current);return}
    if(current.kind!=='marquee'||measure(current.initial,current.latest)*scale<3)return
    const box=extent(current.initial,current.latest)
    const items=page.layers.filter(layer=>{
      if(layer.hidden)return false
      const b=documentBounds([layer])
      return b.right>=box.x&&b.left<=box.x+box.w&&b.bottom>=box.y&&b.top<=box.y+box.h
    })
    onSelect?.([...new Set([...current.prior,...items.flatMap(layer=>pickGroup(page.layers,layer))])])
  }

  function finishTransform(){
    if(cancelTransform.current||gesture.current?.kind==='pinch'||pointers.current.size>1){
      cancelTransform.current=false
      resetNodes(nodes.current,transformable)
      return
    }
    const transformed=[]
    for(const layer of transformable){
      const node=nodes.current.get(layer.id)
      if(!node)continue
      const w=quantize(layer.w*node.scaleX()),h=quantize(layer.h*node.scaleY())
      const angle=quantize(node.rotation())
      const next={id:layer.id,x:quantize(node.x()),y:quantize(node.y()),w,h,angle}
      node.scale({x:1,y:1})
      if(next.x!==layer.x||next.y!==layer.y||w!==layer.w||h!==layer.h||angle!==(layer.angle||0))transformed.push(next)
    }
    if(transformed.length)onUpdate?.(transformed)
  }

  function boundTransform(previous,proposed){
    const anchor=transformer.current?.getActiveAnchor()
    const next=shiftDown.current||transformable.length>1?retainEdgeRatio(previous,proposed,anchor):proposed
    const min=4*scale,max=Math.max(pageWidth,pageHeight)*8*scale
    return next.width<min||next.height<min||next.width>max||next.height>max?previous:next
  }

  function context(event){
    if(!page)return
    event.preventDefault()
    const target=selectionAt(localPoint(event))
    const layer=page.layers.find(item=>item.id===target.id)
    if(layer&&!selection.includes(layer.id))onSelect?.(pickGroup(page.layers,layer))
    onContext?.({id:layer?.id||null,x:event.clientX,y:event.clientY})
  }

  const cursor=panning?'grabbing':activeTool==='hand'?'grab':activeTool==='select'?'default':'crosshair'
  return <div
    ref={keepWrapper} className={'visual-canvas '+className}
    role="region" aria-label="Editing canvas" tabIndex={0}
    data-tool={activeTool} data-panning={panning} data-drop-active={dropActive} data-canvas-scale={scale} data-canvas-fit-scale={fitScale}
    data-document-origin-x={x} data-document-origin-y={y}
    style={{touchAction:'none',cursor}}
    onPointerDown={pointerDown} onPointerMove={pointerMove}
    onPointerUp={pointerEnd} onPointerCancel={event=>pointerEnd(event,true)}
    onLostPointerCapture={event=>{if(gesture.current&&pointers.current.has(event.pointerId))pointerEnd(event,true)}}
    onTouchStartCapture={event=>{if(event.touches.length>1)event.stopPropagation()}}
    onTouchMoveCapture={event=>{if(gesture.current?.kind==='pinch'||event.touches.length>1)event.stopPropagation()}}
    onContextMenu={context}
    onDragOver={event=>{
      if(!onFileDrop||!event.dataTransfer.types.includes('Files'))return
      event.preventDefault()
      event.dataTransfer.dropEffect='copy'
      setDropActive(true)
    }}
    onDragLeave={event=>{if(!(event.relatedTarget instanceof Node)||!event.currentTarget.contains(event.relatedTarget))setDropActive(false)}}
    onDrop={event=>{
      if(!onFileDrop||!event.dataTransfer.files.length)return
      event.preventDefault()
      setDropActive(false)
      onFileDrop([...event.dataTransfer.files],pagePoint(localPoint(event)))
    }}
    onDoubleClick={event=>{
      const target=selectionAt(localPoint(event))
      if(target.id)onEdit?.(target.id)
    }}
  >
    {!!page&&!!size.width&&!!size.height&&<Stage ref={stage} width={size.width} height={size.height}>
      <Layer listening={false}>
        <Group x={x} y={y} scaleX={scale} scaleY={scale}>
          <Rect width={pageWidth} height={pageHeight} fill="#fff" shadowColor="#122137" shadowBlur={18/scale} shadowOpacity={.2} shadowOffset={{x:0,y:4/scale}} listening={false}/>
          {imageSource&&<Shape width={pageWidth} height={pageHeight} sceneFunc={drawPaper} listening={false}/>}
        </Group>
      </Layer>
      <Layer>
        <Group x={x} y={y} scaleX={scale} scaleY={scale}>
          <Group clipX={0} clipY={0} clipWidth={pageWidth} clipHeight={pageHeight}>
            {background&&<CanvasImage image={background} width={pageWidth} height={pageHeight} listening={false}/>}
            {page.layers.filter(layer=>!layer.hidden).map(layer=><Group key={layer.id}
              ref={node=>{if(node)nodes.current.set(layer.id,node);else nodes.current.delete(layer.id)}}
              x={layer.x} y={layer.y} offsetX={layer.w/2} offsetY={layer.h/2} rotation={layer.angle||0}
              opacity={layer.opacity??1} visualLayerId={layer.id}
            >
              <Shape width={layer.w} height={layer.h} fill="#000" globalCompositeOperation={layer.blend||'source-over'}
                perfectDrawEnabled={false} sceneFunc={context=>paintVisualElement(context,layer,pageNumber,assets)}
                hitFunc={hitLayer}/>
            </Group>)}
          </Group>
        </Group>
      </Layer>
      <Layer>
        <Group x={x} y={y} scaleX={scale} scaleY={scale} clipX={0} clipY={0} clipWidth={pageWidth} clipHeight={pageHeight} listening={false}>
          {grid&&<Shape width={pageWidth} height={pageHeight} gridStep={visibleGridStep} gridWidth={1/scale} color={colors.accent} sceneFunc={drawGrid}/>}
          {draft&&<Line points={draft.points} stroke={draft.stroke} strokeWidth={draft.strokeWidth} lineCap="round" lineJoin="round"/>}
          {guides.x!==null&&<Line points={[guides.x,0,guides.x,pageHeight]} stroke={colors.accent} strokeWidth={1.2/scale} dash={[5/scale,4/scale]}/>}
          {guides.y!==null&&<Line points={[0,guides.y,pageWidth,guides.y]} stroke={colors.accent} strokeWidth={1.2/scale} dash={[5/scale,4/scale]}/>}
          {selectedLayers.filter(layer=>layer.locked).map(layer=><Rect key={layer.id} width={layer.w} height={layer.h}
            x={layer.x} y={layer.y} offsetX={layer.w/2} offsetY={layer.h/2}
            rotation={layer.angle||0} stroke={colors.accent} strokeWidth={1/scale} dash={[4/scale,3/scale]}/>)}
        </Group>
        <Transformer ref={transformer}
          visible={activeTool==='select'&&!!transformable.length} listening={activeTool==='select'}
          keepRatio={transformable.length>1} enabledAnchors={ANCHORS} flipEnabled={false}
          anchorSize={coarse?16:9} anchorCornerRadius={2} anchorStroke={colors.accent} anchorFill="#fff"
          borderStroke={colors.accent} borderStrokeWidth={1} anchorStrokeWidth={1.25}
          anchorStyleFunc={coarse?anchor=>anchor.hitStrokeWidth(16):undefined}
          rotateAnchorOffset={coarse?34:23} padding={0}
          rotationSnaps={[0,45,90,135,180,225,270,315,360]} rotationSnapTolerance={4}
          boundBoxFunc={boundTransform} onTransformEnd={finishTransform}/>
        {marquee&&<Rect x={x+marquee.x*scale} y={y+marquee.y*scale} width={marquee.w*scale} height={marquee.h*scale}
          fill={colors.accent} stroke={colors.accent} opacity={.24} strokeWidth={1} listening={false}/>}
        {rulers&&<Rulers width={size.width} height={size.height} x={x} y={y} scale={scale} colors={colors} unit={imageSource?'px':'pt'}/>}
      </Layer>
    </Stage>}
  </div>
}
