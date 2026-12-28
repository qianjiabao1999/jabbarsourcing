import {CATS} from './plan.js';
import {rackLabel,racksOf} from './rack-label.js';
import {fixtureLine,bill} from './quote.js';
import {endList} from './drawn-layout.js';
import {slots} from './display-check.js';
import {UNASSIGNED} from './models.js';
import {showsHanging,pegCount} from './fixture-stock.js';
import {uiText as t,format} from './uiText.js';
import {workbook} from './stock-xlsx.js';

// 只取已应用的模型，不从抽样后的三维画面或当前筛选条件反推全店用量。
export function stockList(set){
 const m=set.model,products=new Map(),batches=new Map();
 for(const batch of set.batches)for(const unit of batch.units)batches.set(unit.id,batch.part);
 let total=0,hanging=0;
 const rows=racksOf(m).map((rack,i)=>{
  const label=rackLabel(rack,i+1),layers=new Map(),sample=slots(m,rack);
  const pending=rack.cat===UNASSIGNED,conflict=!!m.review?.bad.has(rack.id);
  const extra=showsHanging(rack,m.config)?pegCount(rack):0;
  const mounted=m.inventory.pegs?.get(rack.id);
  const content=mounted?sample.output.concat(mounted.output):sample.output;
  for(const {item,level,pack,row} of content){
   let line=products.get(item.id);
   if(!line){
    line={item,qty:0,racks:new Set()};
    products.set(item.id,line);
   }
   line.qty++;line.racks.add(label.number);
   const key=(level+1)+':'+item.id;
   if(!layers.has(key))layers.set(key,{item,level:level+1,qty:0,...(pack?{hook:row+1}:{})});
   layers.get(key).qty++;
  }
  total+=content.length;hanging+=extra;
  const warnings=[mounted&&format(t.hungCount,mounted.output.length,mounted.free),...new Set(mounted?.issues.values()),pending&&t.pendingDisplay,conflict&&t.conflicts,
   sample.empty.length&&format(t.emptyLayers,sample.empty.join(', ')),
   sample.ends&&format(t.endOnly,sample.ends)].filter(Boolean);
  return {rack,number:label.number,batch:batches.get(rack.id),category:CATS[rack.cat].name,
   fixture:fixtureLine(rack),qty:content.length,hanging:extra,
   layers:[...layers.values()].sort((a,b)=>a.level-b.level),empty:sample.empty,warnings};
 });
 if(rows.length!==set.common.unitCount||rows.some(r=>!r.batch)||
    products.size!==m.inventory.counts.size||
    [...products.values()].some(({item,qty})=>m.inventory.counts.get(item.id)!==qty))throw Error(t.mismatchCount);
 return {model:m,rows,products:[...products.values()],total,hanging,edition:set.common.edition,batches:set.batches.length,
  section:m.part?[format(t.cadSection,m.part,m.parts),m.role&&t[m.role]].filter(Boolean).join(' · '):''};
}

// 按图上的连续柜号归并，不把批次顺序当成柜号，也不把相隔一柜的两段连起来。
function rackRanges(numbers){
 const ids=[...numbers].sort((a,b)=>a-b),ranges=[];
 for(let i=0;i<ids.length;i++){
  const first=ids[i];
  while(ids[i+1]===ids[i]+1)i++;
  ranges.push('#'+first+(ids[i]===first?'':'–'+ids[i]));
 }
 return ranges.join(', ');
}

export function stockWorkbook(list,image){
 const {model:m,rows,total,hanging,section,edition}=list;
 const context=[t.exportEdition+': '+edition,m.area+' m²',section,format(t.rackTotal,rows.length)].filter(Boolean).join('  ·  ');
 const sizes=[t.widthMm,t.depthMm,t.heightMm];
 const quantity=m.inventory.pegs?.size?t.displayQty:t.stockSample;
 const review=[quantity+': '+total,t.stockHooks+': '+hanging,t.stockLimit].join('   ·   ');
 const fixtures=bill(m).map(({name,code,qty,dims,rack})=>
  [code,name,dims.join(' × '),qty,[rack.estimated&&t.heightEstimate,rack.mount&&format(t.mixedEstimate,rack.levels,rack.mount.count)].filter(Boolean).join(' · '),null,null]);
 // 预留区不是商品。稳定标记供跨语言导回识别；实采收银台和端头仍可填。
 const readOnlyRow=m.info.cash&&m.pendingTill?fixtures.length:-1;
 if(m.info.cash)fixtures.push([m.pendingTill?'RESERVED-CHECKOUT':'—',m.pendingTill?t.reserveTill:t.checkout,'—',m.info.cash,'',null,null]);
 for(const item of endList(m))fixtures.push(['—',t.endAccessory,item.size,item.qty,t[item.basis],null,null]);
 const shelves=[],levels=[];
 for(const r of rows){
  const {rack,fixture:f,number,batch,category}=r;
  shelves.push([number,batch,f.code,f.name,category,...f.dims,r.qty,r.hanging,rack.ends?.length||0,
   [...r.warnings,rack.estimated&&t.heightEstimate].filter(Boolean).join(' · '),null]);
  for(const layer of r.layers)levels.push([number,batch,category,layer.hook?t.hookLine+' '+layer.hook:layer.level,layer.item.id,layer.item.name,layer.qty,null]);
  for(const level of r.empty)levels.push([number,batch,category,level,'—',format(t.emptyLayers,level),0,null]);
  if(!r.layers.length&&!r.empty.length)levels.push([number,batch,category,'—','—',r.warnings.join(' · ')||t.emptyShelf,0,null]);
 }
 const goods=list.products.map(({item,racks,qty})=>
  [item.id,item.name,CATS[item.cat].name,item.w,item.d,item.h,qty,racks.size,rackRanges(racks),null,null]);
 return workbook([
  {name:t.stockFixtures,hint:t.stockComment,widths:[22,32,30,16,28,22,28],input:2,readOnlyRow,
   headers:[t.modelCode,t.modelType,t.dimensions+' (mm)',t.plannedQty,t.stockReview,t.stockOrder,t.stockNotes],rows:fixtures},
  {name:t.stockMap,hint:t.verifySite,widths:Array(10).fill(16),image},
  {name:t.stockByRack,hint:review,widths:[17,15,20,30,27,16,16,16,20,19,19,48,26],input:1,alert:11,
   headers:[t.rackNo,t.stockBatch,t.modelCode,t.modelType,t.category,...sizes,quantity,t.stockHooks,t.endAccessory,t.stockReview,t.stockNotes],rows:shelves},
  {name:t.stockSummary,hint:t.stockComment,widths:[22,30,28,16,16,16,20,22,43,22,28],input:2,
   headers:[t.modelCode,t.stockGoods,t.category,...sizes,quantity,t.stockRackCount,t.stockNumbers,t.stockOrder,t.stockNotes],rows:goods},
  {name:t.stockLevelsList,hint:review,widths:[18,16,28,16,24,40,24,34],input:1,
   headers:[t.rackNo,t.stockBatch,t.category,t.stockLevel,t.modelCode,t.stockGoods,quantity,t.stockNotes],rows:levels}
 ],context);
}
