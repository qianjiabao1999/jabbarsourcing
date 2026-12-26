import {fixtures} from './fixtures.js';
import {PRODUCTS,shelfCatalog,presentation,assortment,UNASSIGNED} from './models.js';
import {overlap,footprint} from './plan.js';

// 挂钩位是柜体规格，示意挂品是单独的渲染层，均不计入可采购商品数量。
export const hookRows=6,hooksPerRow=8,hookCount=hookRows*hooksPerRow;
export const pegCount=rack=>rack.fixture==='real_hook'?hookCount:rack.mount?.count??0;
export const showsHanging=(rack,config)=>pegCount(rack)>0&&config.showPegs!==false&&rack.cat!==UNASSIGNED&&!(config.packing&&PRODUCTS.some(p=>p.cat===rack.cat&&config.packing[p.id]));
// 以毫米记录各层可用范围及逐层立管坐标。坐标由校正后的实物网格截面复核，+Z 指向顾客。
const cross=(xs,zs)=>xs.flatMap(x=>zs.map(z=>[x,z]));
const guides={
 real_end:{dims:[[2400,1200],[2200,1000],[2000,800],[1800,600]],posts:[
  cross([-990,10,1010],[-379,421]),cross([-847,-17,813],[-212,338]),cross([-780,-30,720],[-243,187])]},
 real_table:{dims:[[2400,1200],[2000,1000],[1800,800],[1400,600]],posts:[
  cross([-700,700],[-380,380]),cross([-600,600],[-300,300]),cross([-600,600],[-200,200])]},
 real_steps:{dims:[[2400,1200],[2400,1200],[2000,800,-9.76],[1600,600,-32.07]],posts:[
  [[0,-590],[0,590]],cross([-680,548],[-385,385]),cross([-517,543],[-232,238])]},
 real_round:{radius:[600,499,399,295],posts:[
  cross([-350,350],[-220,300]),cross([-200,200],[-200,200]),cross([-150,182],[-200,171])]}
};
const rect=(x,z,w,d,angle=0)=>({c:[x,z],w,d,U:[Math.cos(angle),-Math.sin(angle)]});
export function deckSpec(id,i){
 const f=fixtures[id],g=guides[id],key=f.key;
 const [w,d,x=0]=g?.dims?.[i]??[f.w,f.d,0];
 const z=f.decks[i],next=f.decks[i+1];
 let clearance=next?next-z-32:340;
 const blocks=(g?.posts?.[i]||[]).map(([u,v])=>rect(u,v,38,38));
 if(key==='steps'&&i===0)blocks.push(rect(0,0,35,1200));
 if(key==='steps'&&i===1)for(const u of [-680,548])blocks.push(rect(u,0,38,806));
 if(key==='steps'&&i===2)for(const u of [-517,543])blocks.push(rect(u,0,41,540));
 if(key==='hook'&&i===1)clearance=0;
 if(key==='display'&&i===4)clearance=310;
 return {blocks,w,d,x,z,radius:g?.radius?.[i]||0,clearance};
}

