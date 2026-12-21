import {drawnName} from './drawn-layout.js';
import {uiText,format} from './uiText.js';
import {CATS} from './plan.js';
import {stock,base,PRODUCTS,assortment,UNASSIGNED} from './models.js';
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
function shortfall(items,key,limit,term){
 const mm=Math.min(...items.map(p=>p[key]))-limit;
 return mm>0?format(term,mm):'';
}
export function fitText(m,r,only=false){
 if(r.cat===UNASSIGNED)return {text:uiText.pendingDisplay,misses:0};
 const {checks,misses,ends}=slots(m,r),groups=new Map(),faces=checks.some(c=>c.end);
 const items=misses?PRODUCTS.filter(p=>p.cat===r.cat).map(p=>stock(m.config.custom,p.id)):[];
 for(const {level,d,h,round,ok,end} of checks){
  if(only&&ok)continue;
  const why=[];
  if(!ok){
   if(items.length&&items.every(p=>p.h>h))why.push(uiText.overHeight+' · '+shortfall(items,'h',h,uiText.heightShort));
   if(!round&&items.length&&items.every(p=>p.d>d))why.push(uiText.overDepth+' · '+shortfall(items,'d',d,uiText.depthShort));
   if(!why.length)why.push(uiText.checkSpace);
  }
  const face=faces?(end?uiText.endFace:uiText.mainFace)+' · ':'';
  const key=face+(round?uiText.discSize:uiText.slotSize)+' \u2066'+d+' × '+h+' mm\u2069'+(ok?'':' · '+why.join(' / '));
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(level);
 }
 const rows=[];
 if(misses)rows.push(format(uiText.noStock,misses)+(ends?' · '+format(uiText.endOnly,ends):''));
 if(r.fixture==='real_hook')rows.push(m.config.showPegs===false?uiText.pegsOff:uiText.pegHint);
 for(const [text,levels] of groups)rows.push(uiText.levels+' '+levels.join(', ')+' — '+text);
 return {text:rows.join('\n'),misses};
}

