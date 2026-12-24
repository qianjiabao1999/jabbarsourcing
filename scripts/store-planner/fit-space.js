import {plus,mul,dist,facingGap,roundGap,checkoutGap,checkoutReserve} from './plan.js';
import {obstruction} from './arrange.js';
// 仅计算与待放货架有关的间距。大店先缩小候选邻域，确认前重新检查完整布局。
export function localGap(m,r,limit=Infinity){
 const units=m.units.filter(u=>u.id!==r.id&&dist(u.c,r.c)<=limit+(u.w+u.d+r.w+r.d)/2);
 units.push(r);
 const face=facingGap(units,m.blocks,m.outline,r),radial=roundGap(units,r);
 const shelving=!face||radial&&radial.d<face.d?radial:face;
 const checkout=checkoutGap(units,r);
 if(checkout&&checkout.d<checkoutReserve-1e-5)return {...checkout,cash:true,shelving};
 return shelving;
}
export function suggest(m,r,origin,reachable,refine=false,strict=false){
 const goal=m.config.spacing,b=m.box,valid=[],seen=new Set();
 let tried=0;
 function probe(p){
  const key=p.map(x=>x.toFixed(3)).join(':');
  if(seen.has(key))return;
  seen.add(key);
  const candidate={...r,c:p};
  if(obstruction(m,candidate)||(checkoutGap(m.units,candidate)?.d??Infinity)<checkoutReserve-1e-5)return;
  const d=localGap(m,candidate,goal+.025)?.d??Infinity;
  valid.push({candidate,d});
  if(d>=goal-1e-5&&tried++<10&&reachable(candidate))return p;
 }
 const pts=[];
 if(origin){
  for(const dir of [1,-1])pts.push(plus(origin.c,mul(origin.U,(r.w+origin.w)*dir/2)));
 }
 const start=refine?r.c:[b.x+b.w*.24,b.z+b.d*.76];
 if(refine)for(const delta of [.05,.1,.25,.5,.75,1,1.5,2]){
  for(const u of [[-1,0],[1,0],[0,1],[0,-1]])pts.push(plus(start,mul(u,delta)));
 }
 for(const t of [.76,.27,.54,.86,.14,.39,.65]){
  for(const f of [.24,.76,.38,.62,.12,.88,.5])pts.push([b.x+b.w*f,b.z+b.d*t]);
 }
 // 按真实占地补取临近墙边的可用空档，尤其是入口两边较浅的区域；
 // 与普通候选一样检查边界、入口避让及所有货架的可达性。
 const [ux,uy]=r.U.map(Math.abs),dx=(ux*r.w+uy*r.d)/2+.08,dy=(uy*r.w+ux*r.d)/2+.08;
 for(const f of [.24,.76,.38,.62,.12,.88,.5]){
  for(const t of [dy,b.d-dy])pts.push([b.x+b.w*f,b.z+t]);
  for(const x of [dx,b.w-dx])pts.push([b.x+x,b.z+b.d*f]);
 }
 // 开放边界、边柜前沿与中间空档均匀取样；保留原朝向，避免以旋转换取“达标”。
 const n=m.units.length>300?14:refine?34:22;
 for(let j=1;j<n;j++)for(let i=1;i<n;i++)pts.push([b.x+i/n*b.w,b.z+j/n*b.d]);
 for(const p of pts){
  const found=probe(p.map(v=>Math.round(v*100)/100));
  if(found)return found;
  if(valid.length>=60)break;
 }
 // 在最宽的几个候选附近细找，避免厘米级的临界空位落在采样格之间。
 const ranked=()=>valid.sort((a,b)=>b.d-a.d||dist(a.candidate.c,start)-dist(b.candidate.c,start));
 if(m.units.length<=300){
  for(const step of [.12,.04,.01]){
   for(const {candidate} of ranked().slice(0,4)){
    for(const u of [[-1,0],[1,0],[0,1],[0,-1]]){
     const found=probe(plus(candidate.c,mul(u,step)).map(v=>Math.round(v*100)/100));
     if(found)return found;
    }
   }
  }
 }
 if(strict)return null;
 for(const {candidate} of ranked().slice(0,10)){
  if(reachable(candidate))return candidate.c;
 }
 return null;
}
