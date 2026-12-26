import {MAX_RACKS} from './limits.js';
import {accessories,isRound,paperTolerance} from './drawn-layout.js';
import {uiText} from './uiText.js';
import {fixtures,specFor} from './fixtures.js';
import {rackDef} from './models.js';
import {routeMap} from './route.js';
import {CATS,THEMES,placementOverlap,fits,inside,nearest,summarize,coversWindow,dist} from './plan.js';

const added=/^extra-[1-9]\d{0,3}$/;
const pair=x=>Array.isArray(x)&&x.length===2&&x.every(n=>Number.isFinite(n)&&Math.abs(n)<=250);
const spec=(model,key)=>{
 const real=model.config.series!=='classic';
 if(real&&Object.hasOwn(fixtures,key))return specFor(fixtures[key]);
 if(!real&&['wall','island'].includes(key))return rackDef(model.config.custom,key);
 throw Error(uiText.mismatchModel);
};
export function createRack(m,key,cat){
 const def=spec(m,key);
 const ids=new Set(m.units.map(r=>r.id));
 let n=1;
 while(ids.has('extra-'+n))n++;
 const type=key==='wall'||def.wall?'wall':'island';
 return {id:'extra-'+n,c:[...m.box.c],U:[1,0],w:def.w,d:def.d,size:def.h,levels:def.levels,cat,
  type,fixture:def.fixture?def.id:undefined,angle:0,placed:true,manual:true};
}
// 仅继承原图同一节、同一接缝的误差。移出原位、复制、旋转和新增货架仍需严格校验。
function baseline(m,p){
 const from=m.paperUnits?.get(p.id);
 return from&&p.drawing===from.drawing&&p.w===from.w&&p.d===from.d&&
  dist(p.U,from.U)<1e-7&&dist(p.c,from.c)<=paperTolerance+1e-7?from:null;
}
function inherited(before,after,margin){
 // 二分查原接缝能提供的余量，不能把全图允许的 25 mm 当作每次移动的增量。
 let lo=-paperTolerance,hi=margin;
 if(before(lo)||!before(hi))return false;
 for(let i=0;i<19;i++){
  const s=(lo+hi)/2;
  if(before(s))hi=s;else lo=s;
 }
 return !after(lo);
}
const outside=(m,p,s)=>isRound(p)?!inside(m.outline,p.c)||nearest(m.outline,p.c).d<p.w/2+s:!fits(m.outline,p,s);
export function obstruction(m,r){
 const otherParts=m.drawn?m.units.filter(t=>t.id!==r.id).flatMap(accessories):[];
 for(const p of [r,...accessories(r)]){
  const base=baseline(m,p);
  if(outside(m,p,.006)&&!(base&&inherited(s=>outside(m,base,s),s=>outside(m,p,s),.006)))return uiText.moveOutside;
  if(coversWindow(m,p,r.size))return uiText.windowBlocked;
  if(m.openings.some(e=>placementOverlap(e.pad,p,.04)))return uiText.moveEntry;
  if(m.blocks.some(b=>placementOverlap(b,p,.025)&&!(base&&
    inherited(s=>placementOverlap(b,base,s),s=>placementOverlap(b,p,s),.025))))return uiText.moveBlock;
  const collision=t=>{
   if(t.id===r.id||!placementOverlap(t,p))return false;
   const peer=base&&baseline(m,t);
   return !peer||!inherited(s=>placementOverlap(peer,base,s),s=>placementOverlap(t,p,s),0);
  };
  if(m.units.some(collision)||otherParts.some(collision))return uiText.moveOverlap;
 }
 return '';
}

export function canReachAll(model,units){
 return units.every(routeMap({...model,units},true));
}

function revise(model,units,dropped){
 const result={...model,units:units.map(r=>({...r})),dropped};
 if(!canReachAll(result,units))throw Error(uiText.noAccess);
 // 旧路径、几何选区和明细不能进入新方案。
 delete result.tour;delete result.inventory;
 return summarize(result);
}
const position=r=>({...r,c:[...r.c],U:[...r.U],angle:Math.atan2(r.U[1],r.U[0]),edge:undefined,placed:true});
// 同一排作为一个事务进行校验。先替换整排，再检查端头、邻柜、边界和可达性。
export function shiftRun(model,run,delta){
 const ids=new Set(run.map(r=>r.id));
 if(!ids.size||run.some(r=>r.type==='counter'||!model.units.includes(r)))throw Error(uiText.badPlan);
 const units=model.units.map(r=>ids.has(r.id)?position({...r,c:r.c.map((v,i)=>v+delta[i])}):r);
 const candidate={...model,units};
 for(const r of units)if(ids.has(r.id)){
  const warning=obstruction(candidate,r);
  if(warning)throw Error(warning);
 }
 return revise(model,units,[...(model.dropped||[])]);
}
export function adjustRack(model,r,remove=false){
 const dropped=[...(model.dropped||[])],units=model.units.slice(),i=units.findIndex(u=>u.id===r.id);
 if(remove){
  if(i<0||units[i].type==='counter')throw Error(uiText.badPlan);
  if(!added.test(r.id))dropped.push(r.id);
  units.splice(i,1);
 }else{
  const warning=obstruction(model,r);
  if(warning)throw Error(warning);
  if(i>=0)units[i]=position({...r,manual:!!units[i].manual||units[i].cat!==r.cat});
  else{
   if(!added.test(r.id)||units.length>=MAX_RACKS+units.filter(r=>r.type==='counter').length)throw Error(uiText.badPlan);
   units.push(position(r));
  }
 }
 return revise(model,units,dropped);
}

