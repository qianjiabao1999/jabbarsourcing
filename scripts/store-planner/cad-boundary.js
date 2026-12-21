// 利用同一比例尺上的柜体外沿、承重墙与尺寸端点重建分区。没有足够依据就交回原描图流程。
const min=Math.min,max=Math.max,abs=Math.abs;
const dLine=(x,a,b)=>max(a-x,x-b,0);
const span=(r,key)=>key==='x'?(abs(r.u)*r.w+abs(r.v)*r.d)/2:(abs(r.v)*r.w+abs(r.u)*r.d)/2;
// 空白分隔带两侧都要有成组的柜位。按原页面坐标从上到下、同列从左到右。
export function separate(hits,k,w,h){
 const output=[];
 function split(list,box,level){
  let gap=3.3*k,best;
  if(level<4)for(const key of ['x','y']){
   const a=list.slice().sort((l,r)=>l[key]-r[key]);
   for(let i=4;i<=a.length-4;i++){
    const delta=a[i][key]-a[i-1][key];
    if(delta>gap){
     const l=a.slice(0,i),r=a.slice(i);
     if(![l,r].every(side=>side.filter(q=>q.kind==='wall').length>=3))continue;
     best={key,l,r,edge:(a[i][key]+a[i-1][key])/2};gap=delta;
    }
   }
  }
  if(!best){output.push({list,box});return}
  const {key,l,r,edge}=best,horizontal=key==='x';
  split(l,{...box,[horizontal?'right':'bottom']:edge},level+1);
  split(r,{...box,[horizontal?'left':'top']:edge},level+1);
 }
 split(hits,{left:0,right:w,top:0,bottom:h},0);
 return output;
}

