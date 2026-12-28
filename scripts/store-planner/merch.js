import * as T from 'three';
import {uiText} from './uiText.js';
import {detailView} from './detail-view.js';
import {distantGoods} from './distant-goods.js';
import {realMeshes} from './fixtures.js';
import {positions,showsHanging,hookRows,hooksPerRow} from './fixture-stock.js';
import {classicSlots,decks,bay,adjacent as nextBay} from './classic-stock.js';
import {displays} from './feature.js';
import {profiles,shapeItem} from './products.js';
import {hangPlan} from './peg-stock.js';
import {stock,PRODUCTS,shelfCatalog,pitchFor,rackDef,presentation,assortment} from './models.js';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {CATS,minus,dist,mix,plus,mul,edges,norm,perpendicular,dot,signed,inside,footprint,overlap} from './plan.js';

export const FONT=getComputedStyle(document.documentElement).fontFamily;

// 部分 WebKit 版本会漏绘超过 maxWidth 的字形，按实测宽度缩放字形并保留站点字体。
export function fitText(g,msg,x,y,limit){
 if(!(limit>0))return;
 const width=g.measureText(msg).width;
 if(width<=limit){g.fillText(msg,x,y);return}
 g.save();g.translate(x,y);g.scale(limit/width,1);g.fillText(msg,0,0);g.restore();
}
export const NUM_FONT=getComputedStyle(document.documentElement).getPropertyValue('--font-mono-stack').trim();
const INK='#184748',TEAL='#09615d',OAK='#c49160',LIGHT='#efcc9b',WHITE='#fffaf2',BRASS='#e6ad6b';
const COLORS=[
 ['#a3c9c1','#fbf7ee','#4b8e88','#efab76','#efd0b5','#bdd9d1'],
 ['#eec495','#de9159','#9bb8af','#f2d9ad','#fff1d8','#9b7559'],
 ['#5a99af','#b7d8e1','#ecfeff','#50acaa','#ebe9ec','#c9d9f2'],
 ['#ec9a9a','#e9b5bd','#fff0df','#cf8477','#fbcebe','#bc918a'],
 ['#36588a','#7299c5','#e9ab4d','#74afa6','#b5665d','#e5dbc4'],
 ['#a18abb','#efae76','#ed8891','#6ac3bc','#f5d07f','#dec4a1']
];
const beige='#e9d3b1';
// 包装使用同一款商品的名称、矢量图案和系列色，不虚构品牌、克重或价格。
function packageArt(p,sku,color){
 const paper='#fff6e3',ink='#273e43',care=sku.cat===2;
 const band=sku.id==='wash'||sku.id==='cleaner';
 const circle=(x,y,w,h,tone,angle=0)=>{
  p.fillStyle=tone;p.beginPath();p.ellipse(x,y,w,h,angle,0,2*Math.PI);p.fill();
 };
 const rect=(x,y,w,h,tone)=>{p.fillStyle=tone;p.fillRect(x,y,w,h)};
 const label=(msg,y,size,tone)=>{
  p.fillStyle=tone;p.font='800 '+size+'px '+FONT;fitText(p,msg,128,y,212);
 };
 rect(0,0,256,410,paper);
 if(band){
  rect(0,0,256,48,color);rect(0,362,256,48,color);
  label(sku.name,207,68,ink);
  for(const side of [-1,1])circle(128+side*20,111,31,17,'#58857d',side*.54);
  rect(71,299,114,6,color);
 }else{
  rect(10,10,236,390,color);rect(15,15,226,380,'#fffbf5');
  label(CATS[sku.cat].name,76,30,ink);
  const hue=care?'#356b76':'#945669';
  for(let i=0;i<7;i++){
   const a=i*Math.PI*2/7;
   circle(128+Math.sin(a)*44,187+Math.cos(a)*44,18,40,i%2?hue:color,-a);
  }
  circle(128,187,25,25,'#d9ae69');
  label(sku.name,312,38,ink);
  rect(92,353,72,4,hue);
 }
 const sheen=p.createLinearGradient(0,0,256,0);
 sheen.addColorStop(0,'#281e1a19');sheen.addColorStop(.28,'#ffffff35');sheen.addColorStop(.7,'#ffffff00');sheen.addColorStop(1,'#30232616');
 rect(0,0,256,410,sheen);
}
function labelTexture(key,color,kind){
 const canvas=document.createElement('canvas');
 canvas.width=kind==='endcap'||kind==='zone'?512:1024;canvas.height=kind==='endcap'?800:kind==='zone'?112:224;
 if(kind==='pack'){canvas.width=256;canvas.height=410}
 const p=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 p.fillStyle=color;p.fillRect(0,0,w,h);
 p.textAlign='center';p.textBaseline='middle';
 if(kind==='zone'){
  const {code,name}=CATS[key];
  p.font='bold 42px '+FONT;p.fillStyle='#fff';fitText(p,name,w*.59,h*.53,w*.77);
  p.fillStyle='#ffffff3a';p.fillRect(91,19,2,74);
  p.font='bold 38px '+FONT;p.fillStyle='#fff6ce';p.fillText(code,46,h*.53);
 }else if(kind==='brand'){
  p.font='bold 112px '+FONT;p.fillStyle='#fff8eb';
  p.fillText(key,w/2,96);
  p.fillStyle='#ffdfae';p.font='bold 30px '+FONT;p.fillText('H O M E   &   L I V I N G',w/2,182);
 }else if(kind==='header'){
  const group=CATS[key];
  p.fillStyle=color;p.fillRect(0,0,w,h);
  p.fillStyle='#ffffffb8';p.fillRect(0,0,w,h);
  p.textAlign='left';
  p.fillStyle='#243140';p.font='800 65px '+FONT;
  fitText(p,group.name,44,87,620);
  p.fillRect(44,134,240,3);p.fillStyle='#534049';p.font='bold 20px '+FONT;
  fitText(p,PRODUCTS.filter(a=>a.cat===key&&!a.smallItem).map(a=>a.name).join('   /   '),44,173,640);
  p.fillStyle='#ffffff7c';p.beginPath();p.arc(876,105,160,0,7);p.fill();
  p.fillStyle=color;
  for(let i=0;i<3;i++){
   let x=770+i*68;
   const h=85+i*19;
   if(key===5){
    p.beginPath();p.arc(x+16,96+i*19,29,0,7);p.fill();p.fillRect(x+13,85+i*19,4,71-i*15);
   }else if(key===1||key===4){
    p.fillRect(x-5,170-h,61,h);p.fillStyle='#ffffff9d';p.fillRect(x+8,97,34,14);p.fillStyle=color;
   }else{
    p.beginPath();p.roundRect(x,170-h,49,h,7);p.fill();p.fillRect(x+12,144-h,24,24);
    p.fillStyle='#fff8f5';p.fillRect(x+8,108,33,24);p.fillStyle=color;
   }
  }
 }else if(kind==='pack'){
  packageArt(p,key,color);
 }else if(kind==='endcap'){
   const c=CATS[key];p.fillStyle=c.color;p.fillRect(0,0,512,800);
   p.fillStyle='#ffffff14';p.beginPath();p.arc(425,470,254,0,7);p.fill();
   p.fillStyle='#ffffff1a';p.beginPath();p.arc(28,604,286,0,7);p.fill();
   p.fillStyle='#fff9ea';
   p.font='bold 52px '+FONT;fitText(p,c.name,w/2,100,w*.92);
   p.fillRect(177,160,158,5);
   p.font='bold 186px '+FONT;p.fillText(c.code,w/2,310);
   p.save();
   p.translate(256,542);p.scale(3.2,3.2);
   p.strokeStyle='#fff9ea';p.lineJoin='round';p.lineCap='round';p.lineWidth=3.6;
   const ico=[
    'M-30 -18 L16 -18 L15 10 Q15 25 0 25 L-14 25 Q-29 25 -29 8 Z M16 -13 Q42 -18 34 -1 Q32 6 16 7 M-10 -25 Q-15 -30 -9 -37 M3 -25 Q-3 -30 3 -37 M-35 32 L23 32',
    'M-32 -6 L-26 27 L26 27 L32 -6 Z M-36 -14 L36 -14 L36 -6 L-36 -6 Z M-10 4 L10 4 M-16 -14 L-8 -32 L8 -32 L16 -14',
    'M-14 -10 Q-30 -7 -30 8 L-30 32 L11 32 L11 8 Q11 -7 -5 -10 L-5 -21 L-14 -21 Z M-10 -21 L-10 -32 L13 -32 M16 0 Q30 -15 31 -23 Q42 -5 40 2 Q36 16 26 10 Z M-29 2 L10 2 M-29 20 L10 20',
    'M-25 -25 L-12 -34 L-12 -5 L-25 -5 Z M-29 -5 L-8 -5 L-8 31 L-29 31 Z M-29 4 L-8 4 M4 5 L30 5 L30 31 L4 31 Z M9 5 L9 -9 L25 -9 L25 5 M7 -10 L7 -17 L27 -17 L27 -10 Z',
    'M-24 -31 H24 V31 H-24 Z M-14 -31 V31 M-6 -12 H15 M-6 2 H15',
    'M0 -34 L10 -10 L36 -9 L16 7 L22 31 L0 17 L-22 31 L-16 7 L-36 -9 L-10 -10 Z'
   ][key]??'M-19 0 L19 0';
   p.stroke(new Path2D(ico));p.restore();
   p.font='bold 24px '+FONT;p.fillText('H O M E    M A R K E T',w/2,734);
  }else{
   p.fillStyle=kind==='light'?INK:'#fffdf1';p.font='700 86px '+FONT;fitText(p,key,w/2,h*.54,w*.94);
 }
 const t=new T.CanvasTexture(canvas);
 t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 return t;
}
function daylight(){
 const surface=document.createElement('canvas');surface.width=2048;surface.height=512;
 const g=surface.getContext('2d');
 const sky=g.createLinearGradient(0,0,0,512);
 for(const [t,c] of [[0,'#b6c7ce'],[.31,'#fcf8eb'],[.59,'#e8e7d8'],[.61,'#9aac99'],[.63,'#abb2b3'],[.76,'#cdd1cc'],[1,'#e3e0dc']])sky.addColorStop(t,c);
 g.fillStyle=sky;g.fillRect(0,0,2048,512);
 let r=17;const random=()=>((r=r*16807%2147483647)/2147483647);
 for(let i=-1;i<19;i++){
  const x=i*123,h=140+random()*185;
  g.fillStyle=random()>.5?'#d7dadd':'#e2e4e4';g.fillRect(x,318-h,121,h);
  g.fillStyle='#b9c6cc';
  for(let y=328-h;y<305;y+=31)for(let j=0;j<4;j++)g.fillRect(x+j*30+3,y,24,22);
 }
 for(let i=0;i<7;i++){
  let x=190+312*i+random()*76;
  g.fillStyle='#798078';g.fillRect(x-5,114,10,216);
  for(let k=0;k<75;k++){
   g.beginPath();g.arc(x+random()*164-82,90+random()*96,31+random()*35,0,7);
   g.fillStyle=['#99a99045','#a8ba9d67','#80977b42','#829a752a'][k%4];g.fill();
  }
 }
 g.fillStyle='#f0eee4';g.fillRect(0,405,2048,5);
 for(let x=0;x<2048;x+=206){g.beginPath();g.strokeStyle='#b9bebe';g.moveTo(x,411);g.lineTo(x+46,512);g.stroke()}
 g.fillStyle='#fcfcff47';g.fillRect(0,0,2048,512);
 const t=new T.CanvasTexture(surface);t.colorSpace=T.SRGBColorSpace;return t;
}
function tileTexture(){
 const el=document.createElement('canvas');el.width=el.height=512;
 const g=el.getContext('2d');
 g.fillStyle='#ede6d9';g.fillRect(0,0,512,512);
 for(let i=0;i<64;i++){
  const x=(i%8)*64,z=Math.floor(i/8)*64;
  g.fillStyle=['#f4ede4','#f3ece2','#f6efe5','#f2eade'][(i*73+Math.floor(i/5))%4];
  g.fillRect(x,z,63.5,63.5);
 }
 for(let i=0;i<7000;i++){
  g.fillStyle=i%2?'#31180308':'#ffffff35';
  g.fillRect((i*229.2)%512,(i*i*13.1)%512,1.5,1.5);
 }
 const t=new T.CanvasTexture(el);t.wrapS=t.wrapT=T.RepeatWrapping;
 t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;t.repeat.set(1/5.6,1/5.6);return t;
}
function shadeTexture(soft){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
 const g=canvas.getContext('2d'),data=g.createImageData(128,128);
 for(let j=0;j<128;j++)for(let i=0;i<128;i++){
  const a=(i-63.5)/64,b=(j-63.5)/64;
  const d=Math.max(0,1-(a**4+b**4)**.25);
  data.data[(i+j*128)*4+3]=soft?Math.min(65,d*73):Math.min(71,d*185);
 }
 g.putImageData(data,0,0);return new T.CanvasTexture(canvas);
}
// 每类几何体合批。近看视角有独立的陈列细节，模型静止时不需要渲染循环。
export function decorate(scene,model,solo=null,archive=null,{compact=false,software=false,bare=false,selected=null,noRoom=false}={}){
 let emitting=!solo,pivot=null,piece='',groupId='Architecture',productId='',misses=0;
 const modern=model.config.style!=='warm';
 const WHITE=modern?'#fafaf8':'#fff8ed',INK=modern?'#41474b':'#184748',TEAL=modern?'#354260':'#09615d';
 const LIGHT=modern?'#e2e0dd':'#efcc9b',OAK=modern?'#dddcd7':'#c49160',BRASS=modern?'#c7c6bd':'#e6ad6b';
 const accents=modern?['#628f93','#a08266','#7087a2','#d6949b','#5079a6','#efb957','#66767d']:CATS.map(c=>c.color);
 const root=new T.Group();scene.add(root);
 const geo={
  ...profiles(solo?48:model.info.count>110?8:12),
  box:new T.BoxGeometry(1,1,1),round:new RoundedBoxGeometry(1,1,1,1,.11),
  orb:new T.SphereGeometry(.5,software?5:8,software?4:6),tube:new T.CylinderGeometry(.5,.5,1,software?7:10),
  bowl:new T.CylinderGeometry(.5,.29,1,12),top:new T.CylinderGeometry(.27,.5,1,10),
  oval:new T.CircleGeometry(.5,24),panel:new T.PlaneGeometry(1,1),
  leaf:new T.SphereGeometry(.5,6,4),
  handle:new T.TorusGeometry(.31,.09,4,10)
 };
 const mats={
  matte:new T.MeshLambertMaterial(), ceramic:new T.MeshPhongMaterial({shininess:36,specular:0x272626}),
  lit:new T.MeshBasicMaterial({side:T.DoubleSide}),
  ao:new T.MeshBasicMaterial({map:shadeTexture(false),transparent:true,depthWrite:false}),
  soft:new T.MeshBasicMaterial({map:shadeTexture(true),transparent:true,depthWrite:false})
 };
 const walls=[],batches=new Map(),sides=[];
 const box=model.box,n=model.info.count;
 const level=!archive&&!solo&&n>=450?detailView(compact):null;
 let proxy=null,buildProgress=1;
 // 原图按标称长度铺满，柜数不再能代表商品量。按全量试摆的面数预判，
 // 只给内置商品切换已有的轻量版或低面数外形，用户上传的 GLB 与导出不替换。
 let faces=0,liteFaces=0;
 for(const [id,count] of model.inventory?.counts||[]){
  const item=model.config.assets?.[id];
  if(!item)continue;
  faces+=item.triangles*count;liteFaces+=(item.small||item).triangles*count;
 }
 const dense=!archive&&!solo&&(model.drawn&&n>=54||faces>5200000);
 const minimal=dense&&(liteFaces>4700000||compact&&liteFaces>2700000);
 const detail=dense?(n<175&&liteFaces<8000000?1:0):n<100?2:n<240?1:0;
 const matrix=new T.Matrix4(),world=new T.Matrix4();
 const resources=new Set(),color=new T.Color();
 const distant=software&&!archive&&!solo&&n>=900?distantGoods(resources):null;
 let parent=root,phase=0;
 const plane=(rot=0)=>new T.Matrix4().makeRotationY(-rot);
 function origin([x,z],U=[1,0],par=root){
  world.copy(plane(Math.atan2(U[1],U[0]))).setPosition(x,0,z);parent=par;
 }
 function part(g,x,y,z,w,h,d,c,mat='matte',rx=0,ry=0,rz=0){
  if(!emitting||archive&&noRoom&&!phase)return;
  if(rx||ry||rz)matrix.makeRotationFromEuler(new T.Euler(rx,ry,rz));else matrix.identity();
  matrix.scale(new T.Vector3(w,h,d));matrix.setPosition(x,y,z);if(pivot)matrix.premultiply(pivot);matrix.premultiply(world);
  if(archive){
   if(mat!=='ao'&&mat!=='soft'&&mat!=='outdoor')archive({name:piece||mat,groupId,productId,phase,geometry:geo[g],material:mats[mat],matrix,c});
   return;
  }
  const cell=distant&&phase===2&&['box','tube','orb'].includes(g)&&['matte','ceramic'].includes(mat)
   ?distant.bin(parent,matrix.elements[12],matrix.elements[14]):null;
  const key=[parent.id,g,mat,phase,!!proxy,cell?.key].join('~');
  if(!batches.has(key))batches.set(key,{parent,g,mat,phase,cell,transforms:[],colors:[]});
  const b=batches.get(key);
  if(proxy)(b.items??=[]).push(proxy);
  const off=b.colors.length;
  matrix.toArray(b.transforms,off/3*16);color.set(c).toArray(b.colors,off);
 }
 const cube=(...args)=>part('box',...args),round=(...args)=>part('round',...args),tube=(...args)=>part('tube',...args);
 const ao=(x,z,w,d,h=.009,soft=false)=>part('panel',x,h,z,w,d,1,'#ffffff',soft?'soft':'ao',-Math.PI/2);
 function placard(text,x,y,z,w,h,bg,kind='zone',rot=0){
  if(!emitting)return;
  const id=kind+':'+text+':'+bg;
  if(!mats[id])mats[id]=new T.MeshBasicMaterial({map:labelTexture(text,bg,kind)});
  part('panel',x,y,z,w,h,1,'#fff',id,0,rot);
 }
 function floor(thickness,y,clr,map=null){
  const points=model.outline.map(([x,z])=>new T.Vector2(x,-z));
  const shape=new T.Shape(points);
  const g=thickness?new T.ExtrudeGeometry(shape,{depth:thickness,bevelEnabled:false}):new T.ShapeGeometry(shape);
  g.rotateX(-Math.PI/2);
  const mat=new T.MeshLambertMaterial({color:clr,map,side:T.DoubleSide});
  const floor=new T.Mesh(g,mat);floor.position.y=y;floor.receiveShadow=true;
  root.add(floor);resources.add(g);resources.add(mat);if(map)resources.add(map);
 }
 if(!solo){floor(.18,-.21,'#d2bb9c');floor(.07,-.28,INK);floor(0,.003,modern?'#a9aeb4':'#dedfdb',tileTexture())}
 origin(box.c);ao(.10,.21,box.w*1.47,box.d*1.49,-.285,true);
 // 面向镜头的墙面可剖开；入口和柱的位置来自平面校准。
 // 店高只作用于建筑围护、吊顶及吊装件。柜高和商品始终用各自的物理尺寸。
 const ceilingHeight=model.roomHeight??3.138,rise=ceilingHeight-3.138,wallHeight=ceilingHeight-.018;
 const low=ceilingHeight<3.08;
 const back=edges(model.outline).map(([a,b],i)=>{
  const U=mul(norm(minus(b,a)),Math.sign(signed(model.outline)));
  return {i,a,b,L:dist(a,b),U,V:perpendicular(U),c:mix(a,b,.5)};
 });
 const hero=back.filter(e=>e.V[1]>.5&&e.L>3).sort((a,b)=>b.L-a.L)[0];
 for(const e of back){
  const {a,b,c,i,U,V,L}=e;
  groupId="Wall-"+i;
  const doors=(model.openings||[]).filter(d=>d.edge===i).map(d=>({...d,x:dot(minus(d.center,c),U)})).sort((u,v)=>u.x-v.x);
  const glass=(model.windows||[]).filter(d=>d.edge===i).map(d=>({...d,x:dot(minus(d.center,c),U)}))
   .filter(d=>doors.every(q=>Math.abs(d.x-q.x)>=(d.width+q.width)/2-.001)).sort((a,b)=>a.x-b.x);
  const side=new T.Group();root.add(side);walls.push({group:side,V,c,entry:doors.length>0});sides[i]=side;
  origin(c,U);
  if(doors.length){
   for(let j=0;j<=doors.length;j++){
    const s=j?doors[j-1].x+doors[j-1].width/2:-L/2;
    const t=j===doors.length?L/2:doors[j].x-doors[j].width/2;
    if(t-s<.02)continue;
    cube((s+t)/2,.05,-.04,t-s,.1,.115,LIGHT);
    cube((s+t)/2,.106,-.04,t-s,.012,.12,INK);
   }
  }else{
   cube(0,.062,-.038,L+.043,.13,.124,LIGHT);
   cube(0,.134,-.04,L+.04,.016,.12,INK);
  }
  origin(c,U,side);
  if(doors.length){

   for(let j=0;j<=Math.ceil(L/1.6);j++){
    const u=-L/2+L*j/Math.ceil(L/1.6);
    if(doors.every(d=>Math.abs(u-d.x)>d.width/2+.04))cube(u,(3.04+rise)/2,0,.052,3.04+rise,.068,INK);
   }
   for(const d of doors)for(const p of [-1,1])cube(d.x+p*d.width/2,(2.96+rise)/2,.008,.07,2.96+rise,.09,INK);
   // 玻璃门用两道横档和成对拉手标示，不在通道里另砌一段窗墙。
   for(const d of doors)if(d.glazed){
    for(const h of [.18,Math.min(2.48,wallHeight-.43)])cube(d.x,h,0,d.width,.046,.06,TEAL);
    for(const sign of [-1,1])cube(d.x+sign*.072,1.08,.04,.032,.62,.045,INK);
   }
   cube(0,2.93+rise,0,L,.38,.12,INK);
   for(const d of doors)placard(d.center===model.openings[0].center?uiText.entrance:uiText.exitLabel,d.x,2.92+rise,.064,Math.min(1.68,d.width),.32,INK,'caption');
  }else if(glass.length){
   // 分段砌墙，不把货架上方的装饰牌横穿橱窗。
   let left=-L/2;
   for(const w of glass){
    const stop=w.x-w.width/2;
    if(stop-left>.001)cube((stop+left)/2,wallHeight/2,-.044,stop-left,wallHeight,.122,WHITE);
    left=Math.max(left,w.x+w.width/2);
   }
   if(L/2-left>.001)cube((L/2+left)/2,wallHeight/2,-.044,L/2-left,wallHeight,.122,WHITE);
   cube(0,3.075+rise,-.02,L+.06,.09,.18,INK);
  }else{
   cube(0,wallHeight/2,-.044,L+.09,wallHeight,.122,modern?'#fafafa':'#f6ecdc');
   cube(0,1.16,.026,L,.02,.02,'#ddbf9c');
   if(model.config.series&&model.config.series!=='classic'){
    cube(0,2.894+rise,.045,L,.427,.079,modern?'#e4e6e8':'#d6bb94');
    cube(0,2.708+rise,.102,L,.019,.08,'#ffe9ce','lit');
   }else{
   cube(0,2.174,.042,L,.065,.18,OAK);
   cube(0,2.218,.098,L,.027,.06,'#ffe8b3','lit');
   if(!low){
   cube(0,2.62,.04,L+.005,.785,.058,modern?'#edecea':e===hero?TEAL:'#ddb889');
   if(modern){
    const signs=Math.floor(L/2.4);
    for(let j=0;j<signs;j++){
     const pos=(j+.5)*L/signs-L/2;
     const at=plus(e.c,mul(e.U,pos));
     const k=model.units.filter(r=>r.edge===i).sort((a,b)=>dist(a.c,at)-dist(b.c,at))[0]?.cat;
     if(k!=null)placard(k,pos,2.617,.087,Math.min(2.86,L/signs-.075),.606,accents[k],'header');
    }
    cube(0,3.034,.148,L,.09,.12,'#36383c');
    cube(0,2.225,.094,L,.031,.13,'#e1e1df');
   }else if(e!==hero){
    const div=Math.min(90,Math.floor(L/.22));
    for(let j=0;j<div;j++)cube((j+.5)*L/div-L/2,2.65,.082,.024,.8,.028,'#caa379');
    if(L>2.7){
     const cat=model.units.find(r=>r.edge===i)?.cat??0;
     const width=Math.min(L*.75,2.24);
     round(0,2.626,.128,width+.125,.47,.059,WHITE);
     placard(CATS[cat].name,0,2.626,.16,width,.45,WHITE,'light');
    }
   }else{
    const width=Math.min(3.22,L*.82);
    placard('MARKET',0,2.62,.076,width,.68,TEAL,'brand');
    for(const s of [-1,1])if(L>width+.75){
     const W=(L-width)*.5-.36;
     cube(s*(width*.5+.18+W*.5),2.6,.085,W,.023,.02,'#ffdc99','lit');
     for(let j=0;j<3;j++)cube(s*(L/2-.07-j*.085),2.615,.082,.04,.74,.023,BRASS);
    }
   }
   }
   }
   cube(0,3.10+rise,-.01,L+.13,.105,.26,INK);
   cube(0,3.035+rise,.15,L+.025,.067,.095,LIGHT);
   cube(0,3.009+rise,.196,L,.029,.021,'#ffeed2','lit');
   for(let j=.55;j<L;j+=1.8){
    cube(j-L/2,2.98+rise,.29,.035,.045,.34,INK);
    tube(j-L/2,2.926+rise,.438,.117,.168,.115,INK);
    tube(j-L/2,2.838+rise,.438,.10,.012,.10,'#fff7c5','lit');
   }
  }
  for(const [j,w] of glass.entries()){
   groupId='Window-'+i+'-'+j;
   const sill=Math.min(wallHeight-.34,Math.max(.14,w.sill??.85)),top=Math.min(wallHeight-.06,Math.max(2.70,sill+.28)),h=top-sill;
   if(w.width<.06)continue;
   cube(w.x,sill/2,-.046,w.width,sill,.116,WHITE);
   cube(w.x,(top+wallHeight)/2,-.046,w.width,wallHeight-top,.116,WHITE);
   cube(w.x,sill+h/2,-.052,w.width,h,.023,modern?'#b5dbed':'#cadee4','lit');
   for(const y of [sill,top])cube(w.x,y,-.008,w.width+.02,.043,.10,TEAL);
   const panes=Math.max(1,Math.ceil(w.width/1.45));
   for(let n=0;n<=panes;n++)cube(w.x+w.width*(n/panes-.5),sill+h/2,-.006,.041,h,.09,TEAL);
  }
 }
 groupId='Entrance';
 origin([0,0]);
 const entranceW=Math.min(model.door.width,1.96);
 cube(0,.014,-.39,entranceW,.02,.7,INK);
 for(let i=0;i<9;i++)cube(0,.025,-.39+(i-4)*.071,entranceW-.09,.003,.019,'#396b62');
 for(const x of [-.145,.145])part('box',x,.029,-.396,.36,.009,.055,'#fff4de','lit',0,x<0?.55:-.55);
 // 收银区的木格栅、台面、收银机、陈列花盆。
 function plant(x,y,z,s=1){
  part('bowl',x,y+.095*s,z,.245*s,.19*s,.245*s,LIGHT);
  tube(x,y+.19*s,z,.205*s,.017*s,.205*s,'#47332c');
  for(let i=0;i<10;i++){
   const a=i*2.398,b=.12*s;
   part('leaf',x+Math.sin(a)*b,y+(.28+i%3*.035)*s,z+Math.cos(a)*b,.12*s,.29*s,.115*s,i%2?'#43896a':'#20684e','matte',.7*Math.cos(a),a*.4,-.8*Math.sin(a));
  }
 }
 for(const r of model.blocks){
  groupId=(r.type==='zone'?'Zone-':'Column-')+model.blocks.indexOf(r);
  origin(r.c,r.U);
  if(r.type==='column'||r.type==='partition'){
   cube(0,(3.08+rise)/2,0,r.w,3.08+rise,r.d,modern?'#f6f5f2':'#f6e4cc');
   cube(0,modern?.059:.336,0,r.w+.022,modern?.118:.67,r.d+.022,modern?'#303136':TEAL);
   if(!modern)cube(0,.685,0,r.w+.028,.038,r.d+.028,BRASS);
   if(!modern)cube(0,2.74+rise,0,r.w+.015,.068,r.d+.015,LIGHT);
   cube(0,3+rise,0,r.w+.026,modern?.29:.06,r.d+.026,INK);
  }else{
   cube(0,.07,0,r.w,.14,r.d,'#c3cece');
   const n=Math.min(64,Math.ceil(r.w/.22));
   for(let i=0;i<n;i++)cube(-r.w*.5+(i+.5)*r.w/n,.143,0,r.w/n*.28,.009,r.d,'#e7ecea');
  }
  ao(0,0,r.w+.86,r.d+.86);
 }
 function till(w,d){
  ao(0,0,w+.8,d+.85);
  cube(0,.074,0,w-.09,.148,d-.09,INK);
  round(0,.49,0,w,.75,d,modern?'#996344':TEAL);
  for(let x=-w/2+.04;x<w/2;x+=.076)cube(x,.505,.5*d+.002,.042,.70,.018,modern?'#ae7b59':'#117469');
  cube(0,.88,0,w+.05,.06,d+.055,OAK);
  round(0,.923,0,w+.084,.058,d+.076,modern?'#32333b':'#f9e3c1');
  placard(uiText.checkout,0,.55,d*.5+.022,Math.min(.92,w*.8),.20,TEAL,'caption');
  const x=-.1;
  cube(x,.967,-.03,.34,.04,.23,INK);tube(x,1.052,-.03,.052,.15,.052,INK);
  round(x,1.194,0,.39,.26,.06,'#223934','matte',-.24);
  cube(x,1.193,.032,.35,.214,.007,'#84b6b2','matte',-.24);
  round(x+.11,.975,.2,.38,.038,.11,INK);
  plant(w*.34,.95,-.07,.8);
  if(w>1.4){
   for(let i=0;i<4;i++)cube(-w/2+.173,.986+i*.059,-.015,.20,.054,.29,['#f5c99a',WHITE,'#dc8c78','#fff3d9'][i]);
   cube(-w*.43,1.07,-.22,.023,.266,.17,TEAL);
  }
 }


 const imported={...displays,...realMeshes,...(model.config.assets||{})};
 let externalFaces=0;
 function external(id,x,y,z,w,h,d,angle=0){
  const raw=imported[id];
  const item=!archive&&!solo&&(dense||compact||n>98)&&raw.small?raw.small:raw;
  externalFaces+=item.triangles;
  item.parts.forEach(({geometry,material},i)=>{
   const key='local-'+id+'-'+i;
   if(!geo[key]){
    geo[key]=geometry.clone();mats[key]=material.clone();
    if(material.map)mats[key].map=material.map.clone();
   }
   piece='Blender-'+id+'-'+(i+1);
   // 挂钩柜远景只替换 48 根细钩所在的网格，靠近时还原同一柜体的原件。
   if(level&&id==='real_hook'&&item===raw.small&&raw.parts[i].geometry!==geometry){
    proxy={parts:[raw.parts[i]],triangles:raw.parts[i].geometry.attributes.position.count/3};
   }
   part(key,x,y+h/2,z,w,h,d,'#ffffff',key,0,angle);
   proxy=null;
  });
  piece='';
 }

 const rowStock=model.inventory?.rows||new Map();
 function actual(r,index){
  const key=r.fixture,k=r.cat;
  if(!solo)ao(0,0,r.w+.49,r.d+.47);
  external(key,0,0,0,r.w,r.size,r.d);
  if(bare||solo&&!solo.stocked)return;
  if(r.type==='wall'){
   placard(k,0,2.36,.181,.957,.576,accents[k],'header');
  }
  phase=2;
  const id=key+'-'+k+'-'+assortment(r);
  if(!rowStock.has(id))rowStock.set(id,positions(key,k,library,2,assortment(r)));
  const slots=rowStock.get(id);
  misses+=slots.misses;
  for(const [j,pos] of slots.output.entries()){
   const {item:p,x,y,z,az,level}=pos;
    if(omit(p,pos.rear,j))continue;
   const cols=COLORS[k],tone=(Math.floor(j/presentation[k].run)+index+level)%cols.length;
   const fixed=model.config.custom?.[p.id]||['bear','duck'].includes(p.id);
   product(p,x,y,z,az,fixed?p.color:cols[tone],fixed?p.accent:cols[(tone+3)%cols.length]);
  }
  if(showsHanging(r,model.config))hangingItems(k);
  phase=1;
 }
 function hangingItems(k,mount){
   // 原装实物用原来的 48 个挂点。图纸柜与新建挂杆共用同一套挂点。
   const columns=mount?.columns??hooksPerRow;
   for(let row=0;row<(mount?.rows??hookRows);row++)for(let j=0;j<columns;j++){
    const x=mount?(j-(columns-1)/2)*.11:-.41188+.11*j;
    const y=(mount?.first??.68114)+(mount?.hookStep??.22)*row,z=mount?mount.back+mount.reach-.04:.112;
    const tint=COLORS[k][(Math.floor(j/2)+row)%COLORS[k].length];
    if(level){cube(x,y-.089,z,.087,.153,.023,tint);continue}
    if(archive)productId='hanging-'+(++itemNo);
    piece='Hanging accessory';
    part('handle',x,y,z,.041,.041,.03,'#c4b9a2','ceramic');
    // 每个钩位宽 110 mm、高 220 mm：不同品类使用各自的轮廓，背面留出挂杆。
    const variant=(row+Math.floor(j/2))%2;
    const trim=COLORS[k][(j+row+3)%COLORS[k].length];
    cube(x,y-.029,z,.084,.028,.014,tint);
    if(k===0){
     for(const side of [-1,1]){
      round(x+side*.02,y-.084,z,.012,.09,.01,'#bdc6c7');
      round(x+side*.02,y-.134,z,.036,.047,.014,side<0?tint:trim);
     }
    }else if(k===1){
     for(let n=0;n<3;n++)round(x,y-.063-n*.036,z,.091,.035,.037,n%2?tint:trim);
     cube(x,y-.095,z+.021,.019,.112,.006,'#fff5e1');
    }else if(k===2){
     round(x,y-.097,z,.084,.116,.029,trim);
     cube(x,y-.079,z+.016,.085,.023,.004,tint);
     if(detail)round(x,y-.12,z+.018,.055,.032,.01,'#fffdf5');
    }else if(k===3){
     cube(x,y-.094,z,.088,.112,.012,'#fff7ed');
     for(const side of [-1,1]){
      round(x+side*.022,y-.108,z+.014,.022,.066,.016,tint);
      round(x+side*.022,y-.072,z+.014,.022,.039,.018,trim);
     }
    }else if(k===4){
     cube(x,y-.096,z,.085,.123,.018,tint);
     if(detail)for(let n=-2;n<=2;n++)cube(x+n*.014,y-.093,z+.011,.009,.081,.005,COLORS[k][n+2]);
    }else{
     round(x,y-.074,z,.076,.063,.04,variant?tint:trim);
     round(x,y-.123,z,.057,.045,.034,variant?trim:tint);
     for(const side of [-1,1]){
      if(detail)cube(x+side*.014,y-.071,z+.021,.009,.01,.004,INK);
      round(x+side*.018,y-.149,z,.022,.019,.031,tint);
     }
    }
    productId='';piece='';
   }
 }
 function mixedHardware(r){
  const {mount:m}=r,stocked=!bare&&(!solo||solo.stocked)&&showsHanging(r,model.config);
  for(let side=0;side<m.faces;side++){
   pivot=side?pivotMatrix.makeRotationY(Math.PI):null;
   for(let row=0;row<m.rows;row++){
    const y=m.first+m.hookStep*row;
    piece='Hook-rail';cube(0,y,m.back+.006,r.w-.082,.025,.012,'#8d9a9d');
    for(let i=0;i<m.columns;i++){
     const x=(i-(m.columns-1)/2)*.11;
     piece='Peg';cube(x,y,m.back+m.reach/2,.007,.007,m.reach,'#657579');
     if(detail){piece='Peg-end';cube(x,y+.009,m.back+m.reach-.003,.008,.023,.007,'#91a1a5')}
    }
   }
   piece='';
   if(stocked){phase=2;hangingItems(r.cat,m);phase=1}
   pivot=null;
  }
 }
 const library=shelfCatalog(model.config);
 const pivotMatrix=new T.Matrix4();
 // 明细来自完整排布，显示档位只决定绘制哪些物件。导出整店保留全部商品。
 const counts=new Map(),emptyLevels=new Map();
 let sampled=0;
 function omit(p,rear,index){
  if(archive||solo||detail===2||!rear&&(detail===1||index%3!==1))return false;
  counts.set(p.id,(counts.get(p.id)||0)+1);sampled++;return true;
 }
 let itemNo=0;
 function product(p,x,y,z,angle,c,accent,depth=detail,packet){
  const w=p.w/1000,h=p.h/1000,d=p.d/1000;
  if(archive)productId=p.id+'-'+(++itemNo);
  counts.set(p.id,(counts.get(p.id)||0)+1);
  if(packet){
   // 挂孔与挂杆共轴，包装背卡位于产品后侧；双面架的背面连同挂孔绕 Y 轴旋转。
   const hole=packet.hole/1000,W=packet.w/1000,H=packet.h/1000,D=packet.d/1000;
   pivot=pivotMatrix.makeRotationY(angle).setPosition(x,y+H-hole,z);
   piece='Hang-card';
   const back=-D/2+.001;
   cube(0,-(H-hole+.006)/2,back,W,H-hole-.006,.002,accent);
   cube(0,(hole+.006)/2,back,W,hole-.006,.002,c);
   for(const s of [-1,1])cube(s*(W+.014)/4,0,back,(W-.014)/2,.012,.002,c);
   piece='';pivot=null;
  }
  if(level&&imported[p.id]?.small){
   proxy=imported[p.id];
   part(/^(mug|bowl|flask|cream|jar|wash|pump)$/.test(p.id)?'tube':'box',x,y+h/2,z,w,h,d,c,'matte',0,angle);
   proxy=null;return;
  }
  if(imported[p.id]&&!((software||minimal)&&imported[p.id].small)){
   external(p.id,x,y,z,w,h,d,angle);productId='';return;
  }
  pivot=pivotMatrix.makeRotationY(angle).setPosition(x,y,z);
  shapeItem((name,geom,dx,dy,dz,a,b,e,col,mat,rx,ry,rz)=>{
   const isLabel=mat==='label';
   piece=name;
   part(geom,dx*w,dy*h,dz*d,a*w,b*h,isLabel?1:e*d,isLabel?'#ffffff':col,isLabel?pack(p,c):mat,rx,ry,rz);
  },p,c,accent,software||minimal?0:depth);
  pivot=null;piece='';productId='';
 }
 function stockClassic(r,idx){
  if(bare||solo&&!solo.stocked)return;
  const slots=rowStock.get(r.id)||classicSlots(model,r,library);
  misses+=slots.misses;
  if(slots.misses)emptyLevels.set(r.id,new Set(slots.empty));
  phase=2;
  for(const {item:p,x,y,z,az,level,j,qty,rear} of slots.output){
   if(omit(p,rear,j))continue;
   const cols=COLORS[r.cat],step=(Math.floor(j/presentation[r.cat].run)+level*2+idx+1)%cols.length;
   const standard=model.config.custom?.[p.id]||['bear','duck'].includes(p.id)||solo&&!solo.closeup;
   product(p,x,y,z,az,standard?p.color:cols[step],standard?p.accent:cols[(step+3)%cols.length],rear?0:detail);
  }
  phase=1;
 }
 const adjacent=(r,s)=>nextBay(model,r,s);
 function endcap(s,k,w,d,h,idx,cap,def,r){
  const l=w*.5,tint=accents[k],eps=l-cap;
  piece='End-panel';
  cube(s*eps,h*.5,0,.027,h-.128,d-.04,def.color);
  for(const sign of [-1,1])cube(s*(eps+.008),h*.5,sign*(d/2-.034),.035,h-.062,.027,def.accent);
  for(let t=0;t<def.levels;t++){
   const step=pitchFor(r);
   const y=.168+t*step;
   piece='End-shelf-'+(t+1);
   cube(s*(l-cap*.5-.006),y-.015,0,cap-.012,.031,d-.031,def.color);
   cube(s*(l-.01),y-.018,0,.014,.032,d-.044,def.accent);
   cube(s*(l-.003),y-.015,0,.006,.027,.124,'#fee5b8');
  }
  piece='End-sign';
  cube(s*(l-.012),h-.082,0,.02,.164,d-.055,tint);
  placard(k,s*(l-.0004),h-.078,0,d-.09,.152,tint,'zone',s*Math.PI*.5);
  piece='';
 }
 function pack(k,col){
  const id='pack-'+k.id+col;
  if(!mats[id])mats[id]=new T.MeshLambertMaterial({map:labelTexture(k,col,'pack')});
  return id;
 }

 function displayDecks(r){
  const round=r.drawing==='round',tint=accents[r.cat];
  const slab=round?tube:cube;
  if(!solo)ao(0,0,r.w+.42,r.d+.42);
  piece='Display-base';
  slab(0,.062,0,r.w*.8,.12,round?r.w*.8:r.d*.78,INK);
  for(const {i,y,width,depth,head} of decks(r)){
   piece='Display-deck-'+(i+1);
   slab(0,y-.018,0,width,.035,round?width:depth,WHITE);
   slab(0,y-.028,0,width+.001,.009,(round?width:depth)+.001,tint);
   if(i===r.levels-1)break;
   piece='Display-post';
   if(round)tube(0,y+head/2,0,.09,head+.02,.09,INK);
   else cube(0,y+head/2,0,width*.75,head+.02,.034,WHITE);
  }
  piece='';
 }
 function hangers(r){
  for(const {along,cross,w,d} of r.ends||[]){
   const side=Math.sign(along);
   piece='Hook-end';
   const x=along-side*(d/2-.011);
   cube(x,r.size/2,cross,.021,r.size-.012,w,WHITE);
   cube(along,r.size-.044,cross,d,.087,w,accents[r.cat]);
   cube(along,.068,cross,d,.13,w,INK);
   for(let i=1;i<=4;i++){
    const y=.13+(r.size-.25)*i/5;
    cube(x+side*.015,y,cross,.024,.019,w-.015,INK);
    for(let j=-2;j<=2;j++)cube(along,y+.009,cross+j*w*.17,d*.91,.013,.014,INK);
   }
   piece='';
  }
 }
 function cabinet(r,idx){
  const wall=r.type==='wall',w=r.w,d=r.d,h=r.size,k=r.cat;
  const tint=accents[k],def=stock(model.config.custom,r.type);
  const paint=modern||model.config.custom?.[r.type]?def.color:WHITE;
  const rail=modern||model.config.custom?.[r.type]?def.accent:INK;
  const {endL,endR,hasEnd,cap,offset,len}=model.bay||bay(model,r);
  const sides=wall?[1]:[1,-1];
  if(!solo){ao(0,0,w+.76,d+.8);if(detail!==0)ao(0,0,w+.33,d+.39,.011)}
  piece='Plinth';cube(0,.065,0,w-.018,.13,d-.05,modern?'#66686d':INK);
  piece='Base';cube(0,.135,0,w,.03,d-.024,LIGHT);
  piece='Backing';cube(offset,h*.5,wall?-d/2+.019:0,len-.017,h-.014,.034,modern?paint:'#d4b590');
  for(const s of [-1,1]){
   const end=s===1?endR:endL;
   const x=offset+s*(len/2-.019);
   piece=s===-1?'Left-upright':'Right-upright';
   cube(x,h*.51,wall?-d/2+.027:0,.037,h*.96,.053,rail);
   if(end&&hasEnd){endcap(s,k,w,d,h,idx,cap,def,r);continue}
   if(end){
    piece='Side';
    cube(x,h*.5,0,.034,h-.032,d-.032,modern?paint:'#e5bc8e');
    cube(x,.106,0,.037,.032,d-.003,INK);
    if(!wall){
     const sx=s*(w/2-.011);
     cube(sx,h*.5+.035,0,.02,h-.207,d*.92,tint);
     placard(k,sx+.0107*s,h*.535,0,d*.858,h*.748,tint,'endcap',s*Math.PI/2);
    }
   }
  }
  piece='Crown';
  cube(0,h-.018,0,w,.036,d-.014,modern?paint:OAK);
  const count=r.levels,step=pitchFor(r);
  for(const s of sides){
   piece='Fascia';
   cube(0,h-.06,s*(d/2-.020),w-.002,.113,.032,modern?paint:tint);
   if(modern)cube(0,h-.012,s*(d/2-.004),w-.001,.016,.008,tint);
   placard(k,offset,h-.055,s*(d/2-.0012),Math.min(.505,len-.02),.106,modern?'#52616c':tint,'zone',s<0?Math.PI:0);
   const start=wall?-.007:s*(d*.25-.006);
   for(let t=0;t<count;t++){
    const y=.168+t*step;
    piece=(s<0?'Rear-':'Front-')+'Deck-'+(t+1);
    cube(offset,y-.017,start,len-.024,.033,wall?d-.014:d/2-.012,paint);
    piece='Price-rail-'+(t+1);
    cube(offset,y-.025,s*(d/2-.012),len-.03,.035,.014,modern?rail:'#edd4a7');
    if(modern)cube(offset,y-.044,s*(d/2-.006),len-.022,.012,.009,'#fff7e6','lit');
    if(detail!==0)for(const a of [-.3,.03,.31]) cube(a*len+offset,y-.029,s*(d/2-.003),Math.min(.092,len*.19),.028,.006,t===1?'#f8b945':WHITE);
    piece='';
   }
  }
  piece='';
 }
 groupId='Ceiling';
 const ceiling=new T.Group();root.add(ceiling);
 origin(box.c,[1,0],ceiling);
 const soffit=new T.Mesh(new T.ShapeGeometry(new T.Shape(model.outline.map(([x,z])=>new T.Vector2(x,-z)))),new T.MeshBasicMaterial({color:modern?'#252528':'#e2e1d8',side:T.DoubleSide}));
 soffit.rotation.x=-Math.PI/2;soffit.position.y=ceilingHeight;soffit.name='Ceiling';if(!solo)ceiling.add(soffit);
 resources.add(soffit.geometry);resources.add(soffit.material);
 if(modern&&!solo&&!model.door.landing){
  const front=back[model.door.edge];
  origin(front.c,[-1,0],ceiling);
  mats.outdoor=new T.MeshBasicMaterial({map:daylight()});
  part('panel',0,1.53+rise/2,-.12,front.L,3.09+rise,1,'#fff','outdoor');
  cube(0,.035,-.056,front.L,.07,.05,'#343f42');
  const shift=front.c[0];
  for(const s of [-1,1]){
   const x=shift+s*.105;
   tube(x,1.13,.062,.023,.62,.02,INK);
   cube(x,1.36,.024,.017,.019,.07,INK);
   cube(x,.914,.024,.017,.019,.07,INK);
  }
 }
 origin(box.c,[1,0],ceiling);
 const track=Math.max(1.45,Math.min(2.1,box.w/6));
 for(let x=0;x<box.w*.5+track;x+=track)for(const side of x===0?[1]:[1,-1]){
  for(let z=-box.d*.5+.51;z<box.d*.5;z+=1.07){
   const p=plus(box.c,[x*side,z]);
   if(!inside(model.outline,p))continue;
   cube(x*side,3.009+rise,z,.103,.084,1.07,modern?'#343537':'#70695f');
   tube(x*side,3.092+rise,z,.01,.094,.01,INK);
   cube(x*side,2.964+rise,z,.083,.013,1.033,modern?'#ffffff':'#fff9e3','lit');
   if(Math.abs(z)%2<1){
    tube(x*side+.196,3.094+rise,z,.126,.067,.126,'#655e4e');
    tube(x*side+.196,3.056+rise,z,.106,.012,.106,'#fff0cd','lit');
   }
  }
 }
 for(let i=1;i<box.d;i+=1.55)cube(0,3.11+rise,i-box.d*.5,box.w,.043,.095,modern?'#202025':'#948b7c');
 ceiling.traverse(o=>o.castShadow=false);
 // 通道吊牌在店内显示，全店剖面保留清晰视线。
 if(modern){
  origin([0,0]);
  for(const side of model.door.landing?[]:[-1,1]){
   const x=side*(model.door.width*.5-.055);
   if(!inside(model.outline,[x,-.16]))continue;
   round(x,.493,-.168,.095,.979,.173,'#acb0b0');
   cube(x,.987,-.167,.112,.053,.172,'#282d30');
   cube(x,1.016,-.168,.053,.005,.081,'#35cc9f','lit');
   cube(x,.56,-.408,.03,.77,.48,'#bfc4c3');
  }
  const signSpots=[];
  const sign=(c,k,U)=>{
   if(signSpots.some(p=>dist(p,c)<2.1))return;
   signSpots.push(c);
   origin(c,U,ceiling);
   if(low)return;
   for(const x of [-.45,.45])tube(x,2.891+rise/2,0,.009,.47+rise,.009,'#343337');
   cube(0,2.56,0,1.25,.35,.055,INK);
   for(const s of [1,-1])placard(k,0,2.56,.03*s,1.265,.347,typeof k==='string'?TEAL:'#34435b',typeof k==='string'?'caption':'zone',s===1?0:Math.PI);
  };
  const rows=model.units.filter(r=>r.type==='island').sort((a,b)=>b.c[1]-a.c[1]);
  for(const r of rows)if(!adjacent(r,r.U[1]>.1?1:-1)){
   const c=plus(r.c,mul(r.U,.34));
   if(!model.blocks.some(t=>dist(c,t.c)<1.05))sign(c,r.cat,[1,0]);
  }
  for(const r of model.units)if(r.type==='counter')sign(r.c,uiText.checkout,r.U);
 }
 const pickables=[];
 emitting=true;
 if(solo?.id&&PRODUCTS.some(p=>p.id===solo.id)){
  const p=stock(model.config.custom,solo.id);phase=2;groupId=p.id;
  origin([0,0]);product(p,0,0,0,0,p.color,p.accent);
 }
 model.units.forEach((r,i)=>{
  // 保留完整模型的坐标、邻接关系、原序号和配色，只生成本批柜位的实体。
  if(selected&&!selected.has(r.id))return;
  const wall=r.type==='wall';phase=1;groupId=r.id;
  if(wall&&!solo&&!r.fixture){
   origin(r.c,r.U);
   cube(0,.066,0,r.w-.02,.12,r.d-.01,'#cda67a');
   cube(0,.132,0,r.w-.065,.014,r.d-.05,CATS[r.cat].color);
  }
  const group=wall&&!solo&&r.edge!=null?sides[r.edge]:root;
  origin(r.c,r.U,group);
  if(r.type==='counter'){
   if(r.back){
    const depth=Math.abs(r.back),sign=Math.sign(r.back),tail=r.d-depth;
    // 原图转角柜的前台和回折边共享占地；柜后留给店员，不渲染成实心整块。
    cube(sign*(r.w-depth)/2,.45,-depth/2,depth,.89,tail,modern?'#996344':TEAL);
    cube(sign*(r.w-depth)/2,.92,-depth/2,depth,.06,tail,modern?'#32333b':'#f9e3c1');
    origin(plus(r.c,mul(perpendicular(r.U),tail/2)),r.U,group);
    till(r.w,depth);
   }else till(r.w,r.d);
  }else if(r.fixture)actual(r,solo?.index??i);else{
   if(r.drawing==='table'||r.drawing==='round')displayDecks(r);
   else if(!r.drawing&&(r.exhibit||imported[r.type])){
    if(!solo)ao(0,0,r.w+.68,r.d+.66);
    external(r.exhibit||r.type,0,0,0,r.w,r.size,r.d);
   }else cabinet(r,i);
   if(r.mount)mixedHardware(r);
   if(r.ends)hangers(r);
   stockClassic(r,solo?.index??i);
  }
  const packed=model.inventory?.pegs?.get(r.id)??hangPlan(model.config,r);
  if(packed&&!bare&&(!solo||solo.stocked)){
   phase=2;
   for(const {item:p,pack,x,y,z,az,j} of packed.output){
    if(!omit(p,false,j))product(p,x,y-(pack.h-pack.hole)/1000,z,az,p.color,p.accent,detail,pack);
   }
   phase=1;
  }
  if(archive)return;
  const pick=new T.Mesh(geo.box,mats.matte);
  pick.visible=false;
  pick.position.set(r.c[0],r.size*.5,r.c[1]);
  pick.rotation.y=-r.angle;
  pick.scale.set(r.w,r.size,r.d);pick.userData={row:r,group};
  pick.updateMatrixWorld();pickables.push(pick);
 });
 for(const b of batches.values()){
  const mesh=new T.InstancedMesh(geo[b.g],mats[b.mat],b.colors.length/3);
  mesh.instanceMatrix.array.set(b.transforms);
  mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(b.colors),3);
  mesh.castShadow=b.parent!==ceiling&&b.mat==='matte'&&['box','round','bowl'].includes(b.g)&&detail>0;
  mesh.receiveShadow=b.mat==='matte'||b.mat==='ceramic';
  mesh.userData.step=b.phase;
  b.parent.add(mesh);
  if(b.items)level.register(mesh,b.items);
  b.cell?.meshes.push(mesh);
 }
 batches.clear();
 distant?.finish();
 return {
  root,pickables,counts,sampled,misses,ceiling,externalFaces,
  shortages:model.units.filter(r=>emptyLevels.has(r.id)).map(rack=>({rack,levels:[...emptyLevels.get(rack.id)]})),
  build(t=1){
    buildProgress=t;
    const factors=[Math.min(1,t*3),Math.min(1,Math.max(0,t*3-1)),Math.max(0,t*3-2)];
    root.traverse(o=>{
     if(!o.isInstancedMesh)return;
     const f=factors[o.userData.step];
     o.visible=f>.001;
     o.scale.y=Math.max(.001,f*f*(3-2*f));
    });
  },
  cut(camera,interior,previewWidth){
   ceiling.visible=interior;
   distant?.update(previewWidth&&buildProgress===1?camera:null,previewWidth);
   level?.refresh(camera,interior,buildProgress);
   const aim=new T.Vector3();camera.getWorldDirection(aim);
   for(const {group,V} of walls)group.visible=interior||dot(V,[aim.x,aim.z])<.0002;
  },
  dispose(){
   root.removeFromParent();root.traverse(o=>{if(o.isInstancedMesh)o.dispose()});
   for(const mat of Object.values(mats)){if(mat.map)mat.map.dispose();mat.dispose()}
   for(const geom of Object.values(geo))geom.dispose();
   for(const res of resources)res.dispose();
   root.clear();pickables.length=0;
  }
 };
}
