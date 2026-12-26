import {uiText} from './uiText.js';
import {bounds,edges,plus,mul,mix,dist,footprint,rectOf} from './plan.js';
import {FONT,NUM_FONT,fitText} from './merch.js';
import {vectorPage,readingAngle,displayDrawing} from './vector-page.js';
import {recognize} from './cad.js';
function canvas(w,h){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);
 return [c,ctx];
}
export function sampleSource(sample){
 const {w,d}=bounds(sample.outline),u=920/Math.max(w,d),W=Math.ceil(w*u)+210,H=Math.ceil(d*u)+210;
 const [image,g]=canvas(W,H);
 const scale=p=>p.map(n=>sample.precise?105+n*u:Math.round(105+n*u));
 const outline=sample.outline.map(scale),blocks=sample.blocks.map(scale);
 const stroke=(a,b)=>{g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke()};
 const door=sample.door;
 g.lineJoin='miter';g.strokeStyle='#c6d0d1';g.lineWidth=1;
 const dim=(x,z,len,measure,rotate=false)=>{
  g.save();g.translate(x,z);if(rotate)g.rotate(-Math.PI/2);
  stroke([0,0],[len,0]);stroke([0,-15],[0,30]);stroke([len,-15],[len,30]);
  for(const a of [0,len])stroke([a-7,6],[a+7,-6]);
  g.textAlign='center';g.font='22px '+NUM_FONT;g.fillStyle='#698080';
  g.fillText(Math.round(measure*1000)+' mm',len/2,-12);
  g.restore();
 };
 dim(105,51,w*u,w);dim(58,105+d*u,d*u,d,true);
 g.lineWidth=11;g.strokeStyle='#24363d';g.fillStyle='#24363d';g.lineCap='square';
 for(const [i,[a,b]] of edges(outline).entries()){
  if(sample.precise){
   let end=0;
   for(const d of [door,...(door.extra||[])].filter(d=>d.edge===i).sort((l,r)=>l.t-r.t)){
    const half=d.width/2*u/dist(a,b);
    stroke(mix(a,b,end),mix(a,b,d.t-half));end=d.t+half;
   }
   stroke(mix(a,b,end),b);continue;
  }
  if(i!==door.edge){stroke(a,b);continue}
  const half=(sample.precise?door.width/2:.93)*u/dist(a,b),left=mix(a,b,door.t+half),right=mix(a,b,door.t-half);
  stroke(a,right);stroke(left,b);
  if(!sample.precise){g.save();g.lineWidth=2;g.strokeStyle='#9db3b1';
  for(const [p,side] of [[right,-1],[left,1]]){
   const [x,z]=p;stroke(p,[x,z-.9*u]);
   g.beginPath();g.arc(x,z,.9*u,-Math.PI/2,side===1?0:-Math.PI,side===-1);g.stroke();
  }
  g.restore()}g.save();g.fillStyle='#408680';g.font='bold 26px '+FONT;g.textAlign='center';
  const pt=mix(a,b,door.t);if(!sample.precise)fitText(g,uiText.entrance,pt[0],pt[1]+52,150);g.restore();
 }
 for(const b of blocks){g.beginPath();for(const [x,y] of footprint(rectOf(b)))g.lineTo(x,y);g.closePath();g.fill()}
 g.font='22px '+FONT;g.fillStyle='#95a6a7';g.textAlign='center';
 g.fillText(sample.name+'  /  '+sample.area+' m²',W/2,H*.33);
 return {image,name:sample.name,outline,blocks,door:{...door},isSample:true};
}
// 分区只在本机裁出预览。原 PDF 不随工程导出，重开后由轮廓、柜位重画。
export function partSource({cad,sheet,name,pages,reviewScope},active){
 const part=cad.parts[active],{rect:[x,y,w,h]}=part;
 const [image,g]=canvas(w,h);
 if(sheet)g.drawImage(sheet,x,y,w,h,0,0,w,h);
 const {outline,blocks,door}=part;
 const local={...cad,active};
 if(active!==cad.active){delete local.include;delete local.selected;delete local.tillMode;delete local.entryWidth;delete local.clearHeight;if(local.fit)local.fit='auto'}
 return {image,sheet,name,pages,reviewScope,cad:local,outline,blocks,door,
  confident:true,found:false,initialBlocks:blocks.length,isSample:false,refine:true};
}
let pdfjs;
async function readPDF(file){
 if(!pdfjs){
  try{
   pdfjs=await import('/assets/store-planner/pdf-6.5.438.js');
   pdfjs.GlobalWorkerOptions.workerSrc='/assets/store-planner/pdf-worker-6.5.438.js';
  }catch{throw Error(uiText.pdfFailed)}
 }
 const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),disableAutoFetch:true,disableStream:true,
  isEvalSupported:false,useWasm:false,useWorkerFetch:false,useSystemFonts:true,maxImageSize:35000000,verbosity:0});
 try{
  const doc=await task.promise;
  const page=await doc.getPage(1);
  const raw=page.getViewport({scale:1}),factor=Math.min(4,2300/Math.max(raw.width,raw.height));
  const view=page.getViewport({scale:factor});
  if(!view.width||!view.height)throw Error();
  const [image,ctx]=canvas(Math.ceil(view.width),Math.ceil(view.height));
  await page.render({canvasContext:ctx,canvas:image,viewport:view,annotationMode:0}).promise;
  let cad;
  try{
   const [text,ops]=await Promise.all([page.getTextContent({disableNormalization:true}),page.getOperatorList({annotationMode:0})]);
   const rotation=readingAngle(text.items);
   const upright=page.getViewport({scale:1,rotation});
   const detected=recognize(vectorPage(text.items,ops,upright,pdfjs.OPS),factor);
   cad=displayDrawing(detected,(raw.rotation-rotation+360)%360,upright.width*factor,upright.height*factor);
  }catch{
   // 扫描件、无尺寸或无法可靠校准的页面仍可使用原来的手动描图。
  }
  return {image,pages:doc.numPages,cad:cad?.parts.length?cad:undefined,excluded:cad?.excluded};
 }catch(e){
  throw Error(e?.name==='PasswordException'?uiText.pdfLocked:uiText.pdfFailed);
 }finally{await task.destroy().catch(()=>{})}
}
export async function loadDrawing(file){
 if(!file||file.size<12)throw Error(uiText.unreadable);
 if(file.size>20*1024*1024)throw Error(uiText.planTooLarge);
 const raw=new Uint8Array(await file.slice(0,24).arrayBuffer());
 const starts=(...prefix)=>prefix.every((v,i)=>raw[i]===v);
 const head=String.fromCharCode(...raw);
 if(head.startsWith('%PDF-'))return readPDF(file);
 const png=starts(137,80,78,71,13,10,26,10);
 if(!(png||starts(255,216,255)||(head.startsWith('RIFF')&&head.slice(8,12)==='WEBP')))throw Error(uiText.supportedFiles);
 if(png){
  const dv=new DataView(raw.buffer);
  if(dv.getUint32(16)*dv.getUint32(20)>45000000)throw Error(uiText.tooManyPixels);
 }
 const u=URL.createObjectURL(file.slice(0,file.size,png?'image/png':starts(255,216,255)?'image/jpeg':'image/webp'));
 try{
  const img=new Image();img.src=u;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;
  if(!w||!h||w*h>45000000)throw Error();
  const scale=Math.min(1,2400/Math.max(w,h));
  const [image,g]=canvas(Math.ceil(w*scale),Math.ceil(h*scale));g.drawImage(img,0,0,image.width,image.height);
  return {image};
 }catch{throw Error(uiText.invalidImage)}
 finally{URL.revokeObjectURL(u)}
}
