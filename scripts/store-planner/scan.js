import {quad,rectOf,dist,edges,norm,perpendicular,plus,mul,minus,mix,signed,validate,defaultDoor,clamp} from './plan.js';
import {contours,obstacles,straighten} from './walls.js';
import {stripAxes,stripArrows,mergeLeaves} from './annotations.js';

// 将简单黑白线稿的主墙体与尺寸标注分开。只给出候选，客户确认后再排架。
function groups(bits,w,h,minN){
 const seen=new Uint8Array(bits.length),stack=new Int32Array(bits.length);
 const parts=[];
 for(let k=0;k<bits.length;k++){
  if(!bits[k]||seen[k])continue;
  let count=0,x0=w,y0=h,x1=0,y1=0;
  stack[count++]=k;seen[k]=1;
  for(let p=0;p<count;p++){
   const t=stack[p],x=t%w,y=(t/w)|0;
   if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
   for(let j=Math.max(0,y-1);j<=Math.min(h-1,y+1);j++){
    for(let i=Math.max(0,x-1);i<=Math.min(w-1,x+1);i++){
     const v=j*w+i;
     if(!seen[v]&&bits[v]){stack[count++]=v;seen[v]=1;}
    }
   }
  }
  if(count<minN)continue;
  const width=x1-x0+1,height=y1-y0+1,fill=count/(width*height);
  const box={x0,y0,x1,y1,width,height,fill,count};
  if(Math.max(width/w,height/h)>.075&&count>=22)box.pixels=stack.slice(0,count);
  parts.push(box);
 }
 return parts;
}
function steady(rows,min){
 // 短于墙厚的局部凸起常为门窗标记、文字或辅助线。
 const clusters=[];
 for(const r of rows){
  const last=clusters.at(-1);
  if(!last||Math.abs(last.x-r.x)>3){
   clusters.push({x:r.x,y:r.y,n:1});
  }else{
   last.x=(last.x*last.n+r.x)/(last.n+1);last.n++;
  }
 }
 return clusters.filter(t=>t.n>=min);
}
function path(c,w,h,swap=false){
 const [x0,x1,y0,y1]=swap?[c.y0,c.y1,c.x0,c.x1]:[c.x0,c.x1,c.y0,c.y1];
 const low=new Int32Array(swap?w:h).fill(x1+2),high=new Int32Array(swap?w:h).fill(-1);
 for(const k of c.pixels){
  let x=k%w,y=Math.floor(k/w);
  if(swap)[x,y]=[y,x];
  low[y]=Math.min(low[y],x);high[y]=Math.max(high[y],x);
 }
 const a=[],b=[];
 for(let y=y0;y<=y1;y++){
  if(high[y]-low[y]<(x1-x0)*.16)continue;
  a.push({x:low[y],y});b.push({x:high[y],y});
 }
 const min=Math.max(5,(y1-y0)*.038);
 const height=y1-y0;
 function outer(vals){
  const seg=steady(vals,min);
  if(seg.reduce((n,r)=>n+r.n,0)<.71*height||seg.length>7)return [];
  const line=[[seg[0].x,y0]];
  for(let i=1;i<seg.length;i++){
   const t=seg[i],prev=seg[i-1];
   if(Math.abs(t.x-prev.x)<(x1-x0)*.033)continue;
   const mid=prev.x<t.x?(prev.y+prev.n):t.y;
   line.push([line.at(-1)[0],mid],[t.x,mid]);
  }
  line.push([line.at(-1)[0],y1]);
  return line;
 }
 const left=outer(a),right=outer(b);
 if(!left.length||!right.length)return [];
 const result=left.concat(right.reverse());
 return swap?result.map(([x,y])=>[y,x]):result;
}
function guessDoor(P,bits,w,h,thickness,grey,review,windows){
 const preferred=defaultDoor(P),openings=[];
 edges(P).forEach(([a,b],i)=>{
  const l=dist(a,b),v=perpendicular(norm(minus(b,a)));
  if(l<Math.max(24,thickness*4))return;
  const axis=norm(minus(b,a)),runs=[];
  const at=(offset,depth)=>{
   const x=Math.round(a[0]+offset*axis[0]+depth*v[0]),y=Math.round(a[1]+offset*axis[1]+depth*v[1]);
   return x>=0&&x<w&&y>=0&&y<h?grey[y*w+x]:255;
  };
  let start=-1,lines=0;
  for(let j=0;j<=l;j++){
   const p=mix(a,b,j/l);
   let hits=0,bands=0,on=false,ink=0;
   for(let k=-thickness;k<=thickness;k++){
    const [x,z]=plus(p,mul(v,k)).map(Math.round);
    if(x>=0&&x<w&&z>=0&&z<h&&bits[z*w+x])hits++;
    if(grey){
     const stroke=at(j,k)<219;
     if(stroke&&!on)bands++;
     if(stroke)ink++;
     on=stroke;
    }
   }
   const parallel=bands===2&&ink<=Math.max(4,thickness*.6);
   if(hits<1||parallel){if(start===-1){start=j;lines=0}if(parallel)lines++;continue}
   if(start<0)continue;
   const span=j-start;
   // 宽店面也有门洞；只有两端均有墙段支撑时才自动量取，不能用整边缺墙猜门。
   if(start>=Math.max(.025*l,thickness)&&j<l-Math.max(.025*l,thickness)&&span>Math.max(6,thickness*1.7)&&span<l*.94){
     runs.push({lo:start,hi:j,window:lines>span*.74});
   }
   start=-1;
  }
  if(grey)mergeLeaves(runs,at,thickness,review);
  for(const {lo,hi,window} of runs){
   const opening={edge:i,t:(lo+hi-.5)/2/l,ratio:(hi-lo)/l};
   if(window)windows.push({...opening,sill:0});else openings.push(opening);
  }
 });
 // 保留门洞占墙长的比例，填写面积后再按米换算；同宽时优先下侧入口。
 const score=d=>d.ratio*dist(...edges(P)[d.edge])*(d.edge===preferred.edge?1.15:1);
 openings.sort((a,b)=>score(b)-score(a));
 return openings;
}
export function trace(source,correct=true,filterAxes=true){
 // 直接读入原像素。大图以确定的分格和覆盖率降采样，避免不同浏览器
 // 的 drawImage 插值把同一条墙变成一行或两行，尤其是紧靠外墙的轮廓。
 const W0=source.width,H0=source.height,k=Math.min(1,1440/Math.max(W0,H0));
 const w=Math.max(1,Math.round(W0*k)),h=Math.max(1,Math.round(H0*k));
 const scale=[W0/w,H0/h],back=p=>p.map((x,i)=>x*scale[i%2]);
 const none=()=>({outline:[],blocks:[],door:null,found:false,confident:false,ambiguous:false,skipped:0,initialBlocks:0,review:{},windows:[]});
 if(w<42||h<42)return none();
 const px=source.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W0,H0).data;
 const grey=new Uint8Array(w*h);
 let dark=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const x0=Math.floor(x*W0/w),x1=Math.floor((x+1)*W0/w);
  const y0=Math.floor(y*H0/h),y1=Math.floor((y+1)*H0/h);
  let total=0,lo=255;
  for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
   const a=(j*W0+i)*4;
   const v=(px[a]+px[a+1]*2+px[a+2])/4;
   total+=v;lo=Math.min(lo,v);
  }
  const value=.65*total/((x1-x0)*(y1-y0))+.35*lo;
  grey[y*w+x]=value;if(value<100)dark++;
 }
 if(dark>w*h*.6)for(let i=0;i<grey.length;i++)grey[i]=255-grey[i];
 const axes=filterAxes&&stripAxes(grey,w,h);
 const review={axes,axisChoice:axes||!filterAxes,keepAxes:!filterAxes};
 const bits=new Uint8Array(w*h);
 let mask,choice,best=0,all=[];
 for(const threshold of [110,175,219]){
  for(let i=0;i<bits.length;i++)bits[i]=grey[i]<threshold?1:0;
  const components=groups(bits,w,h,9);
  for(const {part,weight} of contours(components,w,h)){
   if(!part.pixels||part.fill>.48||part.width*part.height<w*h*.066)continue;
   // 细图签恰好接触墙角时，高阈值会把纸框和店铺并成一块。
   // 仅在较深阈值已有完整内墙、外侧四条纸边都连续时保留内墙，并要求复核。
   if(choice&&part.width>w*.88&&part.height>h*.88&&choice.width>w*.5&&choice.height>h*.5&&
      choice.x0>part.x0+6&&choice.y0>part.y0+6&&choice.x1<part.x1-6&&choice.y1<part.y1-6){
    const continuous=(x,y,step,len)=>{
     let ink=0;
     for(let k=0;k<len;k++)ink+=bits[y*w+x+step*k];
     return ink>len*.96;
    };
    if(continuous(part.x0,part.y0,1,part.width)&&continuous(part.x0,part.y1,1,part.width)&&
       continuous(part.x0,part.y0,w,part.height)&&continuous(part.x1,part.y0,w,part.height)){
     review.axes=true;continue;
    }
   }
   const thickness=part.count/(2*(part.width+part.height));
   const margin=part.width>w*.95&&part.height>h*.91?.44:1;
   const score=weight*part.width*part.height*Math.min(2.4,Math.sqrt(thickness))*margin*(threshold===110?1.09:1);
   if(score>best){
    best=score;mask=bits.slice();choice=part;all=components;
   }
  }
 }
 if(!choice)return none();
 if(correct){
  const image=straighten(source,choice,w,h);
  if(image){
   const fixed=trace(image,false,filterAxes);
   if(fixed.confident)return {...fixed,image,corrected:true,preTilt:source};
  }
 }
 const {x0,y0,x1,y1,width:W,height:H,count}=choice;
 review.arrow=stripArrows(all,mask,grey,w,choice);
 let thick=clamp(Math.round(count/(2*(W+H))),1,12);
 const polys=[path(choice,w,h),path(choice,w,h,true)].filter(P=>!validate(P));
 // 入口会使某些扫描线中断，优先采用被实际墙线支持的转角，避免错把门洞边缘当作折角。
 function score(poly){
  let count=0,weight=0;
  for(const [a,b] of edges(poly)){
   const len=dist(a,b),axis=perpendicular(norm(minus(b,a)));
   let coverage=0;
   for(let t=0;t<=len;t+=2){
    const p=mix(a,b,t/len);
    for(let v=-thick;v<=thick;v++){
     const x=Math.round(p[0]+axis[0]*v),y=Math.round(p[1]+axis[1]*v);
     if(x>=0&&x<w&&y>=0&&y<h&&mask[y*w+x]){coverage++;break;}
    }
   }
   count+=coverage*2;weight+=len;
  }
  return count/weight-.017*Math.abs(signed(poly))/(W*H);
 }
 let P=polys.sort((a,b)=>score(b)-score(a))[0];
 // 标准平面图可能整体旋转；墙段不够清楚时给出可调边框，不宣称识别成功。
 const ambiguous=all.some(p=>p.pixels&&p.fill<.48&&p.width*p.height>W*H*.32&&p.count>count*.33&&
  (p.x0>x1||p.y0>y1||p.x1<x0||p.y1<y0));
 const confident=!ambiguous&&!!P&&score(P)>.74;
 if(!P)P=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]];
 if(signed(P)<0)P.reverse();
 // 宽门洞占去的像素不属于墙。按余下的墙线长度再估一次厚度，避免
 // 外轮廓内缩不足，也避免把门洞两侧的墙脚识别成独立禁放区。
 if(P.length===4){
  const gaps=guessDoor(P,mask,w,h,thick+2);
  if(gaps.some(d=>d.ratio>.60)){
   const sides=edges(P),missing=gaps.reduce((n,d)=>n+d.ratio*dist(...sides[d.edge]),0);
   const solid=2*(W+H)-missing;
   if(solid>W+H)thick=clamp(Math.round(count/solid),thick,12);
  }
 }
 const fine=P.map((a,i)=>{
  const e=norm(minus(a,P[(i+P.length-1)%P.length])),f=norm(minus(P[(i+1)%P.length],a));
  return plus(a,mul(plus(perpendicular(e),perpendicular(f)),(thick-1)/2));
 });
 if(!validate(fine))P=fine;
 const windows=[],openings=guessDoor(P,mask,w,h,thick+2,grey,review,windows);
 review.glass=!!windows.length;
 review.offset=!!choice.offset;
 const door=openings[0]||defaultDoor(P);
 const outline=P.map(back);
 // 墙色不能决定室内障碍的阈值，深色外框内也可能有浅灰色柱和隔墙。
 const counts=new Uint32Array(256);
 for(const value of grey)counts[value]++;
 let paper=255,total=0;
 while(paper>0&&(total+=counts[paper])<grey.length*.15)paper--;
 const limit=clamp(paper-12,219,243);
 const pale=grey.map(v=>v<limit?1:0);
 // 在近白图纸上单独找低对比度柱子。不要放宽整个墙体阈值：
 // 纸张阴影、底纹和长引线会把本来分离的禁放区连起来。
 const faintEnd=paper-6;
 if(faintEnd>=limit&&counts.subarray(limit,faintEnd+1).some(n=>n)){
  const soft=grey.map(v=>v>=limit&&v<=faintEnd?1:0);
  for(const part of groups(soft,w,h,16)){
   const {width,height,fill,x0,x1,y0,y1}=part;
   if(fill<.72||Math.min(width,height)<5||Math.max(width/W,height/H)>.15||
      Math.min(width/height,height/width)<.25)continue;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    const i=y*w+x;
    if(soft[i])pale[i]=1;
   }
  }
 }
 const meta={grey};
 const candidates=obstacles(P,pale,w,h,choice,thick,openings,groups,meta);
 review.columns=!!meta.columns;
 // 贯穿店面的细线也可能是实墙，只供逐条核对。此处不自动清掉它们。
 review.guides=candidates.slice(0,256).filter(b=>b.length===4&&(
   b[2]-b[0]>.80*W&&b[3]-b[1]<=Math.min(3,thick*.38)||
   b[3]-b[1]>.80*H&&b[2]-b[0]<=Math.min(3,thick*.38)
 )).map(back);
 const blocks=candidates.slice(0,256).map(b=>{
  if(b.length===4)return back(b);
  const {c,w:span,d,U}=rectOf(b);
  const delta=[U[0]*scale[0],U[1]*scale[1]],length=Math.hypot(...delta);
  return quad(back(c),norm(delta),span*length,d*scale[0]*scale[1]/length).flat();
 });
 const skipped=Math.max(0,candidates.length-256)+Math.max(0,openings.length-12);
 return {outline,blocks,door:{edge:door.edge,t:door.t,ratio:door.ratio,extra:openings.slice(1,12)},found:!!openings.length,confident,ambiguous,skipped,initialBlocks:blocks.length,review,windows:windows.slice(0,12)};
}
