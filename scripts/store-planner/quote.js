import {uiText,format} from './uiText.js';
import {THEMES,CATS} from './plan.js';
import {FIXTURES} from './fixtures.js';

function summary(m){
 const product=uiText.shopDesign+' · '+m.area+' m²';
 const quantity=m.info.count?format(uiText.rackTotal,m.info.count):'';
 const lines=[product,uiText.theme+': '+THEMES[m.config.theme].name,uiText.spacing+': '+m.config.spacing.toFixed(2)+' m'];
 const rows=m.units.filter(r=>r.type!=='counter');
 if(quantity)lines.push(quantity);
 lines.push(uiText.wallUnits+': '+m.info.wall+' · '+uiText.fixtureUnits+': '+m.info.island+' · '+uiText.checkout+': '+m.info.cash);
 for(const f of FIXTURES){
  const n=rows.filter(r=>r.fixture===f.id).length;
  if(n)lines.push(f.name+' ('+[f.w,f.d,f.h].join(' × ')+' mm) × '+n);
 }
 if(m.config.series==='classic'){
  for(const type of ['wall','island']){
   const r=rows.find(t=>t.type===type);
   if(r)lines.push((type==='wall'?uiText.wallSingle:uiText.doubleIsland)+' · '+[r.w,r.d,r.size].map(x=>Math.round(x*1000)).join(' × ')+' mm');
  }
 }
 const categories=CATS.flatMap((c,i)=>{
  const items=rows.filter(r=>r.cat===i).length;
  return items?[c.name+' × '+items]:[];
 });
 if(categories.length)lines.push(uiText.departments+': '+categories.join(' · '));
 return {product,quantity,note:lines.join('\n')};
}

// 仅在买家确认后使用同源、一次性的标签页通道。地址、持久存储和消息均不含图纸或文件名。
export function setupQuote(read){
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
 function open(){
  const model=read();if(!model)return;
  $('details').close();
  data=summary(model);note.value=data.note;msg.textContent='';
  dialog.showModal();
 }
 $('quote-plan').onclick=$('quote-details').onclick=open;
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
 dialog.addEventListener('close',()=>{stop();data=null;note.value=''});
 window.addEventListener('pagehide',stop);
}
