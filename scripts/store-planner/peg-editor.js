import {uiText as t,format} from './uiText.js';
import {PRODUCTS,stock} from './models.js';
import {checkedPacking,hangPlan,shelfOnlyReason} from './peg-stock.js';
import {pegCount} from './fixture-stock.js';
import {CATS} from './plan.js';
import {racksOf} from './rack-label.js';

const $=id=>document.getElementById(id);
const number=v=>Number(v.trim().normalize('NFKC').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt()&15)).replace(/[^0-9]/g,'?'));
const fields=['w','d','h','hole'];
export function packingEditor(read,apply){
 const dlg=$('pack-dialog'),sku=$('pack-item'),mode=$('pack-mode'),note=$('pack-note'),save=$('pack-apply');
 const shelfOnly=new Map();
 let selected;
 const item=()=>stock(read().config.custom,sku.value);
 function changes(){
  const packing={...read().config.packing};
  if(mode.value==='shelf')delete packing[sku.value];
  else{
   const data={mode:mode.value};
   for(const key of fields)data[key]=number($('pack-'+key).value);
   packing[sku.value]=data;
  }
  return Object.keys(packing).length?checkedPacking(packing):undefined;
 }
 function check(){
  const m=read(),p=item(),hanging=mode.value!=='shelf';
  $('pack-inputs').hidden=!hanging;
  const dimensions=p.name+' · '+[p.w,p.d,p.h].join(' × ')+' mm';
  if(shelfOnly.has(p.id)){
   // 旧方案中失效的挂钩设置，只有用户主动确认改为摆放后才清除。
   save.disabled=hanging||!m.config.packing?.[p.id];
   note.textContent=[dimensions,shelfOnly.get(p.id),t.packShelfAdvice].join('\n');
   note.classList.add('warn');
   return;
  }
  try{
   const config={...m.config,packing:changes()},active=racksOf(m);
   const rows=[],warn=new Set();
   let total=0,chosen=0;
   if(hanging)for(const [i,r] of active.entries()){
    if(r.cat!==p.cat||!pegCount(r))continue;
    const tested=hangPlan(config,r),n=tested.output.filter(pos=>pos.item.id===p.id).length;
    if(n){rows.push('#'+(i+1));total+=n}
    if(selected===r.id)chosen=n;
    if(tested.issues.has(p.id))warn.add(tested.issues.get(p.id));
   }
   const details=rows.slice(0,10).join(', ')+(rows.length>10?' …':'');
   save.disabled=hanging&&!total;
   note.textContent=[
    dimensions,
    hanging?(total?format(t.packResult,total,rows.length)+' '+details:!warn.size?t.noMount:''):t.shelfMode,
    hanging&&selected?'#'+(1+active.findIndex(r=>r.id===selected))+' · '+p.name+' × '+chosen:'',
    ...warn].filter(Boolean).join('\n');
  }catch(e){save.disabled=true;note.textContent=e.message}
  note.classList.toggle('warn',save.disabled);
 }
 function fill(){
  const m=read(),p=item(),current=m.config.packing?.[p.id];
  mode.disabled=shelfOnly.has(p.id);
  $('pack-hint').hidden=mode.disabled;
  for(const option of mode.options)option.disabled=mode.disabled&&option.value!=='shelf';
  mode.value=mode.disabled?'shelf':current?.mode||'shelf';
  for(const k of fields)$('pack-'+k).value=current?.[k]??({w:p.w+4,d:p.d+4,h:p.h+25,hole:12})[k];
  check();
 }
 function open(row){
  selected=row?.id;
  const m=read(),units=m.units.filter(pegCount);
  const order=[...new Set([...(row?[row.cat]:[]),...units.map(u=>u.cat),...PRODUCTS.filter(p=>m.config.packing?.[p.id]).map(p=>p.cat)])];
  sku.replaceChildren();shelfOnly.clear();
  for(const k of order)for(const p of PRODUCTS.filter(p=>p.cat===k).sort((a,b)=>Number(!!b.smallItem)-Number(!!a.smallItem)||a.h-b.h)){
   const why=shelfOnlyReason(m.config,units,p.id);
   if(why)shelfOnly.set(p.id,why);
   const suffix=why?' · '+t.shelfMode:m.config.packing?.[p.id]?' ✓':'';
   sku.add(new Option(CATS[k].name+' · '+p.name+suffix,p.id));
  }
  if(!sku.value)return;
  fill();dlg.showModal();
 }
 mode.onchange=check;sku.onchange=fill;
 for(const key of fields)$('pack-'+key).oninput=check;
 save.onclick=()=>{
  if(save.disabled)return;
  try{apply(changes());dlg.close()}catch(e){note.textContent=e.message;note.classList.add('warn')}
 };
 $('pack-open').onclick=()=>open();
 return row=>open(row);
}