// 分开计算每层、每种陈列和实际落点；避免在每一次碰撞判断中构造闭包。
function put(level,item,x,z,az,rear=false){
 const cell=rect(x,z,item.w,item.d,az);
 for(let k=0;k<level.obstacles.length;k++){
  if(overlap(level.obstacles[k],cell,6))return;
 }
 if(level.radius){
  const corners=footprint(cell);
  for(let i=0;i<4;i++)if(Math.hypot(corners[i][0],corners[i][1])>level.radius-10)return;
 }
 level.obstacles.push(cell);
 level.output.push({cell,item,rear,level:level.i,y:level.height,x:x/1000,z:z/1000,az});
}
function onShelf(level,types,density,key){
 const center=key==='center',front=center?300:141,span=center?930:954;
 const p=types.find(v=>v.w<=span&&v.d<=(center?266:275));
 if(p){
  const count=Math.max(1,Math.min(density?10:4,Math.floor(span/(p.w+level.gap))));
  const rows=density===2&&level.depth===2&&2*p.d+16<(center?266:275)?2:1;
  for(const side of center?[1,-1]:[1]){
   for(let j=0;j<count;j++)for(let k=0;k<rows;k++)
     put(level,p,(j+.5-count/2)*span/count,side*(front-p.d/2-k*(p.d+12)),side===1?0:Math.PI,k>0);
  }
 }
}
function onDisc(level,types,density,radius,i,f){
 const p=types.find(a=>Math.hypot(a.w/2,a.d+16)<radius);
 if(p){
  const outer=Math.sqrt((radius-12)**2-(p.w*.5)**2),r=outer-p.d/2,inner=outer-p.d;
  const count=Math.max(1,Math.min(density?30:12,Math.floor(Math.PI/Math.atan2((p.w+level.gap)/2,inner))));
  for(let t=0;t<count;t++){
   const a=2*Math.PI*t/count+(i%2?Math.PI/count:0);
   put(level,p,Math.sin(a)*r,Math.cos(a)*r,a);
  }
  if(inner>Math.hypot(p.w,p.d)/2+15){
   if(density&&level.depth===2&&inner>p.d+p.w+15){
    const run=inner-p.d/2-22,qty=Math.min(14,Math.floor(2*Math.PI*(run-p.d/2)/(p.w+level.gap)));
    for(let j=0;j<qty;j++){
     const a=2*Math.PI*j/qty+.42;
     put(level,p,Math.sin(a)*run,Math.cos(a)*run,a,true);
    }
   }
   if(i===f.decks.length-1)put(level,p,0,0,0);
  }
 }
}
function onTable(level,types,density,rule,i,f){
 const {w,d,x}=rule;
 const margin=f.key==='table'?[155,116,116,100][i]:31;
 const p=types.find(p=>p.w<w-margin*2&&p.d<(d/2)-22);
 if(p){
  const count=Math.max(1,Math.min(density?18:7,Math.floor((w-2*margin)/(p.w+level.gap))));
  const front=d/2-16-p.d/2;
  for(const side of [1,-1]){
   for(let j=0;j<count;j++){
    const at=x+(j+.5-count/2)*(w-2*margin)/count;
    put(level,p,at,side*front,side===1?0:Math.PI);
   }
  }
  // 短边留出护栏和承重柱的空间；同层碰撞以旋转后的实际商品外廓判断。
  const span=d-2*(p.d+46),n=Math.max(0,Math.floor(span/(p.w+level.gap)));
  for(const side of [1,-1])for(let j=0;j<n;j++)
   put(level,p,x+side*(w/2-26-p.d/2),(j+.5-n/2)*span/n,side*Math.PI/2);
  if(i===f.decks.length-1&&density&&level.depth===2&&d>p.d*3+88){
   for(let j=1;j<count-1;j++)put(level,p,x+(j+.5-count/2)*(w-2*margin)/count,0,0,true);
  }
 }
}

export function positions(id,category,catalog,density=2,variant=0){
 if(category===UNASSIGNED)return {output:[],checks:[],empty:[],misses:0};
 const f=fixtures[id],output=[];
 const empty=[],checks=[];
 for(let i=0;i<f.decks.length;i++){
  const rule=deckSpec(id,i);
  if(!rule.clearance)continue;
  const level={...presentation[category],obstacles:rule.blocks,output,radius:rule.radius,i,height:(rule.z+.45)/1000};
  const types=[];
  for(let j=0;j<3;j++){
   const p=catalog[category*3+(i+j+variant)%3];
   if(!p.hangOnly&&p.h+6<=rule.clearance)types.push(p);
  }
  const small=catalog.find(p=>!p.hangOnly&&p.smallItem&&p.cat===category);
  if(small&&small.h+6<=rule.clearance)types.push(small);
  const start=output.length;
  if(f.wall||f.key==='center')onShelf(level,types,density,f.key);
  else if(rule.radius){
   // 首选商品与支撑柱冲突时，再试同类的小尺寸包装。
   for(const item of types){
    onDisc(level,[item],density,rule.radius,i,f);
    if(output.length>start)break;
   }
  }
  else onTable(level,types,density,rule,i,f);
  const ok=output.length>start;
  // 圆层按半径显示，实际可摆深度还与包装宽度和立柱相关。
  const d=rule.radius|| (f.wall?275:f.key==='center'?266:Math.ceil(rule.d/2-22)-1);
  checks.push({level:i+1,h:Math.floor(rule.clearance-6),d,round:!!rule.radius,ok});
  if(!ok)empty.push(i+1);
 }
 return {output,checks,misses:empty.length,empty};
}

// 清单不依赖绘制精度或 WebGL。每种架型与品类仅排一次，按实际摆放节数累加。
export function fixtureInventory(model){
 const catalog=shelfCatalog(model.config);
 const rows=new Map(),counts=new Map(),shortages=[];
 let misses=0;
 for(const rack of model.units){
  if(!rack.fixture)continue;
  const key=rack.fixture+'-'+rack.cat+'-'+assortment(rack);
  if(!rows.has(key))rows.set(key,positions(rack.fixture,rack.cat,catalog,2,assortment(rack)));
  const slots=rows.get(key);
  if(slots.misses){shortages.push({rack,levels:slots.empty});misses+=slots.misses}
  for(const {item} of slots.output)counts.set(item.id,(counts.get(item.id)||0)+1);
 }
 return {rows,counts,shortages,misses};
}
