export function bitmap(pixels,w,h) {
  const stride=Math.ceil(w*3/4)*4
  const bytes=new Uint8Array(54+stride*h), view=new DataView(bytes.buffer)
  bytes[0]=66; bytes[1]=77
  view.setUint32(2,bytes.length,true); view.setUint32(10,54,true); view.setUint32(14,40,true)
  view.setInt32(18,w,true); view.setInt32(22,h,true); view.setUint16(26,1,true); view.setUint16(28,24,true); view.setUint32(34,stride*h,true)
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const to=54+(h-y-1)*stride+x*3, from=(y*w+x)*4, alpha=pixels[from+3]/255
    for(let c=0;c<3;c++) bytes[to+c]=pixels[from+2-c]*alpha+255*(1-alpha)
  }
  return bytes
}
export function icon(png) {
  const bytes=new Uint8Array(22+png.length), view=new DataView(bytes.buffer)
  const source=new DataView(png.buffer,png.byteOffset,png.byteLength)
  const w=source.getUint32(16), h=source.getUint32(20)
  view.setUint16(2,1,true); view.setUint16(4,1,true)
  bytes[6]=w===256?0:w; bytes[7]=h===256?0:h
  view.setUint16(10,1,true); view.setUint16(12,32,true); view.setUint32(14,png.length,true); view.setUint32(18,22,true)
  bytes.set(png,22)
  return bytes
}
