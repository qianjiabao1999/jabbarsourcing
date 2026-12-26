import {fixtures} from './fixtures.js';
import {deckSpec} from './fixture-stock.js';
import {modelIcon} from './lab.js';

// 无三维设备也有按实际外廓和层板绘制的示意图。图库只留在页面内，不放入询价消息。
function schematic(canvas,{id,dims:[w,d,h],rack}){
 const g=canvas.getContext('2d'),f=fixtures[id],k=canvas.width*.84/Math.max(w+.4*d,h+.25*d);
 const W=w*k,H=h*k;
 g.translate(canvas.width/2,canvas.height/2+H*.5);
 g.fillStyle='#e2efec';g.fillRect(-canvas.width/2,-canvas.height,canvas.width,canvas.height*2);
 g.strokeStyle='#356065';g.lineWidth=2;
 const line=(x,y,a,b)=>{g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke()};
 for(const sign of [-1,1]){
  const x=sign*W*(rack.type==='wall'?.47:.28);
  line(x,0,x,-H);
 }
 const mount=rack.mount;
 const shelves=mount?Array.from({length:rack.levels},(_,i)=>(.168+mount.pitch*i)*1000):f?.decks||Array.from({length:Math.max(2,rack.levels||3)},(_,i)=>h*(.08+.82*i/(Math.max(2,rack.levels||3)-1)));
 for(const [i,z] of shelves.entries()){
  const shape=f?deckSpec(id,i):rack.drawing==='round'?{radius:w/2-i*w*.04}:{w,d},a=(shape.radius||shape.w/2)*k,b=(shape.radius||shape.d/2)*k;
  g.beginPath();
  if(shape.radius)g.ellipse(0,-z*k,a,b*.27,0,0,Math.PI*2);
  else{
   for(const [x,y] of [[-a,0],[a,0],[a+b*.61,-b*.41],[-a+b*.61,-b*.41]])g.lineTo(x-b*.305,y-z*k);
   g.closePath();
  }
  g.fillStyle='#fff';g.fill();g.stroke();line(-a,-z*k+2,a,-z*k+2);
 }
 if(mount)for(let i=0;i<mount.rows;i++)for(let j=0;j<mount.columns;j++){
  const x=(j-(mount.columns-1)/2)*110*k,y=-(mount.first+i*mount.hookStep)*1000*k;
  line(x,y,x-2,y+4);
 }
 if(f?.key==='hook')for(let i=0;i<6;i++)for(let j=0;j<8;j++){
  const x=(j-3.5)*W*.11,y=-H*(.26+i*.082);line(x,y,x-2,y+4);
 }
 g.resetTransform();
}

// 轮廓图不含商品或贴图，每个型号只保留一种尺寸；调整数量和风格无需重画。
const sketches=new Map();
function canvas(){
 const el=document.createElement('canvas');
 el.width=el.height=168;el.setAttribute('aria-hidden','true');
 return el;
}
function outline(item){
 const {id,dims,rack}=item,key=id+'/'+dims.join('/')+'/'+rack.levels+'/'+!!rack.estimated;
 const saved=sketches.get(id);
 if(saved?.key===key)return saved.el;
 const el=canvas();schematic(el,item);
 sketches.set(id,{key,el});
 return el;
}

const cache=new WeakMap();
function pictures(root,{assets,custom,style}){
 const current=cache.get(root);
 if(current&&current.assets===assets&&current.custom===custom&&current.style===style)return current.images;
 const images=new WeakMap();
 cache.set(root,{assets,custom,style,images});
 return images;
}
export function renderBill(root,m,rows,graphics){
 root.replaceChildren();
 const gallery=pictures(root,m.config);
 const tasks=[];
 for(const item of rows){
  const {name,code,qty,dims,id}=item;
  const card=document.createElement('li'),info=document.createElement('div');
  const label=document.createElement('b'),detail=document.createElement('small'),n=document.createElement('bdi');
  label.textContent=name;detail.dir='ltr';detail.textContent=code+' · '+dims.join(' × ')+' mm';
  n.dir='ltr';n.textContent='× '+qty;n.setAttribute('aria-label',name+' × '+qty);
  const sketch=outline(item),ready=graphics&&gallery.get(sketch);
  const picture=ready||sketch;
  if(graphics&&!ready&&!item.rack.drawing)tasks.push(()=>{
   const thumb=canvas();
   if(!modelIcon(m,id,thumb))return;
   gallery.set(sketch,thumb);sketch.replaceWith(thumb);
  });
  info.append(label,detail);
  if(item.spec){
   const spec=document.createElement('small');spec.textContent=item.spec;info.append(spec);
  }
  card.append(picture,info,n);root.append(card);
 }
 // 审阅和复制先可用；按帧渲染，关闭或切换方案会停止旧任务。
 const top=root.firstChild;
 function paint(){
  if(top!==root.firstChild||!root.closest('dialog')?.open||!tasks.length)return;
  try{tasks.shift()()}catch{return}
  if(tasks.length)requestAnimationFrame(paint);
 }
 if(tasks.length)requestAnimationFrame(paint);
}
