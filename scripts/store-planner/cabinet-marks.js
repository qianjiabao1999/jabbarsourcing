import {MAX_RACKS} from './limits.js';
// 平面图里的文字一般不在柜体中心。文字仅用于找邻域和规格，位置取相对的两条边。
// 所有容差以米计，与纸张大小、页旋转、显示分辨率无关。
// “挂摆”是同一节里的混合陈列，不是两种柜型二选一。端头挂钩不属于主柜。
function mixedLabel(text){
 const t=text.toLowerCase().replace(/[()（）_-]/g,'');
 if(/^(?:新型|新版|通用)?挂摆(?:通用)?(?:边柜|边架|靠墙柜|墙柜|单面柜|边柜挂钩)$/.test(t))return 'wall';
 if(/^(?:新型|新版|通用)?挂摆(?:通用)?(?:中柜|中岛|中岛柜|双面柜)$/.test(t))return 'island';
 if(/^(?:挂摆|挂摆柜|挂摆货架|挂摆架|挂钩层板|hooksandshelves|hookshelves)$/.test(t))return 'both';
}
function specification(word){
 const t=word.t.toLowerCase();
 if(/^(圆架|roundrack|roundstand)$/.test(t))return {kind:'round',w:1.2,d:1.2};
 if(/^(端头挂钩|挂钩端头|hookend)$/.test(t))return {kind:'end',w:.66,d:.16,nominal:true};
 const m=t.replace(/,/g,'.').match(/^([\p{L}()_-]{0,24})(\d{1,4}(?:\.\d{1,4})?)(mm|cm|m)?[*x](\d{1,4}(?:\.\d{1,4})?)(mm|cm|m)?(?:[*xHh](\d{1,4}(?:\.\d{1,4})?)(mm|cm|m)?)?$/u);
 if(!m)return;
 const system=m[7]||m[5]||m[3]||(+m[2]<5&&+m[4]<2&&m[2].includes('.')?'m':'mm');
 const length=(v,u=system)=>+v/(u==='m'?1:u==='cm'?100:1000);
 let w=length(m[2],m[3]),d=length(m[4],m[5]),h=m[6]?length(m[6],m[7]):0;
 if(w<d)[w,d]=[d,w];
 if(w>4.8||w<.4||d<.11||d>1.8||h>3.4||h&&h<.5)return;
 const hint=({hook:'hook',挂摆边柜挂钩:'hook',挂钩边柜:'hook',display:'display',层板边柜:'display',
  center:'center',中柜:'center',round:'round',圆架:'round',end:'end',封边架:'end',
  table:'table',四层流水台:'table',四层流水台装配体:'table',steps:'steps',梯台架:'steps'})[m[1]];
 const square=/^(square|squaretable|方架|方形|方台|方柜|方形柜)$/.test(m[1]);
 const kind=d<.25?'end':!square&&Math.abs(d-w)<.025&&d>=.8?'round':
  d<=.46?'wall':square||d>=.91||w>=1.85?'table':'island';
 const label=mixedLabel(m[1]);
 const mixed=label&&(label===kind||label==='both'&&['wall','island'].includes(kind));
 return {kind,w,d,h,...(typeof hint==='string'?{hint}:{}),...(mixed?{mixed:true}:{})};
}
function indexByCell(items,k){
 const grid=new Map(),step=1.6*k;
 for(const o of items){
  const key=Math.floor(o.x/step)+','+Math.floor(o.y/step);
  if(!grid.has(key))grid.set(key,[]);
  grid.get(key).push(o);
 }
 return p=>{
  const x=Math.floor(p.x/step),y=Math.floor(p.y/step),near=[];
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++){
   const cell=grid.get(i+','+j);
   if(cell){if(near.length+cell.length>6400)return [];near.push(...cell)}
  }
  return near;
 };
}

