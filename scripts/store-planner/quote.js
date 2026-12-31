import {uiText,format} from './uiText.js';
import {themes,departments,names,products} from './quote-terms.mjs';
import {FIXTURES} from './fixtures.js';
import {base,stock,UNASSIGNED} from './models.js';
import {renderBill} from './bill-view.js';
import {checkoutReserve} from './plan.js';
import {drawingType,endList,drawingBasis} from './drawn-layout.js';
import {rackKind,rackCode} from './rack-label.js';

// 方案型号使用模型库的稳定标识；不冒充采购商的 SKU。按实际渲染尺寸合并同款。
const types=[...FIXTURES.map(f=>f.id),'wall','island','beauty','toys','cad_wall','cad_mixed_wall','cad_island','cad_mixed_island','cad_acrylic','cad_table','cad_stationery','cad_color','cad_round'];
export function fixtureLine(r){
 const id=rackKind(r),dims=[r.w,r.d,r.size].map(x=>Math.round(x*1000));
 return {id,name:r.drawing?uiText[names[id]]:base(id).name,code:rackCode(id),dims};
}
export function bill(m){
 const list=new Map();
 for(const r of m.units){
  if(r.type==='counter')continue;
  const item=fixtureLine(r),key=[item.id,...item.dims,r.estimated,r.tiers].join('-');
  if(!list.has(key))list.set(key,{...item,qty:0,rack:r});
  list.get(key).qty++;
 }
 return Array.from(list.values()).sort((a,b)=>types.indexOf(a.id)-types.indexOf(b.id));
}


