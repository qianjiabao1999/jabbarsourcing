import {rectOf,footprint,inside,nearest,edges,perpendicular,dot,norm,mul,plus,minus,mix,dist,quad} from './plan.js';

// 两道相对的门洞会把外墙分成两个不相连的部分。只合并同高或同宽、两端都对齐的墙段。
export function contours(parts,w,h){
 const major=parts.filter(a=>a.pixels&&a.fill<.5&&a.width*a.height>w*h*.03)
   .sort((a,b)=>b.count-a.count).slice(0,32);
 const pairs=[];
 for(const [i,a] of major.entries())for(const b of major.slice(i+1)){
  const aligned=(x,y,size)=>Math.abs(a[x]-b[x])<size*.02&&Math.abs(a[y]-b[y])<size*.02;
  const gap=(u,v)=>Math.max(a[u]-b[v],b[u]-a[v]);
  const alongX=aligned('y0','y1',h)&&gap('x0','x1')<w*.38;
  const alongY=aligned('x0','x1',w)&&gap('y0','y1')<h*.38;
  if(!alongX&&!alongY)continue;
  // 两间并排的店面也可能外边对齐；相向的边已有连续墙体时，不能当成断开的门洞。
  const horizontal=alongX;
  const offset=horizontal?gap('x0','x1')<=0:gap('y0','y1')<=0;
  if(offset){
   // 正门和后门不一定正对。两段外墙投影交错时，上下两条边必须各自有真实缺口。
   const along=horizontal?'x0':'y0',across=horizontal?'y0':'x0';
   const [left,right]=a[along]<b[along]?[a,b]:[b,a];
   if(right[along]-left[along]<Math.min(w,h)*.06)continue;
   const interval=(p,end)=>{
    const limit=end?p[horizontal?'y1':'x1']:p[across];
    let min=Infinity,max=-Infinity;
    for(const k of p.pixels){
     const x=k%w,y=Math.floor(k/w);
     if(Math.abs((horizontal?y:x)-limit)>3)continue;
     const t=horizontal?x:y;
     min=Math.min(min,t);max=Math.max(max,t);
    }
    return [min,max];
   };
   if(![false,true].every(end=>{
    const [l0,l1]=interval(left,end),[r0,r1]=interval(right,end);
    return l1-l0>16&&r1-r0>16&&r0-l1>6&&r0-l1<(r1-l0)*.6;
   }))continue;
  }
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
  pairs.push({x0,x1,y0,y1,width,height,count:pixels.length,fill:pixels.length/(width*height),pixels,offset});
 }
 const all=major.concat(pairs);
 return all.map(a=>{
  const thickness=a.count/(2*(a.width+a.height));
  const nearPage=a.width>w*.83&&a.height>h*.83;
  // 纸框四边连续且比内部墙体更近页边；不因无边距扫描而直接丢弃唯一外框。
  let edgeCount=0,caption=0;
  if(nearPage)for(const k of a.pixels){
   const x=k%w,y=Math.floor(k/w);
   if(Math.min(x-a.x0,a.x1-x,y-a.y0,a.y1-y)<Math.ceil(thickness+1))edgeCount++;
   // 右下角图签常占纸高约 1/8；仍要求四周边框以及独立的内层店铺墙体。
   else if(y>a.y1-a.height*.095||y>a.y1-a.height*.16&&x>a.x0+a.width*.54)caption++;
  }
  // 带标题栏的图框多出底部横线和表格，须同时有独立、足够大的内侧墙体才降权。
  const paper=edgeCount>a.count*.96||edgeCount>a.count*.62&&edgeCount+caption>a.count*.97;
  const frame=nearPage&&paper&&all.some(b=>b!==a&&b.width*b.height>a.width*a.height*.25&&b.x0>a.x0+3&&b.y0>a.y0+3&&b.x1<a.x1-3&&b.y1<a.y1-3&&b.count/(2*(b.width+b.height))>thickness*.6);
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
 for(let i=-90;i<=90;i++){
  const n=score(i/4);if(n>best){best=n;angle=i/4}
 }
 // 小角度照片：长墙偏移两三个像素就会留下假隔墙。只有两轴投影
 // 显著变集中的时候才微调，正放和缺乏方向证据的图不重采样。
 if(Math.abs(angle)<1){
  if(!angle||best<base*1.07)return null;
  const coarse=angle;
  for(let i=-4;i<=4;i++){
   const a=coarse+i*.05,n=score(a);
   if(n>best){best=n;angle=a}
  }
  if(Math.abs(angle)<.18||best<base*1.10)return null;
 }else if(best<base*1.26)return null;
 const rad=-angle*Math.PI/180,c=Math.abs(Math.cos(rad)),s=Math.abs(Math.sin(rad));
 const width=image.width*c+image.height*s,height=image.height*c+image.width*s;
 const fit=Math.min(1,3000/Math.max(width,height));
 const result=document.createElement('canvas');result.width=Math.ceil(width*fit);result.height=Math.ceil(height*fit);
 const g=result.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,result.width,result.height);
 g.translate(result.width/2,result.height/2);g.scale(fit,fit);g.rotate(rad);
 g.drawImage(image,-image.width/2,-image.height/2);
 return result;
}

// 以相同的像素中心和墙线距离裁出内区；不用 Canvas 路径抗锯齿判断墙厚。
function interiorMask(P,mask,w,h,pad){
 const result=new Uint8Array(w*h),segments=edges(P);
 for(let j=0;j<h;j++){
  const y=j+.5,xs=[];
  for(const [[a,b],[c,d]] of segments)if((b>y)!==(d>y))xs.push(a+(y-b)*(c-a)/(d-b));
  xs.sort((a,b)=>a-b);
  for(let n=0;n+1<xs.length;n+=2)for(let i=Math.max(0,Math.ceil(xs[n]));i<Math.min(w,xs[n+1]);i++){
   if(mask[j*w+i])result[j*w+i]=1;
  }
 }
 for(const [[a,b],[c,d]] of segments){
  const dx=c-a,dy=d-b,L=dx*dx+dy*dy||1;
  const x0=Math.max(0,Math.floor(Math.min(a,c)-pad)),x1=Math.min(w,Math.ceil(Math.max(a,c)+pad+1));
  const y0=Math.max(0,Math.floor(Math.min(b,d)-pad)),y1=Math.min(h,Math.ceil(Math.max(b,d)+pad+1));
  for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
   if(!result[j*w+i])continue;
   const t=Math.max(0,Math.min(1,((i-a)*dx+(j-b)*dy)/L));
   if((i-a-t*dx)**2+(j-b-t*dy)**2<=pad*pad)result[j*w+i]=0;
  }
 }
 return result;
}

