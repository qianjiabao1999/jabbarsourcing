import {uiText,format} from './uiText.js';
import {THEMES,CATS} from './plan.js';
import {FIXTURES} from './fixtures.js';
import {base} from './models.js';
import {renderBill} from './bill-view.js';

// 方案型号使用模型库的稳定标识；不冒充采购商的 SKU。按实际渲染尺寸合并同款。
const types=[...FIXTURES.map(f=>f.id),'wall','island','beauty','toys'];
export function bill(m){
 const list=new Map();
 for(const r of m.units){
  if(r.type==='counter')continue;
  const id=r.fixture||r.exhibit||r.type,dims=[r.w,r.d,r.size].map(x=>Math.round(x*1000));
  const key=[id,...dims].join('-');
  if(!list.has(key))list.set(key,{id,name:base(id).name,code:id.replaceAll('_','-').toUpperCase(),dims,qty:0,rack:r});
  list.get(key).qty++;
 }
 return Array.from(list.values()).sort((a,b)=>types.indexOf(a.id)-types.indexOf(b.id));
}


function summary(m,items){
 const product=(m.info.count?uiText.shopDesign:uiText.manualPlan)+' · '+m.area+' m²';
 const quantity=m.info.count?format(uiText.rackTotal,m.info.count):uiText.manualQty;
 const lines=[product,uiText.theme+': '+THEMES[m.config.theme].name,uiText.spacing+': '+m.config.spacing.toFixed(2)+' m'];
 const totals=CATS.map(()=>0);
 for(const row of m.units)if(row.type!=='counter')totals[row.cat]++;
 if(m.facing)lines.push(m.facing.d<m.config.spacing-1e-5?
  format(uiText.tightAisle,m.facing.d.toFixed(3),m.config.spacing.toFixed(2)):
  format(uiText.minFacing,m.facing.d.toFixed(3)));
 if(!m.info.count)lines.push(uiText.manualNote);
 lines.push(quantity);
 lines.push(uiText.wallUnits+': '+m.info.wall+' · '+uiText.fixtureUnits+': '+m.info.island+' · '+uiText.checkout+': '+m.info.cash);
 for(const {name,code,dims,qty} of items){
  lines.push(name+' · '+code+' ('+dims.join(' × ')+' mm) × '+qty);
 }
 const categories=[];
 totals.forEach((n,i)=>{if(n)categories.push(CATS[i].name+' × '+n)});
 if(categories.length)lines.push(uiText.departments+': '+categories.join(' · '));
 return {product,quantity,note:lines.join('\n')};
}

// 仅在买家确认后使用同源、一次性的标签页通道。地址、持久存储和消息均不含图纸或文件名。
export function setupQuote(read,graphics){
 const $=id=>document.getElementById(id),dialog=$('quote-review'),note=$('quote-summary'),msg=$('handoff-status');
 const manual=$('quote-manual'),next=$('quote-next');
 let data,channel,timer,feedback;
 function retry(){
  next.disabled=false;manual.hidden=false;msg.textContent=uiText.quoteRetry;
  if(dialog.open)manual.scrollIntoView({block:'nearest'});
 }
 function stop(){
  clearTimeout(feedback);clearTimeout(timer);channel?.close();channel=null;next.disabled=false;manual.hidden=true;
 }
 function open(event){
  event.preventDefault();
  const model=read();if(!model)return;
  $('details').close();
  // 先结束上次交接，避免延迟送达的 close 或回执清空刚重开的方案。
  const items=bill(model);
  stop();data=summary(model,items);note.value=data.note;msg.textContent='';
  $('quote-title').textContent=model.info.count?uiText.quotePreview:uiText.manualPlan;
  const overview=$('quote-overview');
  if(model.info.count){
   // 单独隔离面积与数量，避免阿语中 m² 和后面的货架数被当成同一个左向片段。
   const area=document.createElement('bdi');
   area.dir='ltr';area.textContent=model.area+' m²';
   overview.replaceChildren(area,' · '+data.quantity);
  }else overview.textContent=uiText.manualNote;
  renderBill($('quote-items'),model,items,graphics());
  dialog.showModal();dialog.querySelector('.list-scroll').scrollTop=0;note.scrollTop=0;
 }
 for(const button of [$('quote-plan'),$('quote-list'),$('quote-details'),document.querySelector('.planner-footer .main')])button.onclick=open;
 $('quote-copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(note.value);msg.textContent=uiText.quoteCopied}
  catch{note.focus();note.select();if(document.execCommand?.('copy'))msg.textContent=uiText.quoteCopied}
 };
 next.onclick=()=>{
  stop();msg.textContent='';next.disabled=true;
  feedback=setTimeout(retry,9000);
  try{
   const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   const link=new BroadcastChannel('jabbar-plan-'+id);
   channel=link;
   link.onmessage=e=>{
    if(channel!==link)return;
    if(e.data==='ready')link.postMessage(data);
    if(e.data==='received'||e.data==='declined'){
     stop();
     if(e.data==='received')dialog.close();
     else retry();
    }
   };
   timer=setTimeout(()=>{stop();retry()},30000);
   window.open(manual.href+'#plan-'+id,'_blank','noopener,noreferrer');
  }catch{stop();retry()}
 };
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  stop();data=null;note.value='';
 });
 window.addEventListener('pagehide',stop);
}