const label=(k,...args)=>[k,...args];
// 十语均给买家保留至少 200 字的空间。不会截掉一行中的数量、尺寸或改摆说明。
const budgets=typeof __QUOTE_LENGTHS__==='undefined'?null:__QUOTE_LENGTHS__;
function over(a,b=[]){
 if(a.length+b.length>240)return true;
 if(!budgets)return render(a).length+render(b).length>1300;
 const lengths=budgets.rackTotal.map(()=>0);
 let literals=0;
 for(const part of [...a,...b]){
  if(!Array.isArray(part)){literals+=part.length;continue}
  const sizes=budgets[part[0]];
  for(let i=0;i<lengths.length;i++)lengths[i]+=sizes[i];
  literals+=part.slice(1).join('').length;
 }
 return literals+Math.max(...lengths)>1300;
}
function render(parts){
 return parts.map(part=>Array.isArray(part)?format(uiText[part[0]],...part.slice(1)):part).join('');
}
function options(m,id){
 const model=stock(m.config.custom,id),spec=[];
 if(model.levels)spec.push(label('levelCount',model.levels));
 else if(model.decks)spec.push(model.key==='hook'?label('hookInfo'):label('deckCount',model.decks.length));
 if(model.levels||m.config.custom?.[id]){
  if(spec.length)spec.push(' · ');
  spec.push(label('color'),' '+model.color+' · ',label('accent'),' '+model.accent);
 }
 return spec;
}
function assignments(m){
 // 柜号与陈列检查一致；先列专台，连续同类调整压成号段。
 const rows=m.units.filter(r=>r.type!=='counter'),lines=[];
 for(let i=0;i<rows.length;i++){
  const r=rows[i];
  if(!r.manual||!r.drawing)continue;
  const id=drawingType(r),start=i+1;
  while(rows[i+1]?.manual&&rows[i+1].drawing&&drawingType(rows[i+1])===id&&rows[i+1].cat===r.cat)i++;
  lines.push({special:!!r.use,n:i+2-start,parts:['\n#'+start+(start===i+1?'':'–'+(i+1))+' ',
   label(names[id]),' → ',label(departments[r.cat])]});
 }
 return lines.sort((a,b)=>Number(b.special)-Number(a.special));
}
function summary(m,items,only=false,attach=false,edition,advice=false,racksLabel="racksOnly"){
 const n=m.info.count;
 const title=[label(n?'shopDesign':'manualPlan'),' · '+m.area+' m²'];
 const amount=[n?label('rackTotal',n):label('manualQty')];
 const parts=[...title,'\n',label('exportEdition'),': '+edition,'\n',label('theme'),': ',label(themes[m.config.theme]),'\n',label('style'),': ',label(m.config.style==='warm'?'wood':'modern'),
  '\n',label('spacing'),': '+m.config.spacing.toFixed(2)+' m'];
 // 询价只发送所选分区，不发送图形、原文件名、客户文字或其它分区。
 if(m.customRoom)parts.push('\n',label('roomHint',m.box.w.toFixed(2),m.box.d.toFixed(2),m.door.width.toFixed(2)),
  ' · ',label(m.door.t>.501?'frontLeft':m.door.t<.499?'frontRight':'frontMiddle'));
 else if(m.assumedRoom)parts.push('\n',label('assumedRoom',m.box.w.toFixed(2),m.box.d.toFixed(2)));
 if(m.part){
  parts.push('\n',label('cadSection',m.part,m.parts));
  if(m.role)parts.push(' · ',label(m.role));
  parts.push(' · ',label(drawingBasis(m)));
  if(!m.door.landing){
   parts.push('\n',label(m.entryConfirmed?'entryChecked':'entryProposed',m.door.width.toFixed(2)));
   const swing=m.openings[0].swing;
   if(swing)parts.push(' · ',label('swingDepth',swing.d.toFixed(2)));
  }
  if(m.roomHeight){
   const h=m.roomHeight.toFixed(2);
   if(m.heightConfirmed)parts.push('\n',label('clearHeight'),': '+h+' m');
   else parts.push('\n',label('paperHeight',h));
  }
  if(m.unconfirmed)parts.push('\n',label('candidateCount',m.unconfirmed));
  if(m.excludedCount)parts.push('\n',label('excludedCount',m.excludedCount));
  if(m.outlineChanged)parts.push(' · ',label('boundaryEdited'));
  if(m.area!==m.paperArea)parts.push('\n',label('insideEstimate',m.paperArea));
  if(m.sales)parts.push('\n',label('salesReported',m.sales));
  if(m.drawn){
   parts.push('\n',label('cadCounts',m.review.rows,m.review.ends),' · ',label(m.entryConfirmed?'cadChecked':'cadQuote'));
   if(m.review.bad.size)parts.push('\n',label('cadConflict',m.review.bad.size));
   if(m.loose)parts.push('\n',label('cadLoose',m.loose));
   if(m.skipped)parts.push('\n',label('cadMissed',m.skipped));
  }
 }
 const totals=departments.map(()=>0);
 for(const row of m.units)if(row.type!=='counter')totals[row.cat]++;
 if(m.facing)parts.push('\n',m.facing.d<m.config.spacing-1e-5?
  label('tightAisle',m.facing.d.toFixed(3),m.config.spacing.toFixed(2)):label('minFacing',m.facing.d.toFixed(3)));
 if(m.radial)parts.push('\n',m.radial.d<m.config.spacing-1e-5?
  label('roundTight',m.radial.d.toFixed(3),m.config.spacing.toFixed(2)):label('roundGap',m.radial.d.toFixed(3)));
 if(!n)parts.push('\n',label('manualNote'));
 if(m.cashTight)parts.push('\n',label('cashTight',m.checkout.d.toFixed(3),checkoutReserve.toFixed(2)));
 if(n)parts.push('\n',label(only?racksLabel:advice?'stockAdvice':'stockScope'));
 if(!only&&m.inventory?.misses)parts.push('\n',label('noStock',m.inventory.misses));
 if(!only&&m.inventory?.ends)parts.push(' · ',label('endOnly',m.inventory.ends));
 if(!only&&m.inventory?.audit?.blocked)parts.push('\n',label('noFitCount',m.inventory.audit.blocked));
 parts.push('\n',label('plannedQty'),': ',...amount,'\n',label('wallUnits'),': '+m.info.wall+' · ',label('fixtureUnits'),': '+m.info.island+' · ',label('checkout'),': '+(m.pendingTill?0:m.info.cash));
 const till=m.units.find(r=>r.id==='cad-checkout');
 if(till)parts.push(' · ',label(till.reserved?'reserveTill':'orderTill'),' ('+till.w.toFixed(2)+' × '+till.d.toFixed(2)+' m)');
 const detail=[],compact=[];
 let estimates=false;
 for(const item of items){
  const {id,code,dims,qty,rack}=item;
  const spec=rack.drawing?(rack.estimated?[label('heightEstimate')]:[]):options(m,id);
  if(rack.mount){
   if(spec.length)spec.push(' · ');
   spec.push(label('mixedEstimate',rack.levels,rack.mount.count));
  }else if(rack.drawing&&rack.fixture==='real_hook')spec.push(label('hookInfo'));
  if(rack.drawing==='table'&&!rack.fixture){
   if(spec.length)spec.push(' · ');
   spec.push(label(rack.tiers?'tierMeasure':'tierGuess'));
   if(rack.tiers)spec.push(' '+rack.tiers.map(pair=>pair.map(v=>Math.round(v*1000)).join('×')).join(' / ')+' mm');
  }
  item.spec=render(spec);
  detail.push('\n',label(names[id]),' · '+(rack.drawing&&!rack.fixture?'':code+' ')+'('+dims.join(' × ')+' mm) × '+qty);
  if(spec.length)detail.push(' · ',...spec);
  if(rack.drawing){
   estimates ||= !!rack.estimated;
   compact.push('\n',label(names[id]),' '+(rack.fixture?code+' ':'')+dims.join('×')+' mm'+(rack.estimated?'*':'')+' × '+qty);
  }
 }
 if(estimates)compact.push('\n* ',label('heightEstimate'));
 for(const {size,basis,qty} of endList(m)){
  const line=['\n',label('endAccessory'),' · '+size+' × '+qty+' · ',label(basis)];
  detail.push(...line);compact.push(...line);
 }
 const itemStart=parts.length;
 if(n&&!only)parts.push('\n',label(m.drawn?'suggestedStock':'departments'),': ');
 let first=true;
 totals.forEach((count,i)=>{
  if(!count||only)return;
  if(!first)parts.push(' · ');
  first=false;parts.push(label(departments[i]),' × ',label(count===1?'departmentCountOne':'departmentCount',count));
 });
 if(!only&&m.config.packing)for(const [id,pack] of Object.entries(m.config.packing)){
  if(!m.inventory?.counts.has(id))continue;
  const info=['\n',label(products[id]||id),' · ',label(pack.mode==='hang'?'hangMode':'bothMode'),
   ' '+[pack.w,pack.d,pack.h].join('×')+' mm · ',label('hungSku',pack.hole)];
  if(!over(parts,info))parts.push(...info);
 }
 // 在同一备注框内整行保留型号；超长非标清单改用明确标记的分类汇总。
 // 不能把截断后的商品数量冒充全量，也不能使超长消息卡在交接页。
 const edits=m.drawn&&!only?assignments(m):[];
 const changes=edits.flatMap(line=>line.parts);
 // 同类估高说明只写一次；常规图纸先压缩分隔符，尽可能保住每一行尺寸。
 const listing=items.every(item=>item.rack.drawing)&&over(parts,[...detail,...changes])?compact:detail;
 if(over(parts,[...listing,...changes])){
  const counts=new Map();
  for(const item of items)counts.set(item.id,(counts.get(item.id)||0)+item.qty);
  parts.push('\n',label('cadDetailed',items.length));
  for(const [id,qty] of counts)parts.push('\n',label(names[id]),' × '+qty);
 }else parts.splice(itemStart,0,...listing);
 if(edits.length){
  let pending=edits.reduce((n,line)=>n+line.n,0);
  const map=[];
  for(const line of edits){
   const remaining=pending-line.n;
   const tail=remaining?['\n',label('omittedChanges',remaining)]:[];
   if(over(parts,[...map,...line.parts,...tail]))break;
   map.push(...line.parts);pending=remaining;
  }
  if(pending)map.push('\n',label('omittedChanges',pending));
  parts.splice(itemStart,0,...map);
 }
 // 仅携带已确认文字。每款商品整行附加，不截断尺寸或原货架清单。
 let included=0;
 if(attach&&!only){
  for(const {item:p,fits,depth,height} of m.inventory.audit.absent){
   if(fits)continue;
   const line=['\n',label(products[p.id]||p.id),' · '+[p.w,p.d,p.h].join(' × ')+' mm — '];
   if(depth)line.push(label('depthShort',depth));
   if(depth&&height)line.push(' / ');
   if(height)line.push(label('heightShort',height));
   if(!depth&&!height)line.push(label('checkSpace'));
   if(over(parts,line))break;
   parts.push(...line);included++;
  }
 }
 return {included,payload:{product:render(title),quantity:render(amount),note:render(parts),count:n,edition,attachFit:attach&&!only,
  tokens:{product:title,quantity:amount,note:parts}}};
}