// 只有细长线两侧出现多处短、成对的刻度才判为尺寸标注；不能把十字隔断当标注。
function hasTicks(read,band){
 const {start,end,top,bottom}=band;
 let ticks=0,prior=-30;
 for(let x=start;x<end;x++){
  let u=1,v=0;
  while(u<=22&&read(x,top-u))u++;
  while(v<=22&&read(x,bottom+v))v++;
  if(u>4&&v>=4&&u<=22&&v<=22&&Math.abs(u-1-v)<=4){
   if(x-prior>8)ticks++;
   prior=x;
  }
 }
 return ticks>=2;
}

// 门洞端点、门扇长度和圆弧三者必须同时吻合；普通门侧柱仍需检测。
function leafAtDoor(r,P,openings,mask,w,h,thick){
 const {c,U,w:a,d:b}=rectOf(r);
 if(Math.min(a,b)>Math.max(6,thick*.82))return false;
 const axis=a>b?U:perpendicular(U),len=Math.max(a,b);
 const ink=([x,y])=>{
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
   const u=Math.round(x+i),v=Math.round(y+j);
   if(u>=0&&u<w&&v>=0&&v<h&&mask[v*w+u])return true;
  }
  return false;
 };
 for(const d of openings){
  const [a,b]=edges(P)[d.edge],L=dist(a,b),gap=L*d.ratio,v=norm(minus(b,a)),normal=perpendicular(v);
  if(Math.abs(dot(axis,normal))<.95)continue;
  for(const side of [-1,1]){
   const hinge=mix(a,b,d.t+side*d.ratio/2);
   if(Math.abs(dot(minus(c,hinge),v))>Math.max(6,thick))continue;
   const radius=dot(minus(c,hinge),normal)+len/2;
   const ratio=radius/gap;
   if(!(ratio>.78&&ratio<1.22||ratio>.39&&ratio<.62)||len<radius*.6)continue;
   let hits=0;
   for(let k=1;k<16;k++){
    const angle=k*Math.PI/32;
    for(const drift of [-3,0,3]){
     const p=plus(hinge,mul(plus(mul(normal,Math.cos(angle)),mul(v,-side*Math.sin(angle))),radius+drift));
     if(ink(p)){hits++;break}
    }
   }
   if(hits>=8)return true;
  }
 }
 return false;
}
// 在内区连通分量上算主方向；仅接受细长且沿主轴连续的实心线段，
// 不用一个巨大的水平外包框吞掉斜墙两侧的可用面积。
function sloped(t,w,minimum){
 if(!t.pixels||t.count<minimum||Math.min(t.width,t.height)<6)return;
 let x=0,y=0;
 for(const k of t.pixels){x+=k%w;y+=Math.floor(k/w)}
 x/=t.count;y/=t.count;
 let xx=0,yy=0,xy=0;
 for(const k of t.pixels){
  const u=k%w-x,v=Math.floor(k/w)-y;
  xx+=u*u;yy+=v*v;xy+=u*v;
 }
 const angle=.5*Math.atan2(2*xy,xx-yy),U=[Math.cos(angle),Math.sin(angle)],V=perpendicular(U);
 if(Math.min(Math.abs(U[0]),Math.abs(U[1]))<.012)return;
 let l=Infinity,r=-Infinity,a=Infinity,b=-Infinity;
 for(const k of t.pixels){
  const d=[k%w-x,Math.floor(k/w)-y],u=dot(d,U),v=dot(d,V);
  l=Math.min(l,u);r=Math.max(r,u);a=Math.min(a,v);b=Math.max(b,v);
 }
 const span=r-l+1,depth=b-a+1;
 if(span<minimum||depth>span*.17||t.count<span*depth*.41)return;
 const c=plus([x+.5,y+.5],plus(mul(U,(r+l)/2),mul(V,(a+b)/2)));
 return quad(c,U,span,Math.max(2,depth)).flat();
}
export function obstacles(P,mask,w,h,choice,thick,openings,groups,review){
 const {width:W,height:H}=choice;
 const walls=[],boxes=[],minimum=Math.max(25,Math.min(W,H)*.08);
 const within=r=>footprint(rectOf(r)).every(p=>inside(P,p)&&nearest(P,p).d>.2);
 const interior=interiorMask(P,mask,w,h,Math.max(2,thick*.83));
 const all=groups(interior,w,h,9);
 const perimeter=r=>{
  const {c,w:a,d:b,U}=rectOf(r),axis=a>b?U:perpendicular(U);
  const margin=Math.max(4,thick*1.6,Math.min(W,H)*.021);
  return edges(P).some(([p,q],i)=>{
   const v=norm(minus(q,p)),delta=minus(c,p),length=dist(p,q),t=dot(delta,v);
   if(Math.abs(dot(v,axis))<.998||t<0||t>length||Math.abs(dot(perpendicular(v),delta))>margin)return false;
   // 微倾斜纠正后，外墙的抗锯齿边可能还会伸入内区一两像素。
   // 只忽略沿整段与墙连续着墨的薄边。哪怕有一条白缝，也保留为独立隔墙。
   if(Math.min(a,b)<=2.01&&Math.abs(dot(perpendicular(v),delta))<=thick*1.32){
    const normal=perpendicular(v),depth=dot(normal,delta);
    let joined=true;
    for(let i=1;i<=11&&joined;i++){
     const base=plus(p,mul(v,t+Math.max(a,b)*(i/12-.5)));
     for(let j=0;j<Math.abs(depth)-1;j++){
      const [x,y]=plus(base,mul(normal,j*Math.sign(depth)));
      if(!mask[Math.floor(y)*w+Math.floor(x)]){joined=false;break}
     }
    }
    if(joined)return true;
   }
   // 内外两笔的墙线平行且长度相当；有门一侧按每一段与门洞的对齐判断。
   return Math.max(a,b)>length*.65||openings.some(d=>d.edge===i&&
    Math.abs(Math.abs(t-d.t*length)-(Math.max(a,b)+d.ratio*length)/2)<margin);
  });
 };
 const ring=t=>{
  if(t.fill<.10)return false;
  let n=0;
  const pad=Math.max(1,Math.round(Math.min(t.width,t.height)*.24));
  for(let y=t.y0;y<=t.y1;y++)for(let x=t.x0;x<=t.x1;x++){
   if(Math.min(x-t.x0,t.x1-x,y-t.y0,t.y1-y)<pad)n+=mask[y*w+x];
  }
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
  if(n>=t.count*.87)return true;
  // 封闭外框内有交叉线或排线时，边框像素占比会降低。不能把文字外接框当柱子。
  if(Math.min(t.width,t.height)<10||Math.max(t.width/t.height,t.height/t.width)>2)return false;
  // 也接受方框内的单条斜线。先验证四边，再沿一个固定方向采样，
  // 允许一像素的缩放误差，但不拼接两条不相干的笔画。
  const along=flip=>{
   let hits=0;
   for(let i=2;i<=10;i++){
    const x=t.x0+Math.round((flip?12-i:i)*(t.width-1)/12);
    const y=t.y0+Math.round(i*(t.height-1)/12),k=y*w+x;
    if(mask[k]||mask[k-1]||mask[k+1]||mask[k-w]||mask[k+w])hits++;
   }
   return hits>=8;
  };
  if(along(false)||along(true))return true;
  if(t.fill<.18)return false;
  const sample=(u,v)=>mask[(t.y0+Math.round(v*(t.height-1)))*w+t.x0+Math.round(u*(t.width-1))];
  let matches=0;
  for(let i=2;i<=8;i++)if(sample(i/10,i/10)&&sample(1-i/10,i/10))matches++;
  return matches>=5||t.fill>.38;
 };
 // 面积单位中的上标通常只有正文的一半高，部分字库会把相邻字母连为一块。
 const superscript=(unit,exp)=>exp.x0>unit.x1&&exp.x0-unit.x1<unit.height*.52&&
  exp.height<unit.height*.95&&exp.height>unit.height*.34&&exp.width<unit.height&&
  exp.y0<unit.y0&&exp.y1>unit.y0&&exp.y1<unit.y1-unit.height*.17;
 const glyph=t=>all.some(u=>{
  if(t===u||u.fill>=.94)return false;
  const h=t.height;
  if(Math.max(t.x0-u.x1,u.x0-t.x1)>h*1.4)return false;
  if(superscript(t,u)||superscript(u,t))return true;
  if(u.height<h*.6||u.height>h*1.68||u.width>u.height*5)return false;
  if(Math.abs(u.y0-t.y0)>h*.27&&Math.abs(u.y1-t.y1)>h*.27)return false;
  // 成对且等尺寸的完整空心框仍然视作柱。
  return !(Math.abs(u.width-t.width)<=1&&Math.abs(u.height-h)<=1&&ring(t)&&ring(u));
 });
 // 短横线和小数点也可能是实心块。只在两侧均有同一行、同字号的
 // 字形时排除，孤立的柱或成对空心柱不因旁边有标注而消失。
 function punctuation(t){
  if(t.height>Math.min(W,H)*.025||t.width>Math.min(W,H)*.055)return false;
  const near=all.filter(u=>u!==t&&u.height>=t.height*1.8&&u.height<=t.height*11&&
    u.width<2*u.height&&u.fill<.9&&Math.max(u.x0-t.x1,t.x0-u.x1)<u.height*.85&&
    t.y0>=u.y0&&t.y1<=u.y1+u.height*.15);
  return near.some(a=>a.x1<t.x0&&near.some(b=>b.x0>t.x1&&Math.abs(a.y1-b.y1)<a.height*.2&&Math.abs(a.height-b.height)<a.height*.25));
 }
 for(const t of all){
  const diagonal=sloped(t,w,minimum);
  if(diagonal&&within(diagonal)&&!perimeter(diagonal)){
   walls.push(diagonal);
   for(const k of t.pixels)interior[k]=0;
   continue;
  }
  if(t.width<Math.max(4,W*.0055)||t.height<Math.max(4,H*.0055)||Math.max(t.width/W,t.height/H)>.15||
     Math.min(t.width/t.height,t.height/t.width)<.17||t.fill<.725&&!ring(t)||t.fill<.94&&glyph(t)||punctuation(t))continue;
  const r=[t.x0,t.y0,t.x1+1,t.y1+1];
  if(within(r)&&!perimeter(r)&&!leafAtDoor(r,P,openings,mask,w,h,thick)){
   if(review){
    let faint=0;
    for(let y=t.y0;y<=t.y1;y++)for(let x=t.x0;x<=t.x1;x++)if(interior[y*w+x]&&review.grey[y*w+x]>=219)faint++;
    if(faint>t.count*.20||t.fill<.725)review.columns=true;
   }
   boxes.push(r);
   for(let j=t.y0;j<=t.y1;j++)interior.fill(0,j*w+t.x0,j*w+t.x1+1);
  }
 }
 // 从内区像素提取长直墙，连接到外墙的隔断也可识别。正交两方向分别扫描以保留交叉处。
 for(const swap of [false,true]){
  const len=swap?h:w,rows=swap?w:h,min=Math.max(26,(swap?H:W)*.085);
  const bands=[];
  const read=(x,y)=>x>=0&&x<len&&y>=0&&y<rows&&interior[swap?x*w+y:y*w+x];
  for(let j=0;j<rows;j++){
   let start=-1;
   for(let i=0;i<=len;i++){
    if(read(i,j)){if(start===-1)start=i;continue}
    if(start<0)continue;
    if(i-start>=min){
     const prev=bands.find(b=>b.bottom===j&&Math.min(b.end,i)-Math.max(start,b.start)>Math.min(i-start,b.end-b.start)*.76);
     if(prev){prev.bottom++;prev.start=Math.min(prev.start,start);prev.end=Math.max(prev.end,i)}
     else bands.push({start,end:i,top:j,bottom:j+1});
    }
    start=-1;
   }
  }
  for(const band of bands){
   const {start,end,top,bottom}=band;
   if(bottom-top>(end-start)*.26||bottom-top<=Math.max(4,thick*.4)&&hasTicks(read,band))continue;
   const pad=Math.max(0,(2-(bottom-top))/2);
   const r=swap?[top-pad,start,bottom+pad,end]:[start,top-pad,end,bottom+pad];
   if(within(r)&&!perimeter(r)&&!leafAtDoor(r,P,openings,mask,w,h,thick))walls.push(r);
  }
 }
 return [...walls,...boxes];
}