export function placements(m){
 const rows=m.units.filter(r=>r.placed).map(r=>[r.id,r.fixture||r.type,r.cat,r.c,r.U,...(r.basis?[r.basis]:[])]);
 const dropped=m.dropped||[];
 const follow=m.units.filter(r=>r.placed&&!r.manual).map(r=>r.id);
 return rows.length||dropped.length?{dropped,rows,...(follow.length?{follow}:{})}:undefined;
}
// 存档只记录型号、分区与位姿。尺寸始终从本机模型库取得，并在完整布局上重新验碰撞。
export function restorePlacements(m,edits){
 if(edits===undefined)return m;
 const {rows,dropped,follow=[]}=edits||{};
 if(!Array.isArray(follow)||follow.length>MAX_RACKS)throw Error(uiText.badPlan);
 const unlocked=new Set(follow);
 if(!Array.isArray(rows)||!Array.isArray(dropped)||rows.length>MAX_RACKS||dropped.length>m.units.length)throw Error(uiText.badPlan);
 const table=new Map(m.units.map(r=>[r.id,r])),seen=new Set();
 for(const id of dropped){
  if(!table.has(id)||table.get(id).type==='counter')throw Error(uiText.badPlan);
  table.delete(id);seen.add(id);
 }
 for(const row of rows){
  if(!Array.isArray(row)||![5,6].includes(row.length))throw Error(uiText.badPlan);
  const [id,key,cat,c,U]=row,original=table.get(id);
  if(typeof id!=='string'||typeof key!=='string'||seen.has(id)||!original&&!added.test(id)||
     !Number.isInteger(cat)||!CATS[cat]||!pair(c)||!pair(U)||Math.abs(Math.hypot(...U)-1)>1e-7)throw Error(uiText.badPlan);
  const basis=row[5],template=basis&&m.units.find(r=>r.id===basis);
  if(row.length===6&&(!added.test(id)||!template?.drawing))throw Error(uiText.badPlan);
  const source=template||original;
  if(source?.drawing&&key!==(source.fixture||source.type)&&!(source.type==='wall'&&source.fixture&&fixtures[key]?.wall))throw Error(uiText.mismatchModel);
  const r=source?.drawing?{...source,basis,cat,manual:true}:createRack(m,key,cat);
  if(source?.drawing&&source.fixture&&source.type==='wall'){r.fixture=key;r.levels=fixtures[key].decks.length}
  if(original&&(original.type!==r.type||r.type==='island'&&original.fixture!==r.fixture))throw Error(uiText.mismatchModel);
  // 旧版手调行仍锁定品类；新文件显式记录“只锁位置”的货架。
  if(unlocked.delete(id)){
   r.manual=false;r.cat=original?.cat??THEMES[m.config.theme].categories[0];
  }
  table.set(id,position({...r,id,c,U}));seen.add(id);
 }
 if(unlocked.size)throw Error(uiText.badPlan);
 const units=Array.from(table.values());
 if(units.length>MAX_RACKS+units.filter(r=>r.type==='counter').length)throw Error(uiText.badPlan);
 const site={...m,units};
 for(const r of units)if(r.placed){
  const warning=obstruction(site,r);
  if(warning)throw Error(warning);
 }
 return revise(m,units,dropped.slice());
}

// 减列预览与普通手调共用验碰撞、可达性、撤销和项目恢复规则。
export function reduceRuns(model,removed,moved){
 const omit=new Set(removed.map(r=>r.id)),update=new Map(moved.map(r=>[r.id,position(r)]));
 if(!omit.size||!update.size||!model.units.filter(r=>r.type==='island').length||
  [...removed,...moved].some(r=>!r.drawing||r.type!=='island'||!model.units.some(u=>u.id===r.id&&u.type==='island')))throw Error(uiText.badPlan);
 const units=model.units.filter(r=>!omit.has(r.id)).map(r=>update.get(r.id)||r),candidate={...model,units};
 for(const r of update.values())if(omit.has(r.id)||obstruction(candidate,r))throw Error(uiText.badPlan);
 return revise(model,units,[...(model.dropped||[]),...Array.from(omit).filter(id=>!added.test(id))]);
}
