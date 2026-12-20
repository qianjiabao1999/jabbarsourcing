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
 const shelves=f?.decks||Array.from({length:Math.max(2,rack.levels||3)},(_,i)=>h*(.08+.82*i/(Math.max(2,rack.levels||3)-1)));
 for(const [i,z] of shelves.entries()){
  const shape=f?deckSpec(id,i):{w,d},a=(shape.radius||shape.w/2)*k,b=(shape.radius||shape.d/2)*k;
  g.beginPath();
  if(shape.radius)g.ellipse(0,-z*k,a,b*.27,0,0,Math.PI*2);
  else{
   for(const [x,y] of [[-a,0],[a,0],[a+b*.61,-b*.41],[-a+b*.61,-b*.41]])g.lineTo(x-b*.305,y-z*k);
   g.closePath();
  }
  g.fillStyle='#fff';g.fill();g.stroke();line(-a,-z*k+2,a,-z*k+2);
 }
 if(f?.key==='hook')for(let i=0;i<6;i++)for(let j=0;j<8;j++){
  const x=(j-3.5)*W*.11,y=-H*(.26+i*.082);line(x,y,x-2,y+4);
 }
 g.resetTransform();
}

const cache=new WeakMap();
export function renderBill(root,m,rows,graphics){
 root.replaceChildren();
 const gallery=cache.get(m)||new Map();
 cache.set(m,gallery);
 const tasks=[];
 for(const item of rows){
  const {name,code,qty,dims,id}=item;
  const card=document.createElement('li'),info=document.createElement('div');
  const label=document.createElement('b'),detail=document.createElement('small'),n=document.createElement('bdi');
  label.textContent=name;detail.dir='ltr';detail.textContent=code+' · '+dims.join(' × ')+' mm';
  n.dir='ltr';n.textContent='× '+qty;n.setAttribute('aria-label',name+' × '+qty);
  let picture=gallery.get(id);
  if(!picture){
   picture=document.createElement('canvas');picture.width=picture.height=168;picture.setAttribute('aria-hidden','true');
   schematic(picture,item);
   if(graphics)tasks.push(()=>{
    modelIcon(m,id,picture);gallery.set(id,picture);
   });
  }
  info.append(label,detail);card.append(picture,info,n);root.append(card);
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