// 仅在买家确认后使用同源、一次性的标签页通道。地址、持久存储和消息均不含图纸或文件名。
export function setupQuote(read,graphics,source,saveScope,version,revision,picker){
 const $=id=>document.getElementById(id),dialog=$('quote-review'),note=$('quote-summary'),msg=$('handoff-status');
 const manual=$('quote-manual'),next=$('quote-next');
 const attach=$('attach-fit'),partial=$('fit-limit');
 const goods=$('include-goods');
 let updateIntent;
 $('quote-picks').addEventListener('intentchange',()=>{if(dialog.open)updateIntent?.()});
 // 小屏软键盘压缩高度时，让摘要随选品区滚动，保留报价与隐私提示。
 const short=matchMedia('(max-width:519px) and (max-height:600px)');
 const scroller=dialog.querySelector('.list-scroll');
 const wide=matchMedia('(min-width:940px) and (min-height:580px), (pointer: coarse) and (min-width: 640px) and (max-width: 1024px) and (min-height: 540px) and (min-aspect-ratio: 3/4) and (max-aspect-ratio: 4/3) and (min-height:580px), (horizontal-viewport-segments: 2) and (min-height:580px), (vertical-viewport-segments: 2) and (min-width:580px) and (min-height:580px)');
 function keepFieldVisible(){
  const field=document.activeElement;
  if(!dialog.open||!dialog.contains(field)||!field.matches('input,.pick-alert .warn,.cart-product,.cart-remove'))return;
  const pane=getComputedStyle(scroller).overflowY==='visible'?dialog:
   field.closest('.list-scroll,#cart-body')||field.closest('#quote-scope');
  if(!pane||!field.getClientRects().length)return;
  const target=field.type==='radio'?field.closest('label'):field;
  const box=pane.getBoundingClientRect(),r=target.getBoundingClientRect();
  if(r.top<box.top+4||r.bottom>box.bottom-4)pane.scrollTop+=(r.top+r.bottom-box.top-box.bottom)/2;
 }
 function recoverFocus(field){
  if(!dialog.open)return;
  if(field?.isConnected&&field.getClientRects().length&&document.activeElement===document.body)field.focus({preventScroll:true});
  requestAnimationFrame(keepFieldVisible);
 }
 function placeCart(){
  const side=wide.matches&&!$('quote-options').hidden;
  if(!side&&dialog.open)picker.transferQuantity();
  const focus=document.activeElement;
  dialog.classList.toggle('quote-wide',side);
  $('quote-cart').hidden=!side;
  const preview=$('pick-preview'),feedback=$('pick-feedback');
  if(side)$('cart-body').append(preview,feedback);
  else $('quote-breakdown').before(preview,feedback);
  if(dialog.open){expand();recoverFocus(preview.contains(focus)?focus:null)}
 }
 wide.addEventListener('change',placeCart);
 function placeScope(){
  const scope=$('quote-scope'),focus=document.activeElement;
  if(short.matches)scroller.prepend(scope);
  else scroller.before(scope);
  recoverFocus(scope.contains(focus)?focus:null);
  if(dialog.open&&scroller.contains(document.activeElement))document.activeElement.scrollIntoView({block:'center',behavior:'instant'});
 }
 short.addEventListener('change',placeScope);
 placeScope();
 $('read-quote').onclick=()=>{
  const text=$('reading-content');
  text.textContent=note.value+picker.text();
  $('quote-reading').showModal();
  text.scrollTop=0;text.focus({preventScroll:true});
 };
 function expand(){
  if(!dialog.open)return;
  note.style.height='1px';
  note.style.height=(note.scrollHeight+3)+'px';
 }
 let measuredWidth=0;
 new ResizeObserver(([entry])=>{
  if(entry.contentRect.width!==measuredWidth){measuredWidth=entry.contentRect.width;expand()}
  keepFieldVisible();
 }).observe(scroller);
 window.addEventListener('resize',()=>{if(dialog.open)requestAnimationFrame(keepFieldVisible)});
 let data,channel,timer,invoker,returnOnFocus;
 // 成功交接后，新标签页的首次输入不能被原生 dialog.close() 的焦点恢复抢走。
 // 只暂时排除原入口；主动取消、Esc 和交接失败仍由浏览器处理。
 function finishHandoff(){
  const target=invoker;
  if(!target?.isConnected||target.inert){dialog.close();return}
  target.inert=true;
  try{
   if(dialog.contains(document.activeElement))document.activeElement.blur();
   dialog.close();
  }finally{target.inert=false}
  if(document.hidden||!document.hasFocus())returnOnFocus=target;
 }
 window.addEventListener('focus',()=>{
  const target=returnOnFocus;
  returnOnFocus=null;
  if(target?.isConnected&&document.activeElement===document.body&&!dialog.open)target.focus({preventScroll:true});
 });
 function retry(){
  stop();
  manual.hidden=false;msg.textContent=uiText.quoteRetry;
  if(dialog.open)manual.scrollIntoView({block:'nearest'});
 }
 function stop(){
  picker.lock(false);
  clearTimeout(timer);channel?.close();channel=null;next.disabled=false;manual.hidden=true;goods.disabled=$('only-racks').disabled=attach.disabled=false;
 }
 function open(event,restore=false,scroll=0,target=null){
  event?.preventDefault();
  const model=read();if(!model)return;
  revision.checkTime();
  const list=dialog.querySelector('.list-scroll');
  const design=source();
  $('details').close();
  // 先结束上次交接，避免延迟送达的 close 或回执清空刚重开的方案。
  const items=bill(model);
  stop();msg.textContent='';
  const only=$('only-racks'),warning=$('quote-stock');
  $('quote-options').hidden=!model.info.count;
  $('cart-fixtures').textContent=String(model.info.count);
  $('cart-body').scrollTop=0;
  placeCart();
  $('review-scope').hidden=!model.info.count||!design.reviewScope;
  only.checked=!!model.info.count&&design.onlyRacks===true;
  goods.checked=!only.checked;
  attach.checked=design.attachFit===true;
  let rows=[];
  try{if(model.info.count)rows=revision.stock()}catch{msg.textContent=uiText.mismatchCount}
  picker.start(rows,version(),revision.selection());
  if(!restore&&wide.matches)$('quote-picks').open=true;
  const refresh=(scope=true)=>{
   if(scope)picker.scope(only.checked);
   const advice=picker.advice();
   const edit=revision.selection();
   const racksLabel=edit?.separateGoods===true&&edit.edition===version()?'racksExtra':'racksOnly';
   $('racks-label').textContent=uiText[racksLabel];
   $('scope-label').textContent=advice?uiText.stockAdvice:uiText.stockScope;
   $('quote-privacy').textContent=revision.active()?uiText.revisePrivacy:rows.length&&!only.checked?uiText.pickPrivacy:uiText.quotePrivacy;
   const {misses,ends,audit}=model.inventory;
   const pending=model.units.filter(r=>r.type!=='counter'&&r.cat===UNASSIGNED).length;
   warning.hidden=!misses&&!audit.blocked&&!pending;
   warning.classList.toggle('local',only.checked);
   warning.textContent=warning.hidden?'':only.checked?uiText.localStock:
    [pending&&uiText.unassigned+' × '+pending+' · '+uiText.pendingDisplay,misses&&format(uiText.noStock,misses),ends&&format(uiText.endOnly,ends),
     audit.blocked&&format(uiText.noFitCount,audit.blocked),uiText.stockCheck].filter(Boolean).join(' · ');
   attach.closest('label').hidden=only.checked||!audit.blocked;
   if(only.checked||!audit.blocked)attach.checked=false;
   const {payload,included}=summary(model,items,only.checked,attach.checked,version(),advice,racksLabel);
   partial.hidden=!attach.checked||included===audit.blocked;
   partial.textContent=partial.hidden?'':format(uiText.fitLimit,included,audit.blocked);
   data=payload;note.value=data.note;msg.textContent=model.info.count&&!rows.length&&model.inventory.counts.size?uiText.mismatchCount:'';
   next.textContent=!model.info.count?uiText.quoteGo:only.checked?uiText.racksCta:advice?uiText.adviceCta:uiText.goodsCta;
   next.setAttribute('aria-label',uiText.quoteGo+(model.info.count?' · '+(only.checked?uiText[racksLabel]:advice?uiText.stockAdvice:uiText.stockScope):''));
   if(revision.active()){
    next.textContent=uiText.updateDesign;
    next.setAttribute('aria-label',uiText.updateDesign);
   }else if(revision.expired()){
    next.textContent=uiText.editRestart;
    next.setAttribute('aria-label',uiText.editRestart);
   }
   expand();
  };
  updateIntent=()=>refresh(false);
  attach.onchange=()=>{
   refresh();design.attachFit=attach.checked;saveScope();
  };
  goods.onchange=only.onchange=()=>{
   design.reviewScope=false;$('review-scope').hidden=true;
   design.onlyRacks=only.checked;
   refresh();
   design.attachFit=attach.checked;
   saveScope();
  };
  refresh();
  $('quote-title').textContent=model.info.count?uiText.quotePreview:uiText.manualPlan;
  const facts=$('cart-facts');
  const estimated=items.reduce((a,item)=>a+(item.rack.estimated?item.qty:0),0);
  facts.replaceChildren();
  const lines=[
   [uiText.wallUnits,model.info.wall],[uiText.fixtureUnits,model.info.island],
   model.info.cash&&[model.pendingTill?uiText.reserveTill:uiText.checkout,model.info.cash],
   model.facing&&[uiText.storeClearance,model.facing.d.toFixed(3)+' m'],
   model.checkout&&[uiText.checkout+' · '+uiText.localGap,model.checkout.d.toFixed(3)+' m'],
   estimated&&[uiText.heightEstimate,format(estimated===1?uiText.departmentCountOne:uiText.departmentCount,estimated)],
   model.roomHeight&&[model.heightConfirmed?uiText.clearHeight:uiText.paperHeight.replace('{0}',model.roomHeight.toFixed(2)),model.heightConfirmed?model.roomHeight.toFixed(2)+' m':'']
  ];
  for(const [label,value] of lines.filter(Boolean)){
   const row=document.createElement('div'),key=document.createElement('span'),val=document.createElement('bdi');
   key.textContent=label;val.textContent=value;row.append(key,val);facts.append(row);
  }
  const overview=$('quote-overview');
  if(model.info.count){
   // 单独隔离面积与数量，避免阿语中 m² 和后面的货架数被当成同一个左向片段。
   const area=document.createElement('bdi');
   area.dir='ltr';area.textContent=model.area+' m²';
   const section=model.part&&(uiText[model.role]||format(uiText.cadSection,model.part,model.parts));
   overview.replaceChildren(...(section?[section+' · ']:[]),area,' · '+data.quantity);
   if(model.review?.bad.size){
    const warn=document.createElement('strong');
    warn.textContent=format(uiText.conflictCount,model.review.bad.size);
    overview.append(' · ',warn);
   }
  }else overview.textContent=uiText.manualNote;
  const review=$('quote-cad');
  review.hidden=!model.drawn;
  review.textContent=model.drawn?[model.entryConfirmed?uiText.cadChecked:uiText.cadQuote,model.review.bad.size&&format(uiText.cadConflict,model.review.bad.size)].filter(Boolean).join(' · '):'';
  renderBill($('quote-items'),model,items,graphics());
  for(const {size,basis,qty} of endList(model)){
   const row=document.createElement('li'),name=document.createElement('span');
   name.textContent=uiText.endAccessory+' · '+uiText[basis]+' · '+size+' × '+qty;
   name.style.gridColumn='1/-1';row.append(name);$('quote-items').append(row);
  }
  const breakdown=$('quote-breakdown');
  breakdown.hidden=!items.length;
  if(!restore)breakdown.open=false;
  $('quote-types').textContent=items.length?format(uiText.types,items.length):'';
  returnOnFocus=null;
  invoker=document.activeElement===document.body?null:document.activeElement;
  dialog.showModal();
  expand();
  if(restore)(warning.hidden?only:warning).focus({preventScroll:true});
  dialog.scrollTop=0;list.scrollTop=scroll;note.scrollTop=0;
  if(target){
   if(only.checked){
    if(!confirm(uiText.pickScope))return;
    goods.click();
   }
   picker.focusRack(target);
  }
 }
 for(const button of [$('quote-preview-cta'),$('quote-plan'),$('quote-list'),$('quote-details'),document.querySelector('.planner-footer .main')])button.onclick=open;
 function reviewed(){
  if($('review-scope').hidden)return true;
  if(!confirm(uiText.confirmScope+'\n'+uiText.scope+': '+(goods.checked?$('scope-label').textContent:$('racks-label').textContent)))return false;
  const design=source();
  design.reviewScope=false;design.onlyRacks=$('only-racks').checked;
  $('review-scope').hidden=true;saveScope();
  return true;
 }
 $('quote-copy').onclick=async()=>{
  if(!picker.valid()||!reviewed())return;
  const picks=picker.text();
  try{await navigator.clipboard.writeText(note.value+picks);msg.textContent=uiText.quoteCopied}
  catch{
   if(picks||!note.getClientRects().length){
    $('read-quote').click();
    const range=document.createRange();range.selectNodeContents($('reading-content'));
    const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    msg.textContent=uiText.copyManually;return;
   }
   note.focus();note.select();
   let copied=false;
   try{copied=!!document.execCommand?.('copy')}catch{}
   msg.textContent=copied?uiText.quoteCopied:uiText.copyManually;
  }
 };
 next.onclick=()=>{
  const updating=revision.active();
  revision.checkTime();
  if(updating&&revision.expired()){msg.textContent=uiText.editExpired;return}
  const model=read();if(!model)return;
  if(model.review?.bad.size&&!confirm(uiText.cadConfirm))return;
  if(!picker.valid()||!reviewed())return;
  data={...data,picks:picker.value()};
  if(revision.active()){
   picker.lock(true);
   const confirmed=data,active=()=>dialog.open&&data===confirmed;
   next.disabled=goods.disabled=$('only-racks').disabled=attach.disabled=true;
   revision.update(confirmed,manual.href,active).then(ok=>{
    if(!ok&&active()){stop();revision.checkTime();msg.textContent=revision.expired()?uiText.editExpired:uiText.cannotEdit}
   });
   return;
  }
  revision.prepare();
  stop();msg.textContent='';next.disabled=true;goods.disabled=$('only-racks').disabled=attach.disabled=true;
  picker.lock(true);
  // 确认时固定本次摘要；超时必须先关通道，迟到的标签页不得读取下一次编辑。
  const confirmed={...data,canEdit:revision.enabled(),expires:Date.now()+9000};
  try{
   const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   const link=new BroadcastChannel('jabbar-plan-'+id);
   channel=link;
   link.onmessage=e=>{
    if(channel!==link||!dialog.open)return;
    if(e.data==='ready'){
     if(Date.now()>=confirmed.expires)return retry();
     link.postMessage(confirmed);
    }
    if(e.data==='received'||e.data==='declined'){
     stop();
     if(e.data==='received'){
      revision.keep(confirmed.edition);
      finishHandoff();
     }
     else retry();
    }
   };
   timer=setTimeout(()=>{if(channel===link)retry()},9000);
   window.open(manual.href+'#plan-'+id,'_blank','noopener,noreferrer');
  }catch{stop();retry()}
 };
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  stop();data=null;note.value='';
 });
 window.addEventListener('pagehide',stop);
 return (scroll,target)=>open(null,!target,scroll,target);
}
