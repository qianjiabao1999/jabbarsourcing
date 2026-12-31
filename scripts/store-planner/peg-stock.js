import {PRODUCTS,stock,UNASSIGNED} from './models.js';
import {uiText,format} from './uiText.js';
import {pegCount,hookRows,hooksPerRow} from './fixture-stock.js';

// 包装使用毫米；孔位为包装顶边到挂孔中心的距离。规则以商品 ID 保存，不使用昵称或柜号。
export function checkedPacking(data){
 if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length>PRODUCTS.length)throw Error(uiText.badPlan);
 const rules={};
 for(const [id,v] of Object.entries(data)){
  if(!PRODUCTS.some(p=>p.id===id)||!v||!['hang','both'].includes(v.mode))throw Error(uiText.badPlan);
  const {mode,w,d,h,hole}=v;
  if(![w,d,h,hole].every(Number.isInteger)||w<20||w>600||d<10||d>500||h<25||h>700||hole<7||hole>45||hole+10>=h)throw Error(uiText.packRange);
  rules[id]={mode,w,d,h,hole};
 }
 return rules;
}
export const packaged=(c,k)=>PRODUCTS.filter(p=>p.cat===k&&c.packing?.[p.id]).map(p=>({item:stock(c.custom,p.id),pack:c.packing[p.id]}));
export function pegFit(r,item,pack){
 const a=r.mount,reach=a?a.reach*1000:240,step=a?a.hookStep*1000:220;
 if(!pegCount(r)||r.cat!==item.cat)return uiText.noMount;
 if(pack.w<item.w||pack.d<item.d+4||pack.h-pack.hole-7<item.h)return uiText.packSmall;
 if(pack.w>202||pack.w>r.w*1000-24)return uiText.packWide;
 if(pack.h+8>step||pack.h-pack.hole>168)return uiText.packTall;
 // 图纸按米算钩长，再换回毫米。181 mm 柜的有效深度会变成 68.99999999999999 mm。
 if(pack.d-(reach-44)>1e-12)return uiText.packDeep;
 return '';
}
// 用最小合规包装单独测试：排除当前包装过大、其他商品占位等可调整因素。
// 仍走实际挂点和柜宽校验；有一柜可用就不限制试挂。
export function shelfOnlyReason(c,racks,id){
 const item=stock(c.custom,id);
 const pack={mode:'both',w:Math.max(20,Math.ceil(item.w)),d:Math.max(10,Math.ceil(item.d+4)),
  h:Math.max(25,Math.ceil(item.h+14)),hole:7};
 const trial={custom:c.custom,packing:{[id]:pack}};
 let why=uiText.noMount;
 for(const r of racks){
  if(r.cat!==item.cat||!pegCount(r))continue;
  why=pegFit(r,item,pack);
  if(why)continue;
  if(hangPlan(trial,r).output.length)return '';
  why=uiText.packWide;
 }
 return why;
}
export function hangPlan(c,r){
 if(!c.packing||!pegCount(r)||r.cat===UNASSIGNED)return;
 const items=packaged(c,r.cat);
 if(!items.length)return;
 const mount=r.mount,columns=mount?.columns??hooksPerRow,rows=mount?.rows??hookRows;
 const faces=mount?.faces??1,output=[],issues=new Map();
 const types=items.filter(({item,pack})=>{
  const why=pegFit(r,item,pack);
  if(why)issues.set(item.id,why);
  return !why;
 });
 // 挂件水平居中于实际钩位。宽包装跨位，保留相邻挂钩和两侧边界的净空，不压缩商品。
 for(let row=0;row<rows&&types.length;row++){
  let right=-r.w*500+12;
  for(let j=0;j<columns;j++){
   const x=mount?(j-(columns-1)/2)*110:-411.88+110*j;
   for(let a=0;a<types.length;a++){
    const {item,pack}=types[(row+j+a)%types.length];
    if(x-pack.w/2<right||x+pack.w/2>r.w*500-12)continue;
    const y=(mount?.first??.68114)+row*(mount?.hookStep??.22);
    const z=(mount?mount.back+mount.reach:.152)-.022-pack.d/2000;
    for(const side of faces===2?[1,-1]:[1])output.push({item,pack,row,j,x:side*x/1000,y,z:side*z,az:side<0?Math.PI:0,level:r.levels+row});
    right=x+pack.w/2+8;break;
   }
  }
 }
 for(const {item} of types)if(!output.some(p=>p.item.id===item.id))issues.set(item.id,uiText.packWide);
 return {output,issues,free:pegCount(r)-output.length};
}
export function countPegs(m){
 const pegs=new Map(),cache=new Map();
 if(m.config.packing)for(const r of m.units){
  if(!pegCount(r))continue;
  const key=[r.fixture,r.cat,r.w,r.d,r.size,r.type].join('/');
  if(!cache.has(key))cache.set(key,hangPlan(m.config,r));
  const selected=cache.get(key);
  if(!selected)continue;
  pegs.set(r.id,selected);
  const counts=m.inventory.counts;
  for(const {item} of selected.output)counts.set(item.id,(counts.get(item.id)||0)+1);
 }
 m.inventory.pegs=pegs;
}
export function pegStatus(cfg,r){
 const pack=hangPlan(cfg,r);
 return pack?[format(uiText.hungCount,pack.output.length,pack.free),...new Set(pack.issues.values())].join(' · '):
  cfg.showPegs===false?uiText.pegsOff:uiText.pegHint;
}