function strongLines(page,box,k){
 const arr=[];
 for(const l of page.lines){
  if(l.l<1.29*k||l.x<box.left||l.x>box.right||l.y<box.top||l.y>box.bottom)continue;
  const x1=min(l.a[0],l.b[0]),x2=max(l.a[0],l.b[0]),y1=min(l.a[1],l.b[1]),y2=max(l.a[1],l.b[1]);
  if(x1<box.left-k*.05||x2>box.right+k*.05||y1<box.top-k*.05||y2>box.bottom+k*.05)continue;
  arr.push({...l,x1,y1,x2,y2});
 }
 return arr;
}
function snap(lines,axis,n,k,tol=.065){
 const l=lines.filter(line=>abs(line[axis]-n)<k*tol).sort((a,b)=>abs(a[axis]-n)-abs(b[axis]-n)||b.l-a.l)[0];
 return l?.[axis]??n;
}
function profiles(racks,side,extreme,k,horizontal,left,right){
 // 向外找连续贴墙的背边。不同高度的回折只在相邻立柜的边缘切换。
 const groups=[];
 for(const r of racks){
  if(r.kind!=='wall'||abs(r.v)>.014)continue;
  const y=r.y+side*r.d*k/2;
  if((extreme-y)*side>k*3.08)continue;
  const g=groups.find(g=>abs(g.y-y)<.065*k);
  const x1=r.x-r.w*k/2,x2=r.x+r.w*k/2;
  if(g){g.x1=min(g.x1,x1);g.x2=max(g.x2,x2);g.n++;g.y+=(y-g.y)/g.n}
  else groups.push({x1,x2,y,n:1});
 }
 let runs=groups.filter(g=>g.n>=2);
 for(const g of runs){
  const cand=horizontal.filter(l=>abs(l.y-g.y)<.06*k&&l.x2>=g.x1-k*.11&&l.x1<=g.x2+k*.11);
  if(!cand.length)continue;
  g.y=snap(cand,'y',g.y,k);
  for(const l of cand)if(abs(l.y-g.y)<k*.01){g.x1=max(left,min(g.x1,l.x1));g.x2=min(right,max(g.x2,l.x2))}
 }
 // 内隔间也可能有背柜。若被外侧连续墙跨过，就不把它当外墙。
 runs=runs.filter(g=>!runs.some(b=>b!==g&&(b.y-g.y)*side>k*.11&&g.x1>=b.x1-.5*k&&g.x2<=b.x2+.5*k));
 return runs.sort((a,b)=>a.x1-b.x1);
}
function freeEdge(y,side,k,horizontal,left,right,ticks){
 const limits=ticks.filter(q=>abs(q.p.v)>.98&&q.m*k>(right-left)*.18&&dLine(q.p.x,left,right)<k*3.4)
  .map(t=>side<0?min(t.a.y,t.b.y):max(t.a.y,t.b.y))
  .filter(n=>(n-y)*side>0&&(n-y)*side<k*15);
 if(limits.length)y=side<0?min(...limits):max(...limits);
 const supports=horizontal.filter(l=>l.x2>=left&&l.x1<=right&&l.l>k*2&&abs(l.y-y)<k*.36);
 const out=snap(supports,'y',y,k,.36);
 const skew=supports.find(l=>l.x1>left&&l.x2<right&&l.l>(right-left)*.27&&l.y2-l.y1>k*.035&&min(abs(l.y1-out),abs(l.y2-out))<k*.018);
 if(skew){
  const [a,b]=skew.a[0]<skew.b[0]?[skew.a,skew.b]:[skew.b,skew.a];
  if(a[0]>left&&b[0]<right)return [[left,a[1]],a,b,[right,b[1]]];
 }
 return [[left,out],[right,out]];
}
function linkRuns(runs,vertical,slants,k,left,right){
 const path=[[left,runs[0].y]];
 for(let j=1;j<runs.length;j++){
  const a=runs[j-1],b=runs[j],mid=(a.x2+b.x1)/2;
  const diagonal=slants.filter(l=>min(a.y,b.y)-k*.1<=l.y1&&l.y2<=max(a.y,b.y)+.1*k&&abs(l.y1-l.y2)>.55*abs(b.y-a.y)&&
   abs(l.x-mid)<max(k,abs(b.x1-a.x2))&&l.u*l.v*(b.y-a.y)>0)
   .sort((s,t)=>abs(s.y1-min(a.y,b.y))+abs(s.y2-max(a.y,b.y))-abs(t.y1-min(a.y,b.y))-abs(t.y2-max(a.y,b.y)))[0];
  if(diagonal){
   const x=y=>diagonal.x+(y-diagonal.y)*diagonal.u/diagonal.v;
   path.push([x(a.y),a.y],[x(b.y),b.y]);continue;
  }
  const partition=vertical.filter(l=>l.y1<=min(a.y,b.y)+.03*k&&l.y2>=max(a.y,b.y)-.03*k&&abs(l.x-mid)<max(.48*k,abs(b.x1-a.x2)*.7))
   .sort((l,r)=>min(abs(l.x-a.x2),abs(l.x-b.x1))-min(abs(r.x-a.x2),abs(r.x-b.x1)))[0];
  const x=partition?.x??(a.n>=b.n?a.x2:b.x1);
  path.push([x,a.y],[x,b.y]);
 }
 path.push([right,runs.at(-1).y]);return path;
}

