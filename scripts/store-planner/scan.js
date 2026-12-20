import {dist,edges,norm,perpendicular,plus,mul,minus,mix,signed,validate,defaultDoor,clamp} from './plan.js';
import {contours,obstacles,straighten} from './walls.js';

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
  if(Math.max(width/w,height/h)>.14&&count>=32)box.pixels=stack.slice(0,count);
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
function guessDoor(P,bits,w,h,thickness){
 const preferred=defaultDoor(P),openings=[];
 edges(P).forEach(([a,b],i)=>{
  const l=dist(a,b),v=perpendicular(norm(minus(b,a)));
  if(l<Math.max(w,h)*.16)return;
  let start=-1;
  for(let j=0;j<=l;j++){
   const p=mix(a,b,j/l);
   let hits=0;
   for(let k=-thickness;k<=thickness;k++){
    const [x,z]=plus(p,mul(v,k)).map(Math.round);
    if(bits[z*w+x])hits++;
   }
   if(hits<1){if(start===-1)start=j;continue}
   if(start<0)continue;
   const span=j-start;
   if(start>=.025*l&&j<.975*l&&span>Math.max(6,thickness*1.7)&&span<l*.64){
     openings.push({edge:i,t:(start+j-.5)/2/l,ratio:span/l});
   }
   start=-1;
  }
 });
 // 保留门洞占墙长的比例，填写面积后再按米换算；同宽时优先下侧入口。
 const score=d=>d.ratio*dist(...edges(P)[d.edge])*(d.edge===preferred.edge?1.15:1);
 openings.sort((a,b)=>score(b)-score(a));
 return openings;
}
export function trace(source,correct=true){
 const canvas=document.createElement('canvas');
 const k=Math.min(1,880/Math.max(source.width,source.height));
 const w=canvas.width=Math.max(1,Math.round(source.width*k)),h=canvas.height=Math.max(1,Math.round(source.height*k));
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.drawImage(source,0,0,w,h);
 const px=ctx.getImageData(0,0,w,h).data;
 const scale=[source.width/w,source.height/h],back=p=>p.map((x,i)=>x*scale[i%2]);
 const none=()=>({outline:[],blocks:[],door:null,found:false,confident:false,ambiguous:false,skipped:0,initialBlocks:0});
 if(w<42||h<42)return none();
 const grey=new Uint8Array(w*h);
 let dark=0;
 for(let i=0;i<w*h;i++){
  grey[i]=(px[4*i]+px[4*i+1]*2+px[4*i+2])/4;
  if(grey[i]<100)dark++;
 }
 if(dark>w*h*.6)for(let i=0;i<grey.length;i++)grey[i]=255-grey[i];
 const bits=new Uint8Array(w*h);
 let mask,choice,best=0,all=[];
 for(const threshold of [110,175,219]){
  for(let i=0;i<bits.length;i++)bits[i]=grey[i]<threshold?1:0;
  const components=groups(bits,w,h,9);
  for(const {part,weight} of contours(components,w,h)){
   if(!part.pixels||part.fill>.48||part.width*part.height<w*h*.066)continue;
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
   const fixed=trace(image,false);
   if(fixed.confident)return {...fixed,image,corrected:true};
  }
 }
 const {x0,y0,x1,y1,width:W,height:H,count}=choice;
 const thick=clamp(Math.round(count/(2*(W+H))),1,12);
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
 const fine=P.map((a,i)=>{
  const e=norm(minus(a,P[(i+P.length-1)%P.length])),f=norm(minus(P[(i+1)%P.length],a));
  return plus(a,mul(plus(perpendicular(e),perpendicular(f)),(thick-1)/2));
 });
 if(!validate(fine))P=fine;
 const openings=guessDoor(P,mask,w,h,thick+2);
 const door=openings[0]||defaultDoor(P);
 const outline=P.map(back);
 const candidates=obstacles(P,all,mask,w,h,choice,thick);
 const blocks=candidates.slice(0,256).map(back);
 const skipped=Math.max(0,candidates.length-256)+Math.max(0,openings.length-12);
 return {outline,blocks,door:{edge:door.edge,t:door.t,ratio:door.ratio,extra:openings.slice(1,12)},found:!!openings.length,confident,ambiguous,skipped,initialBlocks:blocks.length};
}
