import {drawnName} from './drawn-layout.js';
import {rackQuery,rackIndex} from './rack-label.js';
import {uiText,format} from './uiText.js';
import {CATS} from './plan.js';
import {pegStatus} from './peg-stock.js';
import {shelfCatalog,stock,base,PRODUCTS,assortment,UNASSIGNED} from './models.js';
import {classicSlots} from './classic-stock.js';
import {positions} from './fixture-stock.js';
import {classify} from './feature.js';

const $=id=>document.getElementById(id);
export function slots(m,r){
 const k=r.fixture?r.fixture+'-'+r.cat+'-'+assortment(r):r.id;
 const saved=m.inventory?.rows.get(k);
 if(saved)return saved;
 const catalog=shelfCatalog(m.config);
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
 if(r.fixture==='real_hook'||r.mount)rows.push(pegStatus(m.config,r));
 for(const [text,levels] of groups)rows.push(uiText.levels+' '+levels.join(', ')+' — '+text);
 return {text:rows.join('\n'),misses};
}

// 单款复用实际陈列的碰撞、净高及支撑柱算法；不能用“层上有货”推断每款都上架。
function trialSKU(m,units,item){
 if(m.config.packing?.[item.id]?.mode==='hang'){
  const rack=units.find(r=>r.cat===item.cat&&(r.fixture==='real_hook'||r.mount));
  return {item,lines:[rack?pegStatus(m.config,rack):uiText.noMount],rack,fits:false,depth:0,height:0};
 }
 const library=PRODUCTS.map(()=>item),checked=new Set(),fits=[],gaps=[];
 let firstFit;
 for(const [i,r] of units.entries()){
  if(r.cat!==item.cat)continue;
  const layout=slots(m,r);
  if(checked.has(layout))continue;
  checked.add(layout);
  const {checks}=r.fixture?positions(r.fixture,r.cat,library):classicSlots(m,r,library);
  const name='#'+(i+1)+' · '+(r.drawing?drawnName(r):base(r.fixture||r.exhibit||r.type).name);
  const levels=checks.filter(c=>c.ok);
  if(levels.length){
    firstFit??=r;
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
 if(fits.length)return {item,lines:fits.slice(0,3),fits:true,rack:firstFit};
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
// 两边都用真实试摆结果；变更侧不复用旧柜号的陈列缓存，不修改当前模型。
export function displayPreview(m,targets,choice){
 const box=$('display-preview');
 box.replaceChildren();box.hidden=targets.every(r=>r.cat===choice.cat&&(targets.length>1||r.fixture===choice.fixture));
 if(box.hidden)return;
 const proposed=targets.map(r=>targets.length===1?{...choice}:{...r,cat:choice.cat});
 classify({units:proposed,config:m.config,info:{}});
 for(const [label,items,plan] of [[uiText.beforeChange,targets,m],[uiText.afterChange,proposed,{...m,inventory:null}]]){
  const pane=document.createElement('section'),title=document.createElement('strong');
  title.textContent=label;pane.append(title);
  const counts=new Map();
  let qty=0,misses=0,pending=0;
  for(const row of items){
   if(row.cat===UNASSIGNED){pending++;continue}
   const fit=slots(plan,row);
   for(const {item} of fit.output){
    if(!counts.has(item.id))counts.set(item.id,{item,n:0});
    counts.get(item.id).n++;qty++;
   }
   misses+=fit.misses;
  }
  for(const {item,n} of counts.values()){
   const line=document.createElement('span'),dot=document.createElement('i');
   dot.style.backgroundColor=item.color;
   line.append(dot,item.name+' × '+n);pane.append(line);
  }
  const status=document.createElement('small');
  status.textContent=[pending&&uiText.unassigned+' × '+pending,misses&&format(uiText.emptyLevelCount,misses),
   format(uiText.sampleUnits,qty)].filter(Boolean).join(' · ');
  pane.append(status);box.append(pane);
 }
}
export function displayCheck(read,locate,inspect,source,resumeQuote){
 const dlg=$('stock-check'),list=$('stock-list'),filter=$('issues-only');
 const back=$('stock-return'),next=$('stock-next');
 const search=$('stock-find'),pending=$('stock-pending'),unfit=$('stock-unfit'),alternate=$('stock-alternate');
 let tab='';
 let current,selected,preference,fromQuote=false,quoteScroll=0,reviewed;
 const make=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el};
 function products(m,missingCount){
  const button=$('stock-products'),panel=$('unshown'),tools=filter.closest('.stock-tools');
  const {absent,blocked,rotated,dormant}=m.inventory.audit;
  const caption=[blocked&&format(uiText.noFitCount,blocked),rotated&&format(uiText.rotationCount,rotated)].filter(Boolean).join(' · ')||uiText.noDepartment;
  button.hidden=!absent.length&&!dormant.length;
  function toggle(open){
   for(const [b,key] of [[pending,'pending'],[unfit,'unfit'],[alternate,'alternate']])b.setAttribute('aria-pressed',String(tab===key));
   list.hidden=tools.hidden=open;panel.hidden=!open;
   button.setAttribute('aria-expanded',String(open));
   button.textContent=open?uiText.returnCheck:absent.length?format(uiText.notDisplayed,absent.length):uiText.noDepartment;
   // 层位可由其他款补满，不能用“0 节需调整”表示所有商品都能摆下。
   $('stock-result').textContent=open&&absent.length?tab==='unfit'?format(uiText.noFitCount,blocked):tab==='alternate'?format(uiText.rotationCount,rotated):caption:blocked?
    format(uiText.stockLevels,m.info.count,m.inventory.misses):
    format(uiText.stockResult,m.info.count,missingCount);
   if(!open||panel.childElementCount)return;
   for(const {item:p,lines,fits,rack} of [...absent].sort((a,b)=>Number(a.fits)-Number(b.fits))){
    if(tab==='unfit'&&fits||tab==='alternate'&&!fits)continue;
    const row=make('details','');
    const title=p.name+' · \u2066'+[p.w,p.d,p.h].join(' × ')+' mm\u2069';
    const status=fits?uiText.replacedSKU:uiText.noFitSKU;
    row.classList.toggle('missing',!fits);
    row.append(make('summary',title+' — '+status),make('p',lines.join('\n')));
    if(rack){
     const go=make('button',uiText.locate);go.className='bare';
     go.onclick=()=>{selected=rack.id;back.hidden=false;dlg.close('locate');locate(rack)};
     const edit=make('button',uiText.productGroup);edit.className='action';
     edit.onclick=()=>{selected=rack.id;inspect(rack)};
     row.append(go,edit);
    }
    panel.append(row);
   }
   if(dormant.length&&tab==='products'){
    const row=make('details','');
    row.append(make('summary',uiText.noDepartment));
    for(const cat of dormant){
     const names=PRODUCTS.filter(p=>CATS[p.cat]===cat).map(p=>p.name);
     row.append(make('p',cat.name+' — '+names.join(' · ')));
    }
    panel.append(row);
   }
  }
  unfit.hidden=!blocked;alternate.hidden=!rotated;
  unfit.textContent=uiText.unfit+' · '+blocked;alternate.textContent=uiText.alternate+' · '+rotated;
  if(tab==='unfit'&&!blocked||tab==='alternate'&&!rotated||tab==='products'&&button.hidden)tab='';
  panel.replaceChildren();toggle(['unfit','alternate','products'].includes(tab));
  button.onclick=()=>switchTab(panel.hidden?'products':'');
 }
 function switchTab(key){
  tab=tab===key?'':key;search.value='';selected=null;draw();
 }
 pending.onclick=()=>switchTab('pending');
 unfit.onclick=()=>switchTab('unfit');
 alternate.onclick=()=>switchTab('alternate');
 search.oninput=()=>{tab='';selected=null;draw()};
 search.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)list.querySelector('section .bare')?.click()};
 function sync(){
  if(current===source()&&read().info.count)return;
  current=source();selected=preference=null;search.value='';tab='';
  back.hidden=true;fromQuote=false;quoteScroll=0;
 }
 function draw(){
  const m=read(),units=m.units.filter(r=>r.type!=='counter');
  reviewed=m;
  const missing=new Set(m.inventory.shortages.map(s=>s.rack.id));
  for(const r of units)if(r.cat===UNASSIGNED)missing.add(r.id);
  const awaiting=units.filter(r=>r.cat===UNASSIGNED).length;
  if(!awaiting&&tab==='pending')tab='';
  pending.hidden=!awaiting;pending.textContent=uiText.unassigned+' · '+awaiting;
  const query=rackQuery(search.value),index=rackIndex(query);
  filter.disabled=!missing.size;filter.checked=!query&&!!missing.size&&(tab==='pending'||(preference??true));
  next.hidden=missing.size<2||!!query||tab==='pending';
  products(m,missing.size);
  const rows=units.map((r,i)=>({r,i})).filter(({r,i})=>query?i===index:tab==='pending'?r.cat===UNASSIGNED:!filter.checked||missing.has(r.id));
  search.setAttribute('aria-invalid',String(!!query&&!rows.length));
  if(query)$('stock-result').textContent=rows.length?'#'+(index+1)+' / '+units.length:format(uiText.invalidRack,units.length);
  if(tab==='pending')$('stock-result').textContent=uiText.pendingDisplay;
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
 filter.onchange=()=>{preference=filter.checked;search.value='';tab='';draw()};
 $('check-stock').onclick=()=>{if(back.hidden){tab='';search.value=''}open(!back.hidden&&fromQuote)};
 $('quote-stock').onclick=()=>{
  tab='';search.value='';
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
