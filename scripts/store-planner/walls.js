import {rectOf,footprint,inside,nearest} from './plan.js';

// 两道相对的门洞会把外墙分成两个不相连的部分。只合并同高或同宽、两端都对齐的墙段。
export function contours(parts,w,h){
 const major=parts.filter(a=>a.pixels&&a.fill<.5&&a.width*a.height>w*h*.03)
   .sort((a,b)=>b.count-a.count).slice(0,32);
 const pairs=[];
 for(const [i,a] of major.entries())for(const b of major.slice(i+1)){
  const aligned=(x,y,size)=>Math.abs(a[x]-b[x])<size*.02&&Math.abs(a[y]-b[y])<size*.02;
  const gap=(u,v)=>Math.max(a[u]-b[v],b[u]-a[v]);
  if(!(aligned('y0','y1',h)&&gap('x0','x1')>0&&gap('x0','x1')<w*.38||
       aligned('x0','x1',w)&&gap('y0','y1')>0&&gap('y0','y1')<h*.38))continue;
  // 两间并排的店面也可能外边对齐；相向的边已有连续墙体时，不能当成断开的门洞。
  const horizontal=gap('x0','x1')>0;
  const facing=(p,q)=>{
   const edge=horizontal?(p.x0<q.x0?p.x1:p.x0):(p.y0<q.y0?p.y1:p.y0);
   const rows=new Set(),tolerance=Math.max(3,Math.ceil(p.count/(p.width+p.height)));
   for(const i of p.pixels){
    const x=i%w,y=Math.floor(i/w);
    if(Math.abs((horizontal?x:y)-edge)<tolerance)rows.add(horizontal?y:x);
   }
   return rows.size>(horizontal?p.height:p.width)*.55;
  };
  if(facing(a,b)||facing(b,a))continue;
  const x0=Math.min(a.x0,b.x0),x1=Math.max(a.x1,b.x1),y0=Math.min(a.y0,b.y0),y1=Math.max(a.y1,b.y1);
  const pixels=new Int32Array(a.count+b.count);pixels.set(a.pixels);pixels.set(b.pixels,a.count);
  const width=x1-x0+1,height=y1-y0+1;
  pairs.push({x0,x1,y0,y1,width,height,count:pixels.length,fill:pixels.length/(width*height),pixels});
 }
 const all=major.concat(pairs);
 return all.map(a=>{
  const thickness=a.count/(2*(a.width+a.height));
  const nearPage=a.width>w*.83&&a.height>h*.83;
  // 纸框四边连续且比内部墙体更近页边；不因无边距扫描而直接丢弃唯一外框。
  let edgeCount=0;
  if(nearPage)for(const k of a.pixels){
   const x=k%w,y=Math.floor(k/w);
   if(Math.min(x-a.x0,a.x1-x,y-a.y0,a.y1-y)<Math.ceil(thickness+1))edgeCount++;
  }
  const frame=nearPage&&edgeCount>a.count*.96&&all.some(b=>b!==a&&b.width*b.height>a.width*a.height*.25&&b.x0>a.x0+3&&b.y0>a.y0+3&&b.x1<a.x1-3&&b.y1<a.y1-3&&b.count/(2*(b.width+b.height))>thickness*.6);
  return {part:a,weight:frame?.08:1};
 });
}