function bevel(slants,items,k,low,up,x){
 const edge=items.filter(r=>r.kind==='wall'&&abs(r.v)>.8&&abs(r.u)>.04&&abs(r.x-x)<1.6*k);
 if(edge.length<2)return [];
 const l=slants.filter(l=>abs(l.v)>.8&&l.y1>=up-k*.1&&l.y2<=low+k*.1&&abs(l.x-x)<k*1.6&&abs(l.y1-l.y2)>k*1.7)
  .sort((a,b)=>abs((a.u*a.v>0?a.x1:a.x2)-x)-abs((b.u*b.v>0?b.x1:b.x2)-x))[0];
 if(!l)return [];
 const [a,b]=l.a[1]<l.b[1]?[l.a,l.b]:[l.b,l.a];
 return [a.slice(),b.slice()];
}
export function perimeter(page,section,scale){
 const {k,matched}=scale,{list,box}=section;
 const lines=strongLines(page,box,k),vertical=lines.filter(l=>abs(l.u)<.01),horizontal=lines.filter(l=>abs(l.v)<.01);
 const slants=lines.filter(l=>abs(l.v)>.045&&abs(l.u)>.045);
 const ticks=matched.filter(q=>q.p.x>box.left&&q.p.x<box.right&&q.p.y>box.top&&q.p.y<box.bottom);
 const left=snap(vertical,'x',min(...list.map(q=>q.x-k*span(q,'x'))),k);
 const right=snap(vertical,'x',max(...list.map(q=>q.x+k*span(q,'x'))),k);
 const y1=min(...list.map(q=>q.y-k*span(q,'y'))),y2=max(...list.map(q=>q.y+k*span(q,'y')));
 function path(dir,y){
  const runs=profiles(list,dir,y,k,horizontal,left,right);
  if(!runs.length)return freeEdge(y,dir,k,horizontal,left,right,ticks);
  return linkRuns(runs,vertical,slants,k,left,right);
 }
 const top=path(-1,y1),bottom=path(1,y2);
 const west=bevel(slants,list,k,bottom[0][1],top[0][1],left);
 if(west.length){
  top[0][0]=west[0][0];bottom[0][0]=west[1][0];
 }
 return [...top,...bottom.reverse(),...west.reverse()];
}

// 未画柜位的直角店铺也可以校准。只接纳两条正交总尺寸的刻度都落在
// 同一个闭合矩形边界上的情形。纸边、嵌套房间、单向尺寸不作面积依据。
export function measuredRooms(page,{k,matched,axes}){
 if(!axes)return [];
 const pieces=page.boxes.filter(b=>b.closed&&!b.arc&&!b.solid&&b.w>1.8*k&&b.h>1.8*k);
 const walls=page.lines.filter(l=>l.l>=k*1.79&&!l.solid);
 if(pieces.length>320||walls.length>6400)return [];
 const candidates=[];
 for(const b of pieces){
  const left=b.x-b.w/2,right=b.x+b.w/2,top=b.y-b.h/2,bottom=b.y+b.h/2;
  if(left<0||top<0||right>page.width||bottom>page.height)continue;
  function supported(axis,lo,hi,orthogonal,start,end){
   return matched.some(q=>Math.abs(q.p[axis==='x'?'u':'v'])>.999&&
    abs(min(q.a[axis],q.b[axis])-lo)<k*.046&&abs(max(q.a[axis],q.b[axis])-hi)<k*.046&&
    min(abs(q.p[orthogonal]-start),abs(q.p[orthogonal]-end))<3.6*k);
  }
  if(!supported('x',left,right,'y',top,bottom)||!supported('y',top,bottom,'x',left,right))continue;
  // 曲折线或斜边的包围盒不是营业面积：四边都要有对应的实际墙线。
  const P=[[left,top],[right,top],[right,bottom],[left,bottom]];
  const same=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1])<.018*k;
  if(!P.every((a,i)=>walls.some(l=>{
   const c=P[(i+1)%4];
   return same(a,l.a)&&same(c,l.b)||same(a,l.b)&&same(c,l.a);
  })))continue;
  if(candidates.some(c=>c.P.every((v,i)=>same(v,P[i]))))continue;
  if(candidates.length>=16||candidates.some(c=>left<c.right&&right>c.left&&top<c.bottom&&bottom>c.top))return [];
  const box={left:0,top:0,right:page.width,bottom:page.height};
  candidates.push({list:[],P,box,left,top,right,bottom});
 }
 return candidates.sort((a,b)=>a.top-b.top||a.left-b.left);
}
