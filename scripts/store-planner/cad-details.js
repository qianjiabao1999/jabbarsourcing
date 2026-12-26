import {dot,minus,mix,mul,plus,perpendicular,norm,inside,dist,overlap,fits,edges,signed} from './plan.js';

const xy=p=>[p.x,p.y];
const long=(p,U)=>Math.abs(p.w*U[0])+Math.abs(p.h*U[1]);
const rounded=n=>Math.round(n*100)/100;
const same=(a,b,epsilon)=>Math.abs(a-b)<=epsilon;

// 文字只定位候选。还需匹配柜台线框、室内占地和空位；不拿图例或单个数字补柜。
export function checkoutMark(page,P,k,racks,blocks){
 const names=page.words.filter(p=>/^(?:收银(?:台|区|柜|处)?|checkout(?:counter|area)?|cashier|caisse|caja|kasse|касса|caixa|kasa|cassa|صندوقالدفع)$/i.test(p.t)&&inside(P,xy(p))).slice(0,8);
 for(const name of names){
  const point=xy(name);
  const fitsZone=r=>fits(P,r,-.018*k)&&![...racks,...blocks].some(q=>overlap(q,r,-.02*k));
  const near=p=>dist(xy(p),point)<3.5*k;
  const lines=page.lines.filter(l=>!l.solid&&near(l)&&l.l>.34*k&&l.l<4*k);
  const dims=page.words.filter(p=>/^[1-3]\d{3}$/.test(p.t)&&near(p)&&dist(point,xy(p))<1.3*k);
  const build=(c,U,w,d,back=0)=>{
   if(!fitsZone({c,U,w:w*k,d:d*k}))return;
   return {x:c[0],y:c[1],u:U[0],v:U[1],w,d,...(back?{back}:{})};
  };
  // L 形收银：两条平行长边、封口边、回折端和尺寸链必须相符。占地含柜后工作区。
  if(lines.length<=500&&dims.length<=16)for(const dim of dims){
   const w=+dim.t/1000;
   for(const a of lines){
    if(a.l<.62*k||a.l>w*k-.31*k||Math.abs(a.u*dim.u+a.v*dim.v)<.999)continue;
    for(const b of lines){
     if(b===a||a.color!==b.color||!same(a.l,b.l,.02*k)||Math.abs(a.u*b.u+a.v*b.v)<.999)continue;
     const V=norm(minus(xy(a),xy(b))),U=[V[1],-V[0]],depth=dist(xy(a),xy(b))/k;
     if(Math.abs(dot(V,[a.u,a.v]))>.015||depth<.4||depth>.9||!same(w,a.l/k+depth,.035))continue;
     const base=mix(xy(a),xy(b),.5),side=Math.sign(dot(minus(xy(dim),base),U));
     if(!side||dot(minus(point,base),V)>0)continue;
     const end=plus(base,mul(U,-a.l*side*.5));
     if(!lines.some(l=>l.color===a.color&&dist(xy(l),end)<.035*k&&same(l.l,depth*k,.025*k)))continue;
     const center=plus(base,mul(U,side*depth*k/2));
     if(Math.abs(dot(minus(xy(dim),center),U))>.12*k||Math.abs(dot(minus(xy(dim),center),V))>.54*depth*k)continue;
     const leg=lines.find(l=>l.color===a.color&&Math.abs(dot([l.u,l.v],V))>.998&&
      Math.abs(dot(minus(xy(l),center),U)-side*(w/2-depth)*k)<.04*k&&
      same(dot(minus(xy(l),center),V)+l.l/2,-depth*k/2,.055*k)&&l.l<k*.95);
     if(!leg)continue;
     const d=rounded(depth+leg.l/k),c=plus(center,mul(V,-leg.l/2));
     if(d>1.8||Math.abs(dot(minus(c,point),V))>d*k*.6)continue;
     const mark=build(c,U,w,d,side*rounded(depth));
     if(mark)return mark;
    }
   }
  }
  for(const b of page.boxes){
   if(!b.closed||b.solid||b.arc||b.corners!==4||!near(b))continue;
   const w=rounded(Math.max(b.w,b.h)/k),d=rounded(Math.min(b.w,b.h)/k);
   if(w<.9||w>4||d<.4||d>1.35||Math.abs(name.x-b.x)>b.w/2||Math.abs(name.y-b.y)>b.h/2)continue;
   const mark=build(xy(b),b.w>=b.h?[1,0]:[0,1],w,d);
   if(mark)return mark;
  }
 }
}

