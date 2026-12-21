// 仅改变识别蒙版，不改客户底图。穿出两面墙且两端都有外伸的成组细线才算轴线。
export function stripAxes(grey,w,h){
 const bands=[];
 for(const vertical of [false,true]){
  const length=vertical?h:w,rows=vertical?w:h;
  const index=(x,y)=>vertical?x*w+y:y*w+x;
  const ink=(x,y)=>grey[index(x,y)]<219;
  const axis=[];
  for(let y=5;y<rows-5;y++){
   let first=-1;
   for(let x=0;x<=length;x++){
    if(x<length&&ink(x,y)){if(first<0)first=x;continue}
    if(first<0)continue;
    const start=first,end=x;first=-1;
    if(end-start<length*.48)continue;
    const prev=axis.at(-1);
    if(prev&&prev.to===y&&Math.abs(prev.start-start)<4&&Math.abs(prev.end-end)<4)prev.to++;
    else axis.push({start,end,from:y,to:y+1});
   }
  }
  for(const {start,end,from,to} of axis){
   if(to-from>4)continue;
   // 三像素轴线在半像素边界上会栅格化为四行。只放宽外侧两行均较浅的情形。
   const fringe=to-from===4;
   if(fringe){
    let soft=0;
    for(let i=start;i<end;i++)if(grey[index(i,from)]>=160&&grey[index(i,to-1)]>=160)soft++;
    if(soft<(end-start)*.72)continue;
   }
   // 厚横墙在轴线两侧均有贯通墨迹，标注只保留交点处的墙、柱。
   const crosses=x=>ink(x,from-4)&&ink(x,to+3);
   let left=end,right=start,n=0;
   for(let i=start;i<end;i++){
    n=crosses(i)?n+1:0;
    if(n>=(fringe?5:4)){left=Math.min(left,i-n+1);right=i}
   }
   if(right-left<(end-start)*.58||left-start<10||end-right<10)continue;
   bands.push({start,end,from,to,index,crosses,vertical});
  }
 }
 if(!bands.some(b=>b.vertical)||!bands.some(b=>!b.vertical))return false;
 for(const {start,end,from,to,index,crosses} of bands){
  for(let x=start;x<end;x++)if(!crosses(x))for(let y=from;y<to;y++)grey[index(x,y)]=255;
 }
 return true;
}

// 箭头必须有连续的细杆、对称收尖的两翼，且从外部穿过已识别的边界。
// 不按“细长”单一特征删除门边柱、门扇或隔墙。
export function stripArrows(parts,mask,grey,w,wall){
 let marked=false;
 for(const part of parts){
  const {width,height,x0,x1,y0,y1,pixels}=part;
  if(!pixels||part===wall||part.fill>.38)continue;
  const vertical=height>width,len=Math.max(width,height),span=Math.min(width,height);
  if(len<40||len>Math.max(wall.width,wall.height)*.43||span<10||span>len*.55)continue;
  const start=vertical?y0:x0,low=vertical?wall.y0:wall.x0,high=vertical?wall.y1:wall.x1;
  const inside=v=>v>start+len*.2&&v<start+len*.8;
  if(!inside(low)&&!inside(high))continue;
  const a=new Int32Array(len).fill(span),b=new Int32Array(len).fill(-1);
  for(const k of pixels){
   const x=k%w-x0,y=Math.floor(k/w)-y0,i=vertical?y:x,j=vertical?x:y;
   a[i]=Math.min(a[i],j);b[i]=Math.max(b[i],j);
  }
  const widthAt=t=>{const i=Math.round((len-1)*t);return b[i]-a[i]+1};
  const tip=sign=>{
   const v=t=>widthAt(sign?t:1-t);
   const wing=Math.min(.32,span*.42/len);
   return v(0)<.5*span&&v(wing)>.48*span&&v(wing)>.9*v(wing*.55)&&v(.5)<.34*span&&v(.88)<.34*span;
  };
  if(!tip(true)&&!tip(false))continue;
  for(const k of pixels){
   mask[k]=0;grey[k]=255;
   // 清理同一笔画一像素的抗锯齿边，不扩展到相邻实墙。
   for(const p of [k-1,k+1,k-w,k+w])if(grey[p]>95)grey[p]=255;
  }
  marked=true;
 }
 return marked;
}

// 两个相邻缺口只有在宽度接近、中心仅有细笔画且两侧都有开门弧时才合成双扇门。
export function mergeLeaves(runs,at,thickness,review){
 const arc=(hinge,side,radius)=>{
  let hits=0;
  for(let i=1;i<15;i++){
   const a=i*Math.PI/32;
   if([-3,-1,1,3].some(v=>at(hinge+side*(radius+v)*Math.sin(a),(radius+v)*Math.cos(a))<219))hits++;
  }
  return hits>=9;
 };
 for(let i=runs.length-1;i>0;i--){
  const a=runs[i-1],b=runs[i],L=a.hi-a.lo,R=b.hi-b.lo;
  if(a.window||b.window||Math.min(L,R)<16||Math.min(L,R)<.8*Math.max(L,R)||b.lo-a.hi>Math.min(thickness,L*.2))continue;
  const half=(b.hi-a.lo)/2;
  if(!arc(a.lo,1,half)||!arc(b.hi,-1,half))continue;
  // 向外墙侧读两端的墙脚，消除向内开启的门扇线宽。
  const outside=-Math.max(1,Math.round(thickness*.2)),delta=Math.min(4,Math.floor(half*.08));
  for(let j=0;j<delta&&at(a.lo-1,outside)>=219;j++)a.lo--;
  a.hi=b.hi;
  for(let j=0;j<delta&&at(a.hi,outside)>=219;j++)a.hi++;
  runs.splice(i,1);review.leaves=true;
 }
}
