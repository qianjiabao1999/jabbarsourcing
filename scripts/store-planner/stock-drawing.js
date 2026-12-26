import {drawPlan,flatBackground,rounded,text,planProjection} from './draw.js';
import {CATS,clamp} from './plan.js';
import {uiText as t,format} from './uiText.js';

// 优先在柜体中心标号。小屏不让字号随缩放缩小：密集处放大再读；打印版用引线排开碰撞。
export function paintNumbers(g,list,w,h,{zoom=1,pan=[0,0],active,filter,print=false,byProduct=false}={}){
 const model=list.model;
 const map=drawPlan(g,model,w,h,{zoom,pan,selection:active?.rack.id,route:false,compact:!print});
 const dense=print&&list.rows.length>700;
 const size=print?(dense?clamp(map.s*.30,6,18):clamp(map.s*.32,19,36)):clamp(map.s*.42,11,14);
 const labels=[],cells=new Map(),gap=print&&!dense?3:1;
 // 只检查与当前文字框相交的网格，避免数千柜的引线逐个扫描全店。
 function nearby(box,insert=false){
  const dx=box.w/2+gap,dy=box.h/2+gap;
  for(let x=Math.floor((box.x-dx)/48);x<=Math.floor((box.x+dx)/48);x++){
   for(let y=Math.floor((box.y-dy)/48);y<=Math.floor((box.y+dy)/48);y++){
    const key=x*1024+y,cell=cells.get(key);
    if(insert){if(cell)cell.push(box);else cells.set(key,[box])}
    else if(cell?.some(u=>Math.abs(u.x-box.x)*2<box.w+u.w+gap&&Math.abs(u.y-box.y)*2<box.h+u.h+gap))return true;
   }
  }
  return false;
 }
 if(map.entrance)nearby(map.entrance,true);
 const fits=box=>box.x>=box.w/2&&box.y>=box.h/2&&box.x<=w-box.w/2&&box.y<=h-box.h/2&&!nearby(box);
 const entries=list.rows.filter(row=>!filter||filter.has(row.number));
 if(active)entries.sort((a,b)=>Number(b===active)-Number(a===active));
 const pending=[];
 for(const row of entries){
  const [x,y]=map.to(row.rack.c),n=String(row.number);
  if(!print&&(x<0||y<0||x>w||y>h))continue;
  const entry={row,x,y,w:Math.max(1.42,n.length*.65+.32)*size,h:1.42*size};
  if(row===active||fits(entry)){labels.push(entry);nearby(entry,true)}
  else if(print||byProduct&&entries.length<=30)pending.push(entry);
 }
 for(const p of pending){
  let callout;
  // 同款筛选仅在柜体附近补齐少量冲突的编号。密集图仍可用分柜列表完整查询。
  const rings=print?28:2;
  for(let i=1;i<=rings&&!callout;i++){
   const count=8*i;
   for(let k=0;k<count;k++){
    const a=k*2*Math.PI/count;
    const candidate={...p,x:p.x+size*i*1.28*Math.cos(a),y:p.y+size*i*1.28*Math.sin(a)};
    if(fits(candidate)){callout=candidate;break}
   }
  }
  if(!callout){
   if(print)throw Error(t.imageFailed);
   continue;
  }
  nearby(callout,true);labels.push(callout);
  g.beginPath();g.moveTo(p.x,p.y);g.lineTo(callout.x,callout.y);
  g.lineWidth=print?2:1.3;g.strokeStyle='#203d45';g.stroke();
  const dot=print?3:2;
  rounded(g,p.x-dot,p.y-dot,dot*2,dot*2,dot,'#203d45');
 }
 for(const {row,x,y,w:width,h:height} of labels){
  const focused=row===active,r=height*.37,alert=row.warnings.length>0;
  const color=focused?'#082f32':alert?'#923b17':'#173c42';
  g.beginPath();g.roundRect(x-width/2,y-height/2,width,height,r);
  g.fillStyle=focused?color:alert?'#ffead2':'#ffffffed';g.fill();
  g.lineWidth=focused?2.5:print?2:1;g.strokeStyle=focused?'#ffba50':alert?'#bc5c1d':'#2d555888';g.stroke();
  text(g,String(row.number),x,y+.045*size,size,focused?'white':color,'center',800,width-2);
 }
 return {...map,labels};
}

export function numberedCanvas(list){
 const m=list.model,{b}=planProjection(m);
 // 长条形门店裁掉纸张的空白边，始终保持相同的米制横纵比例。
 const landscape=b.w>=b.d,dense=list.rows.length>700;
 const width=dense?Math.round(clamp(265+3400*b.w/b.d,2480,4000)):landscape?3400:2480;
 const height=dense?Math.round(clamp(650+(width-265)*b.d/b.w,1480,4050)):
  landscape?Math.round(clamp(650+(width-265)*b.d/b.w,1480,2830)):3400;
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const g=canvas.getContext('2d'),rtl=document.dir==='rtl',align=rtl?'right':'left';
 const x=rtl?width-74:74,opposite=width-x;
 g.fillStyle='white';g.fillRect(0,0,width,height);
 text(g,t.stockMap,x,72,52,'#103e40',align,800,width*.45);
 text(g,['Jabbar Sourcing',list.edition].join('  /  '),opposite,72,37,'#106a62',rtl?'left':'right',700,width*.5);
 text(g,[m.parts>1&&list.section,'\u2066'+m.area+' m²\u2069',format(t.rackTotal,list.rows.length),m.info.cash&&(m.pendingTill?t.tillFound:t.checkout)+' × '+m.info.cash].filter(Boolean).join('    ·    '),
  x,149,36,'#38555a',align,600,width-145);
 const w=width-112,h=height-492;
 g.save();g.translate(56,202);
 g.beginPath();g.roundRect(0,0,w,h,28);g.clip();
 flatBackground(g,w,h);
 paintNumbers(g,list,w,h,{print:true});
 g.restore();
 const cell=(width-136)/4;
 const entries=CATS.map((c,i)=>({...c,n:list.rows.filter(r=>r.rack.cat===i).length})).filter(c=>c.n);
 entries.forEach(({name,color,n},i)=>{
  const left=68+(i%4)*cell;
  const y=height-220+68*Math.floor(i/4);
  rounded(g,rtl?width-left-36:left,y-18,36,36,9,color);
  text(g,name+' × '+n,rtl?width-left-55:left+55,y,32,'#183638',align,650,cell-74);
 });
 const review=list.rows.filter(r=>r.warnings.length).length;
 text(g,[review&&format(t.conflictCount,review),t.verifySite].filter(Boolean).join('    ·    '),x,height-61,33,
  review?'#8b4318':'#516771',align,500,width-148);
 return canvas;
}