// 双扇门需两条相接的内开弧、左右门扇线及同一条墙线。门洞跨度不是净开宽度。
export function pairedLeaves(page,P,k,door){
 if(door.edge<0)return;
 const [a,b]=edges(P)[door.edge],length=dist(a,b)/k,U=norm(minus(b,a)),V=mul(perpendicular(U),Math.sign(signed(P)));
 const along=p=>dot(minus(xy(p),a),U)/k,inset=p=>dot(minus(xy(p),a),V)/k;
 const leaves=page.boxes.filter(p=>!p.solid&&!p.closed&&(p.arc||p.corners>=5)&&
  long(p,U)/k>.54&&long(p,U)/k<2.15&&same(long(p,V),long(p,U),k*.16)&&
  Math.abs(inset(p)-long(p,V)/k/2)<.045&&Math.abs(along(p)-door.t*length)<2.3);
 if(!leaves.length||leaves.length>40)return;
 const jambs=page.lines.filter(l=>!l.solid&&Math.abs(l.u*U[0]+l.v*U[1])<.02&&l.l>.48*k&&
  Math.abs(along(l)-door.t*length)<3.5&&same(inset(l),l.l/k/2,.035));
 if(jambs.length>300)return;
 for(const l of leaves)for(const r of leaves){
  const gap=along(r)-along(l),depth=long(l,V)/k;
  if(l.color!==r.color||!same(depth,long(r,V)/k,.04)||!same(gap,(long(l,U)+long(r,U))/k/2,.035))continue;
  const edge=(p,s)=>jambs.filter(j=>j.color===p.color&&same(j.l/k,depth,.05)&&
   same(along(j),along(p)+s*long(p,U)/k/2,.08)).sort((a,b)=>s*(along(b)-along(a)))[0];
  const left=edge(l,-1),right=edge(r,1);
  if(!left||!right)continue;
  const lo=along(left),hi=along(right),fixed=rounded(hi-lo);
  if(lo<-.01||hi>length+.01||Math.abs((lo+hi)/2-length*door.t)>.45||fixed>length)continue;
  return {t:(lo+hi)/2/length,fixed,depth:rounded(Math.max(left.l,right.l)/k)};
 }
}

// 只取带店高语义和单位的孤立标注。相邻分区归属不明、多个数值矛盾、柜体高度均不采信。
export function roomLabels(page,parts,k,factor){
 const hits=new Map();
 for(const word of page.words){
  const m=/^(?:室内净高|店铺净高|店高|层高|净高|高|clearheight|ceilingheight|roomheight)[:：=]?(\d{1,4}(?:[.,]\d{1,3})?)(米|m|mm|毫米|cm|厘米)$/i.exec(word.t);
  if(!m)continue;
  const value=rounded(Number(m[1].replace(',','.'))/(/^(mm|毫米)$/i.test(m[2])?1000:/^(cm|厘米)$/i.test(m[2])?100:1));
  if(!(value>=2.6&&value<=8))continue;
  const tx=word.x*factor,ty=word.y*factor;
  const matches=parts.filter(({rect:[x,y,w,h]})=>Math.hypot(Math.max(x-tx,tx-x-w,0),Math.max(y-ty,ty-y-h,0))<=2*k*factor);
  if(matches.length!==1)continue;
  const part=matches[0];
  if(!hits.has(part))hits.set(part,new Set());
  hits.get(part).add(value);
 }
 for(const [part,v] of hits)if(v.size===1)part.height=[...v][0];
}