function pair(p,s,near,k,turn){
 const U=turn?[-p.v,p.u]:[p.u,p.v];
 const long=s.kind==='table',end=s.kind==='end';
 const edges=[];
 for(const l of near){
  if(l.solid||Math.abs(l.u*U[1]-l.v*U[0])>.034)continue;
  const dx=(l.x-p.x)/k,dy=(l.y-p.y)/k,a=dx*U[0]+dy*U[1],b=dy*U[0]-dx*U[1],len=l.l/k;
  if(Math.abs(a)>(long?.37:.115)||Math.abs(b)>s.d*.56+(long?.38:.22))continue;
  if(len<s.w-(long?.48:.112)||len>s.w+.045)continue;
  edges.push({a,b,len,l});
 }
 if(edges.length>160)return;
 let choice;
 for(const a of edges)for(const b of edges){
  const depth=b.b-a.b,mid=(a.b+b.b)/2,dx=(a.a+b.a)/2;
  if(a.l.color!==b.l.color||depth<=0||Math.abs(a.a-b.a)>.044||Math.abs(a.len-b.len)>.045)continue;
  if(Math.abs(depth-s.d)>(end?.032:.082)||Math.abs(mid)>s.d*.5+.015)continue;
  const score=Math.abs(s.d-depth)*1.5+Math.abs(s.w-(a.len+b.len)*.5)*.18+Math.abs(mid)*.036+Math.abs(dx)*.12+Math.abs(a.a-b.a)+Math.abs(a.len-b.len)*.3;
  if(!choice||score<choice.score){
   const sign=a.l.u*U[0]+a.l.v*U[1]<0?-1:1;
   choice={score,x:(a.l.x+b.l.x)/2,y:(a.l.y+b.l.y)/2,u:a.l.u*sign,v:a.l.v*sign};
  }
 }
 return choice;
}
// 仅采用同心、两两相对且四条边能组成一圈的线段；圆角留下的缺口应相等。
// 无法可靠配对的内圈不参与估算，以免把标注线、货品或台脚当成新层板。
function tableTiers(e,s,near,k){
 const dirs=[[],[]];
 for(const l of near){
  if(l.solid||l.l<k*.15)continue;
  const x=(l.x-e.x)/k,y=(l.y-e.y)/k,a=x*e.u+y*e.v,b=y*e.u-x*e.v;
  const angle=Math.abs(l.u*e.u+l.v*e.v);
  const across=angle<.012,along=angle>.9999;
  if(!along&&!across||Math.abs(along?a:b)>.012)continue;
  const offset=along?b:a;
  if(Math.abs(offset)>(along?s.d:s.w)*.5+.012||Math.abs(offset)<.12)continue;
  const dir=dirs[along?0:1];
  if(dir.length>64)return;
  dir.push({offset,len:l.l/k,color:l.color});
 }
 const [depths,widths]=dirs.map(edges=>edges.flatMap(a=>{
  if(a.offset<0)return [];
  const b=edges.find(b=>b.color===a.color&&Math.abs(a.offset+b.offset)<.012&&Math.abs(a.len-b.len)<.012);
  return b?[{size:a.offset-b.offset,len:(a.len+b.len)/2,color:a.color}]:[];
 }));
 const rings=[];
 for(const a of widths)for(const b of depths){
  const dx=a.size-b.len,dy=b.size-a.len;
  if(a.color!==b.color||Math.min(dx,dy)<-.012||Math.max(dx,dy)>.45||Math.abs(dx-dy)>.018)continue;
  if(!rings.some(([w,d])=>Math.abs(w-a.size)<.012&&Math.abs(d-b.size)<.012))rings.push([a.size,b.size]);
  if(rings.length>4)return;
 }
 rings.sort((a,b)=>b[0]-a[0]);
 if(rings.length!==4||Math.abs(rings[0][0]-s.w)>.018||Math.abs(rings[0][1]-s.d)>.018||s.h&&s.h<.8)return;
 const tiers=[[s.w,s.d]];
 for(const ring of rings.slice(1)){
  // 矢量线框存在约数毫米的画线误差，量测结果四舍五入至厘米。
  const size=ring.map(n=>Math.round(n*100)/100);
  if(size.some((v,i)=>v>tiers.at(-1)[i]-.04))return;
  tiers.push(size);
 }
 return tiers;
}
function fit(p,s,lines,boxes,k){
 const outline=boxes.find(b=>b.closed&&!b.arc&&b.corners===4&&Math.hypot(b.x-p.x,b.y-p.y)<k*.13&&
  Math.abs(s.w-Math.max(b.w,b.h)/k)<.018&&Math.abs(s.d-Math.min(b.w,b.h)/k)<.018);
 if(outline&&s.kind==='round'&&s.hint!=='round'&&!boxes.some(b=>b.arc&&Math.hypot(b.x-p.x,b.y-p.y)<k*.13)){
  s={...s,kind:'table'};
 }
 if(s.kind==='round'){
  // 同心圆有时由若干段圆弧绘制，中心小圆也可作锚点。
  const arcs=boxes.filter(b=>b.closed&&Math.abs(b.w-b.h)<k*.04&&b.w>.22*k&&b.w<=(s.w+.02)*k&&Math.hypot(b.x-p.x,b.y-p.y)<k*.13);
  const disk=arcs.sort((a,b)=>b.w-a.w)[0];
  if(disk&&(disk.arc||arcs.length>1||Math.abs(s.w-disk.w/k)<.02))return {...s,x:disk.x,y:disk.y,u:1,v:0};
  return;
 }
 let e=pair(p,s,lines,k,false)||pair(p,s,lines,k,true);
 // 填色且描边的柜在 PDF 中也被标为实心。必须同时命中规格、位置和外框，不能把无标注柱子当柜子。
 if(!e&&outline?.outlined){
  const vertical=outline.w<outline.h-.01*k;
  const sign=(vertical?p.v:p.u)<0?-1:1;
  e={x:outline.x,y:outline.y,u:vertical?0:sign,v:vertical?sign:0};
 }
 if(!e&&s.kind==='end'){
  const side=pair(p,{...s,w:s.d,d:s.w},lines,k,true);
  if(side)e={...side,u:side.v,v:-side.u};
 }
 if(!e)return;
 if(s.kind==='wall'&&s.h&&s.d<=.4){
  // 单面深度标注 + 背靠背外框 + 中轴线。只占一个双面节位。
  const twin={...s,kind:'island',d:s.d*2};
  const both=pair(p,twin,lines,k,false);
  if(both&&lines.some(l=>Math.hypot(l.x-both.x,l.y-both.y)<k*.025&&Math.abs(s.w-l.l/k)<.04)){
   s=twin;e=both;
  }
 }
 const {x,y,u,v}=e;
 const tiers=s.kind==='table'&&tableTiers(e,s,lines,k);
 return {...s,x,y,u,v,...(tiers?{tiers}:{})};
}
// 用途只保留受限的类别，不保存图纸中的名称、客户信息或其它任意文字。
// 只合并字高、方向、基线和距离匹配的拆字，不能把相邻柜位的文字串起来。
function displayLabels(words){
 const out=[];
 for(const [i,p] of words.entries()){
  let t=p.t;
  if(/^(?:文|彩|挂|挂摆|新|新型|新版)$/.test(t)){
   for(let j=i+1;j<Math.min(i+9,words.length);j++){
    const a=words[j-1],b=words[j],dx=b.x-a.x,dy=b.y-a.y;
    if(Math.abs(b.h/p.h-1)>.22||Math.abs(b.u-p.u)+Math.abs(b.v-p.v)>.1||
       Math.hypot(dx,dy)>p.h*2.55||Math.min(Math.abs(dx),Math.abs(dy))>p.h*.35)break;
    if(!/^[\p{Script=Han}]+$/u.test(b.t))break;
    t+=b.t;
    if(/^(?:文具|彩水台)$/.test(t)||['wall','island'].includes(mixedLabel(t)))break;
   }
  }
  const use=/^(?:文具(?:台|架|区|柜)?|stationery(?:table|display|stand)?|papelería|papeterie|schreibwaren|канцтовары|قرطاسية|papelaria|cartoleria|kırtasiye)$/iu.test(t)?'stationery':
   /^彩水台$/.test(t)?'color':null;
  const mixed=mixedLabel(t);
  if(use||mixed)out.push({...p,use,mixed});
 }
 return out;
}
export function cabinetMarks({words,lines,boxes},k){
 const src=words.map(p=>[p,specification(p)]).filter(([,s])=>s);
 if(src.length>MAX_RACKS)return;
 const getLines=indexByCell(lines.filter(l=>l.l/k>=.08&&l.l/k<5),k);
 const getBoxes=indexByCell(boxes,k);
 const hits=[],missed=[];
 const acrylic=indexByCell(words.filter(p=>/亚克力|acrylic/i.test(p.t)),k);
 const accepted=new Map();
 const labels=indexByCell(displayLabels(words),k);
 for(const [p,s] of src){
  const r=fit(p,s,getLines(p),getBoxes(p),k);
  if(!r){missed.push(p);continue}
  if(r.kind==='island'&&acrylic(r).some(t=>Math.hypot(t.x-r.x,t.y-r.y)<k*.3))r.kind='acrylic';
  if(r.kind!=='end'){
   const near=labels(r).filter(t=>{
    const x=(t.x-r.x)/k,y=(t.y-r.y)/k;
    return Math.abs(x*r.u+y*r.v)<r.w*.5+.04&&Math.abs(x*r.v-y*r.u)<r.d*.5+.08;
   });
   const usage=near.filter(t=>t.use);
   if(usage.length===1)r.use=usage[0].use;
   if((r.kind==='wall'||r.kind==='island')&&r.hint!=='display'&&
      near.some(t=>t.mixed==='both'||t.mixed===r.kind))r.mixed=true;
  }
  const ix=Math.floor(r.x/(k*.065)),iy=Math.floor(r.y/(k*.065));
  let duplicate=false;
  for(let x=ix-1;x<=ix+1;x++)for(let y=iy-1;y<=iy+1;y++){
   if(accepted.get(x+','+y)?.some(a=>Math.hypot(a.x-r.x,a.y-r.y)<k*.065))duplicate=true;
  }
  if(!duplicate){
   const cell=ix+','+iy;
   if(!accepted.has(cell))accepted.set(cell,[]);
   accepted.get(cell).push(r);hits.push(r);
  }
 }
 return {hits,missed};
}
