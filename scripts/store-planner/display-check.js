import {uiText,format} from './uiText.js';
import {CATS} from './plan.js';
import {stock,base,PRODUCTS,assortment} from './models.js';
import {classicSlots} from './classic-stock.js';
import {positions} from './fixture-stock.js';

const $=id=>document.getElementById(id);
function slots(m,r){
 const k=r.fixture?r.fixture+'-'+r.cat+'-'+assortment(r):r.id;
 const saved=m.inventory?.rows.get(k);
 if(saved)return saved;
 const catalog=PRODUCTS.map(p=>stock(m.config.custom,p.id));
 return r.fixture?positions(r.fixture,r.cat,catalog,2,assortment(r)):classicSlots(m,r,catalog);
}
export function fitText(m,r,only=false){
 const {checks,misses}=slots(m,r),groups=new Map();
 const items=misses?PRODUCTS.filter(p=>p.cat===r.cat).map(p=>stock(m.config.custom,p.id)):[];
 for(const {level,d,h,round,ok} of checks){
  if(only&&ok)continue;
  const why=[];
  if(!ok){
   if(items.length&&items.every(p=>p.h>h))why.push(uiText.overHeight);
   if(!round&&items.length&&items.every(p=>p.d>d))why.push(uiText.overDepth);
   if(!why.length)why.push(uiText.checkSpace);
  }
  const key=(round?uiText.discSize:uiText.slotSize)+' \u2066'+d+' × '+h+' mm\u2069'+(ok?'':' · '+why.join(' / '));
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(level);
 }
 const rows=[];
 if(misses)rows.push(format(uiText.noStock,misses));
 for(const [text,levels] of groups)rows.push(uiText.levels+' '+levels.join(', ')+' — '+text);
 return {text:rows.join('\n'),misses};
}

export function displayCheck(read,locate,inspect){
 const dlg=$('stock-check'),list=$('stock-list'),filter=$('issues-only');
 const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
 function draw(){
  const m=read(),units=m.units.filter(r=>r.type!=='counter');
  const missing=new Set(m.inventory.shortages.map(s=>s.rack.id));
  $('stock-result').textContent=format(uiText.stockResult,units.length,missing.size);
  const rows=units.map((r,i)=>({r,i})).filter(({r})=>!filter.checked||missing.has(r.id));
  list.replaceChildren();list.scrollTop=0;
  let cursor=0;
  const more=make('button',uiText.showMoreRacks);more.className='action';
  function batch(){
   const part=rows.slice(cursor,cursor+32);cursor+=part.length;
   for(const {r,i} of part){
    const card=make('section',''),name=base(r.fixture||r.exhibit||r.type).name;
    const {text,misses}=fitText(m,r,filter.checked);
    const go=make('button',uiText.locate),edit=make('button',uiText.productGroup);
    go.className='action';edit.className='bare';
    go.onclick=()=>{dlg.close();locate(r)};
    edit.onclick=()=>{dlg.close();inspect(r)};
    card.classList.toggle('missing',!!misses);
    card.append(make('strong','#'+(i+1)+' · '+name+' · '+CATS[r.cat].name),make('p',text),go,edit);
    list.append(card);
   }
   if(cursor<rows.length)list.append(more);
  }
  more.onclick=()=>{more.remove();batch()};
  batch();
 }
 filter.onchange=draw;
 $('check-stock').onclick=$('quote-stock').onclick=()=>{
  $('quote-review').close();
  filter.checked=!!read().inventory.misses;filter.disabled=!filter.checked;
  draw();dlg.showModal();
 };
}