// 单款复用实际陈列的碰撞、净高及支撑柱算法；不能用“层上有货”推断每款都上架。
function trialSKU(m,units,item){
 const library=PRODUCTS.map(()=>item),checked=new Set(),fits=[],gaps=[];
 for(const [i,r] of units.entries()){
  if(r.cat!==item.cat)continue;
  const layout=slots(m,r);
  if(checked.has(layout))continue;
  checked.add(layout);
  const {checks}=r.fixture?positions(r.fixture,r.cat,library):classicSlots(m,r,library);
  const name='#'+(i+1)+' · '+(r.drawing?drawnName(r):base(r.fixture||r.exhibit||r.type).name);
  const levels=checks.filter(c=>c.ok);
  if(levels.length){
   const faces=checks.some(c=>c.end);
   for(const end of [false,true]){
    const nums=levels.filter(c=>!!c.end===end).map(c=>c.level);
    const face=faces?(end?uiText.endFace:uiText.mainFace)+' · ':'';
    if(nums.length)fits.push(name+' · '+face+uiText.levels+' '+nums.join(', '));
   }
  }else for(const c of checks){
   const d=c.round?0:Math.max(0,item.d-c.d),h=Math.max(0,item.h-c.h);
   const reason=[d&&format(uiText.depthShort,d),h&&format(uiText.heightShort,h)].filter(Boolean).join(' / ');
   const face=c.end?uiText.endFace+' · ':'';
   gaps.push({rack:r,d,h,score:d+h+(reason?0:1000),text:name+' · '+face+uiText.levels+' '+c.level+' — '+(reason||uiText.checkSpace)});
  }
 }
 if(fits.length)return {item,lines:fits.slice(0,3),fits:true};
 const closest=gaps.sort((a,b)=>a.score-b.score)[0];
 return {item,lines:[closest?.text||uiText.checkSpace],rack:closest?.rack,fits:false,
  depth:Math.ceil(closest?.d||0),height:Math.ceil(closest?.h||0)};
}
// 各款单独试放一次，主界面、核对框与询价共用同一结果。没有空层不等于所有款都可上架。
export function auditProducts(m){
 const units=m.units.filter(r=>r.type!=='counter'),active=new Set(units.map(r=>r.cat));
 const absent=PRODUCTS.filter(p=>active.has(p.cat)&&!m.inventory.counts.get(p.id))
  .map(p=>trialSKU(m,units,stock(m.config.custom,p.id))).sort((a,b)=>Number(a.fits)-Number(b.fits));
 const blocked=absent.filter(p=>!p.fits).length;
 return {absent,blocked,rotated:absent.length-blocked,dormant:CATS.filter((_,k)=>k!==UNASSIGNED&&!active.has(k))};
}
export function displayCheck(read,locate,inspect,source,resumeQuote){
 const dlg=$('stock-check'),list=$('stock-list'),filter=$('issues-only');
 const back=$('stock-return'),next=$('stock-next');
 let current,selected,preference,fromQuote=false,quoteScroll=0,reviewed;
 const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
 function products(m,missingCount){
  const button=$('stock-products'),panel=$('unshown'),tools=filter.closest('.stock-tools');
  const {absent,blocked,rotated,dormant}=m.inventory.audit;
  const caption=[blocked&&format(uiText.noFitCount,blocked),rotated&&format(uiText.rotationCount,rotated)].filter(Boolean).join(' · ')||uiText.noDepartment;
  button.hidden=!absent.length&&!dormant.length;
  function toggle(open){
   list.hidden=tools.hidden=open;panel.hidden=!open;
   button.setAttribute('aria-expanded',String(open));
   button.textContent=open?uiText.returnCheck:caption;
   // 层位可由其他款补满，不能用“0 节需调整”表示所有商品都能摆下。
   $('stock-result').textContent=open&&absent.length?caption:blocked?
    format(uiText.stockLevels,m.info.count,m.inventory.misses):
    format(uiText.stockResult,m.info.count,missingCount);
   if(!open||panel.childElementCount)return;
   for(const {item:p,lines,fits,rack} of absent){
    const row=make('details','');
    const title=p.name+' · \u2066'+[p.w,p.d,p.h].join(' × ')+' mm\u2069';
    const status=fits?uiText.replacedSKU:uiText.noFitSKU;
    row.classList.toggle('missing',!fits);
    row.append(make('summary',title+' — '+status),make('p',lines.join('\n')));
    if(rack){
     const go=make('button',uiText.locate);go.className='bare';
     go.onclick=()=>{selected=rack.id;back.hidden=false;dlg.close('locate');locate(rack)};
     row.append(go);
    }
    panel.append(row);
   }
   if(dormant.length){
    const row=make('details','');
    row.append(make('summary',uiText.noDepartment));
    for(const cat of dormant){
     const names=PRODUCTS.filter(p=>CATS[p.cat]===cat).map(p=>p.name);
     row.append(make('p',cat.name+' — '+names.join(' · ')));
    }
    panel.append(row);
   }
  }
  panel.replaceChildren();toggle(false);
  button.onclick=()=>toggle(panel.hidden);
 }
 function sync(){
  if(current===source()&&read().info.count)return;
  current=source();selected=preference=null;
  back.hidden=true;fromQuote=false;quoteScroll=0;
 }
 function draw(){
  const m=read(),units=m.units.filter(r=>r.type!=='counter');
  reviewed=m;
  const missing=new Set(m.inventory.shortages.map(s=>s.rack.id));
  for(const r of units)if(r.cat===UNASSIGNED)missing.add(r.id);
  filter.disabled=!missing.size;filter.checked=!!missing.size&&(preference??true);
  next.hidden=missing.size<2;
  products(m,missing.size);
  const rows=units.map((r,i)=>({r,i})).filter(({r})=>!filter.checked||missing.has(r.id));
  list.replaceChildren();list.scrollTop=0;
  let cursor=0;
  const more=make('button',uiText.showMoreRacks);more.className='action';
  function batch(){
   const part=rows.slice(cursor,cursor+32);cursor+=part.length;
   for(const {r,i} of part){
    const card=make('section',''),name=(r.drawing?drawnName(r):base(r.fixture||r.exhibit||r.type).name);
    const {text,misses}=fitText(m,r,filter.checked);
    const go=make('button',uiText.locate),edit=make('button',uiText.productGroup);
    go.className='action';edit.className='bare';
    card.dataset.rack=r.id;
    go.onclick=()=>{selected=r.id;back.hidden=false;dlg.close('locate');locate(r)};
    // 使用原生叠层对话框，取消或保存后返回原定位及筛选状态。
    edit.onclick=()=>{selected=r.id;inspect(r)};
    card.classList.toggle('missing',!!misses||r.cat===UNASSIGNED);
    card.append(make('strong','#'+(i+1)+' · '+name+' · '+CATS[r.cat].name),make('p',text),go,edit);
    list.append(card);
   }
   if(cursor<rows.length)list.append(more);
  }
  function show(id,focus){
   const index=rows.findIndex(({r})=>r.id===id);
   if(index<0)return;
   while(cursor<=index){more.remove();batch()}
   const card=list.children[index];
   for(const old of list.querySelectorAll('[aria-current]'))old.removeAttribute('aria-current');
   card.setAttribute('aria-current','true');
   if(focus)card.querySelector('.bare').focus({preventScroll:true});
   card.scrollIntoView({block:'nearest'});
  }
  next.onclick=()=>{
   const i=units.findIndex(r=>r.id===selected);
   const row=units.find((r,n)=>n>i&&missing.has(r.id))||units.find(r=>missing.has(r.id));
   if(row){selected=row.id;show(selected,true)}
  };
  more.onclick=()=>{more.remove();batch()};
  batch();
  if(selected)show(selected,false);
 }
 function open(quote){
  sync();fromQuote=quote;
  const summary=$('quote-review');
  if(quote&&summary.open){
   // 关闭后读取滚动位置会变成 0；查看位置再返回时也沿用原摘要位置。
   quoteScroll=summary.querySelector('.list-scroll').scrollTop;
   summary.close();
  }
  $('return-quote').hidden=!quote;
  back.hidden=true;dlg.returnValue='';dlg.showModal();draw();
 }
 filter.onchange=()=>{preference=filter.checked;draw()};
 $('check-stock').onclick=()=>open(!back.hidden&&fromQuote);
 $('quote-stock').onclick=()=>{
  open(true);
  const {misses,audit}=read().inventory;
  if(!misses&&audit.blocked&&!read().units.some(r=>r.cat===UNASSIGNED)){
   $('stock-products').click();
   const first=$('unshown').querySelector('details.missing');
   if(first){first.open=true;first.querySelector('summary').focus()}
  }
 };
 back.onclick=()=>open(fromQuote);
 $('shelf').addEventListener('close',()=>{
  if(dlg.open&&!$('shelf').open&&reviewed!==read()){
   if(read().info.count)draw();else dlg.close();
  }
 });
 dlg.addEventListener('close',()=>{
  if(!dlg.open&&dlg.returnValue!=='locate'&&fromQuote){
   fromQuote=false;resumeQuote(quoteScroll);
  }
 });
 return sync;
}