// 对拍照产生的轻微偏转，以墙线在横、纵投影中的集中程度选角度。证据不足时保持原图。
export function straighten(image,part,w,h){
 const pixels=part.pixels,stride=Math.max(1,Math.ceil(pixels.length/7500));
 function score(deg){
  const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  const x=new Uint16Array((w+h)*2),y=new Uint16Array(x.length);
  let sum=0;
  for(let j=0;j<pixels.length;j+=stride){
   const p=pixels[j],u=p%w,v=Math.floor(p/w);
   sum+=x[Math.round(w+h+u*c+v*s)]++ + y[Math.round(w+h+v*c-u*s)]++;
  }
  return sum;
 }
 const base=score(0);
 let best=base,angle=0;
 for(let i=-60;i<=60;i++){
  const n=score(i/4);if(n>best){best=n;angle=i/4}
 }
 if(Math.abs(angle)<1||best<base*1.26)return null;
 const rad=-angle*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
 const width=image.width*c+image.height*s,height=image.height*c+image.width*s;
 const fit=Math.min(1,3000/Math.max(width,height));
 const result=document.createElement('canvas');result.width=Math.ceil(width*fit);result.height=Math.ceil(height*fit);
 const g=result.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,result.width,result.height);
 g.translate(result.width/2,result.height/2);g.scale(fit,fit);g.rotate(rad);
 g.drawImage(image,-image.width/2,-image.height/2);
 return result;
}

export function obstacles(P,all,mask,w,h,choice,thick){
 const {width:W,height:H}=choice;
 const boxes=[];
 const within=r=>footprint(rectOf(r)).every(p=>inside(P,p)&&nearest(P,p).d>.2);
 const ring=t=>{
  if(t.fill<.15)return false;
  let n=0;
  const pad=Math.max(1,Math.round(Math.min(t.width,t.height)*.24));
  for(let y=t.y0;y<=t.y1;y++)for(let x=t.x0;x<=t.x1;x++){
   if(Math.min(x-t.x0,t.x1-x,y-t.y0,t.y1-y)<pad)n+=mask[y*w+x];
  }
  if(n<t.count*.87)return false;
  for(const transpose of [false,true])for(const end of [false,true]){
   const length=transpose?t.height:t.width;
   let count=0;
   for(let a=0;a<length;a++)for(let b=0;b<pad;b++){
    const x=transpose?(end?t.x1-b:t.x0+b):t.x0+a;
    const y=transpose?t.y0+a:(end?t.y1-b:t.y0+b);
    if(mask[y*w+x]){count++;break}
   }
   if(count<length*.82)return false;
  }
  return true;
 };
 for(const t of all){
  if(t.width<Math.max(5,W*.009)||t.height<Math.max(5,H*.009)||Math.max(t.width/W,t.height/H)>.15||
     Math.min(t.width/t.height,t.height/t.width)<.48||t.fill<.725&&!ring(t))continue;
  const r=[t.x0,t.y0,t.x1+1,t.y1+1];
  if(within(r))boxes.push(r);
 }
 // 从内区像素提取长直墙，连接到外墙的隔断也可识别。正交两方向分别扫描以保留交叉处。
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');ctx.beginPath();P.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();
 ctx.fill();ctx.globalCompositeOperation='destination-out';ctx.lineWidth=thick*2.1+2;ctx.stroke();
 const interior=ctx.getImageData(0,0,w,h).data;
 const walls=[];
 for(const swap of [false,true]){
  const len=swap?h:w,rows=swap?w:h,min=Math.max(26,(swap?H:W)*.085);
  const bands=[];
  for(let j=0;j<rows;j++){
   let start=-1;
   for(let i=0;i<=len;i++){
    const p=swap?i*w+j:j*w+i;
    if(i<len&&mask[p]&&interior[p*4+3]>200){if(start===-1)start=i;continue}
    if(start<0)continue;
    if(i-start>=min){
     const prev=bands.find(b=>b.bottom===j&&Math.min(b.end,i)-Math.max(start,b.start)>Math.min(i-start,b.end-b.start)*.76);
     if(prev){prev.bottom++;prev.start=Math.min(prev.start,start);prev.end=Math.max(prev.end,i)}
     else bands.push({start,end:i,top:j,bottom:j+1});
    }
    start=-1;
   }
  }
  for(const {start,end,top,bottom} of bands){
   if(bottom-top<2||bottom-top>(end-start)*.26)continue;
   const r=swap?[top,start,bottom,end]:[start,top,end,bottom];
   if(within(r))walls.push(r);
  }
 }
 // 先保留内墙，超出可编辑数量时明确告知，不能默默截断。
 return [...walls,...boxes];
}
