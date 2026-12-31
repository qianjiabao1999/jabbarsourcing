import {MAX_RACKS} from './limits.js';
import {uiText as t,format} from './uiText.js';
import {products,productTerms} from './quote-terms.mjs';
import {rackQuery} from './rack-label.js';

const $=id=>document.getElementById('pick-'+id);
function make(tag,text,cls){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 if(cls)node.className=cls;
 return node;
}
// 只转换十进制数字。整串 NFKC 会将 10⁴、① 等误读成采购数量。
const qty=value=>value.trim().replace(/[０-９٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
const racksText=list=>list.length?list.map(n=>'#'+n).join(', '):t.pickAll;
// 只收合屏幕上连续的编号，传给询价单和校验长度时保留逐柜原文。
function rackRanges(numbers){
 const parts=[];
 for(let i=0;i<numbers.length;i++){
  const first=numbers[i];
  while(numbers[i+1]===numbers[i]+1)i++;
  const last=numbers[i];
  parts.push('#'+first+(first===last?'':(last===first+1?', #':'–#')+last));
 }
 return parts.join(', ');
}
function rackCaption(node,name,racks,waiting){
 const codes=make('bdi',waiting?t.pickWaiting:racks.length?rackRanges(racks):t.pickAll);
 if(racks.length)codes.dir='ltr';
 node.replaceChildren(name+' · ',codes);
}
const keyOf=id=>products[id]||id;
const validPick=v=>v&&productTerms.includes(v.key)&&typeof v.quantity==='string'&&
 Array.isArray(v.racks)&&v.racks.length<=MAX_RACKS&&
 v.racks.every((n,i)=>Number.isInteger(n)&&n>(v.racks[i-1]||0)&&n<=MAX_RACKS);
// 旧版把失效项排在有效选品之后，同一方案可能有九款选品及若干待复核项。
// 仅迁移带复核标志的旧记录；超出九款的部分绝不能自动进入询价。
function readBasket(record){
 if(!Array.isArray(record?.picks))return;
 const {picks,unmatched=[]}=record;
 if(!Array.isArray(unmatched)||picks.length+unmatched.length>productTerms.length)return;
 if(picks.length>9){
  if(record.needsReview!==true||record.unmatched!==undefined)return;
  return {...record,picks:picks.slice(0,9),unmatched:picks.slice(9)};
 }
 return {...record,unmatched};
}

// 只处理站内商品标识、正整数与柜号。不保存联系方式；只在用户确认时移交。
export function quotePicks(language){
 const panel=document.getElementById('quote-picks'),choices=$('options'),preview=$('preview'),feedback=$('feedback');
 const cart=id=>document.getElementById('cart-'+id);
 const search=$('search'),filter=$('selected');
 const normalized=s=>s.trim().normalize('NFKC').toLocaleLowerCase(language);
 function applyFilter(){
  const query=normalized(search.value),chosen=filter.getAttribute('aria-pressed')==='true';
  for(const item of options)item.wrap.hidden=chosen&&!item.check.checked||!item.query.includes(query);
  $('empty').hidden=options.some(x=>!x.wrap.hidden);
 }
 function reveal(){
  search.value='';
  filter.setAttribute('aria-pressed','false');
  applyFilter();
  panel.open=true;
 }
 search.oninput=applyFilter;
 filter.onclick=()=>{
  filter.setAttribute('aria-pressed',String(filter.getAttribute('aria-pressed')!=='true'));applyFilter();
 };
 let selected=new Map(),options=[],limit=9,only=false,needsReview=false,edition,retained;
 let intent=null;
 // 换语仅续接同一标签、同一版的公开商品编号、柜号与数字。领取后立即移除。
 const marker='jabbar.planner.picksOnce';
 let carried,unmatched=[];
 try{
  const record=JSON.parse(sessionStorage.getItem(marker));
  sessionStorage.removeItem(marker);
  const age=Date.now()-record?.time;
  if(record?.next===language&&age>=0&&age<90000)carried=readBasket(record);
 }catch{}
 // 本标签页的短时购物篮。只按可信的本机方案版号和询价回改会话续接，绝不写入工程。
 const cartKey='jabbar.planner.cart.v1';
 const forget=()=>{try{sessionStorage.removeItem(cartKey)}catch{}};
 let context;
 function resume(read,seed){
  context=read;
  const {tag,enabled,edit}=read();
  // 切语途中若丢失草稿或退出了询价回改，已领取的一次性记录也不得跨方案沿用。
  if(!enabled||!tag){carried=null;return forget()}
  if(carried?.edition===tag&&carried.edit===edit)return;
  carried=null;
  try{
   const stored=JSON.parse(sessionStorage.getItem(cartKey)),age=Date.now()-stored?.time;
   if(stored?.edition===tag&&stored.edit===edit&&age>=0&&age<30*60000)carried=readBasket(stored);
   if(!carried)forget();
  }catch{forget()}
  // 在首次改图之前就关联同版回改选品，以便提示和撤销；不能在其他方案里重新播种。
  if(!carried&&edit&&seed?.edition===tag&&Array.isArray(seed.picks)&&seed.picks.length){
   carried={edition:tag,picks:seed.picks.slice(0,9).filter(validPick),unmatched:[]};
  }
 }
 let attempt=0;
 function remember(fromPicker=false){
  const current=context?.();
  const warning=$('unsaved'),ticket=++attempt;
  warning.hidden=!!(current?.enabled&&current.tag);
  if(!warning.hidden)return;
  const savedBasket=snapshot(current.tag);
  const count=savedBasket.picks.length+savedBasket.unmatched.length;
  if(!count&&!current.edit)return forget();
  const record={...savedBasket,edit:current.edit};
  try{sessionStorage.setItem(cartKey,JSON.stringify(record))}catch{forget();warning.hidden=false;return}
  // 启动示例在首次选品时才保存可恢复的方案版号。商品和采购量仍只在当前标签暂存。
  if(fromPicker&&count&&!current.saved)current.ensureSaved().then(saved=>{
   if(ticket===attempt)warning.hidden=saved;
  });
 }
 function basket(){
  return carried||{picks:[...selected.values()],unmatched:unmatched.filter(v=>!selected.has(v.key))};
 }
 function pending(){
  const state=basket();
  return [...state.picks,...state.unmatched];
 }
 function snapshot(tag){
  // 刷新和切语共用相同的短时记录。只保存合法数字或未填状态，失效项单独提示。
  const state=basket();
  const copy=items=>items.filter(validPick).map(v=>{
   const n=qty(v.quantity);
   return {key:v.key,racks:v.racks.slice(),quantity:/^[1-9]\d{0,5}$/.test(n)?n:'',waiting:v.waiting===true};
  });
  return {edition:tag,time:Date.now(),picks:copy(state.picks),unmatched:copy(state.unmatched),
   needsReview:!!(needsReview||state.needsReview||state.unmatched.length||state.picks.length&&(edition||state.edition)!==tag)};
 }
 function carry(next,tag){
  if(!edition&&!carried)return true;
  try{sessionStorage.setItem(marker,JSON.stringify({next,...snapshot(tag),edit:context?.().edit}));return true}
  catch{return false}
 }
 function reset(){
  forget();
  carried=null;selected.clear();edition=null;needsReview=false;unmatched=[];
  choices.replaceChildren();options=[];panel.open=false;draw();
 }
 // 撤销快照与模型配对，仅在本页内存中存活；不写入工程、草稿或导出。
 function checkpoint(){
  const current=context?.();
  return current?{...snapshot(current.tag),edit:current.edit}:null;
 }
 function availableRecord(record){
  const age=Date.now()-record?.time;
  return record&&record.edit===context?.().edit&&age>=0&&age<30*60000?record:null;
 }
 function replacesPicks(record){
  const before=availableRecord(record),now=checkpoint();
  return pending().length&&(!before||JSON.stringify([before.picks,before.unmatched])!==JSON.stringify([now.picks,now.unmatched]));
 }
 function restore(record){
  reset();
  const current=context?.(),prior=availableRecord(record);
  if(!current)return;
  // 仅从撤销栈恢复相同布局。换店时即使处于旧询价回改也不再沿用原柜号。
  if(prior)carried={...prior,edition:current.tag};
  else if(current.edit)carried=snapshot(current.tag);
  remember();
 }
 function previewRow(x){
  const line=make('div',null,'cart-row'),name=make('button',null,'cart-product'),amount=make('bdi');
  name.type='button';
  name.onclick=()=>{
   reveal();
   if(x.value.waiting||racksText(x.value.racks).length>210)x.rackBox.open=true;
   const bad=x.feedbackFor(true),target=bad||x.input;
   target.focus({preventScroll:true});target.scrollIntoView({block:'center',behavior:'instant'});
   if(target===x.input)x.input.select();
  };
  const edit=make('input');
  edit.dataset.cartQuantity=x.check.dataset.pickProduct;
  edit.type='text';edit.inputMode='numeric';edit.autocomplete='off';edit.dir='ltr';
  edit.setAttribute('aria-label',t.cartEdit+' · '+x.name);
  edit.oninput=()=>{x.input.value=edit.value;x.input.oninput()};
  edit.onblur=()=>{if(x.check.checked){x.feedbackFor(true);edit.setAttribute('aria-invalid',x.input.getAttribute('aria-invalid'))}};
  const remove=make('button','×','cart-remove');
  remove.type='button';remove.title=t.cartRemove;
  remove.setAttribute('aria-label',t.cartRemove+' · '+x.name);
  remove.onclick=()=>{
   const after=line.nextElementSibling||line.previousElementSibling;
   x.check.click();
   (after?.querySelector('.cart-product')||panel.querySelector('summary')).focus();
  };
  line.append(name,amount,edit,remove);
  return {line,name,amount,edit};
 }
 function draw(){
  const active=only?[]:options.filter(x=>x.check.checked);
  applyFilter();
  $('count').textContent=format(t.pickCount,active.length);
  panel.hidden=only||!options.length;
  preview.hidden=!active.length;
  cart('count').textContent=$('count').textContent;
  const quantities=active.map(x=>qty(x.input.value));
  const complete=quantities.every(n=>/^[1-9]\d{0,5}$/.test(n));
  const subtotal=quantities.reduce((sum,n)=>sum+Number(n),0);
  cart('total').textContent=complete?String(subtotal):t.cartPending;
  const sticky=cart('sticky');
  sticky.hidden=only||!cart('fixtures').textContent||cart('fixtures').textContent==='0';
  sticky.classList.toggle('has-held',limit<9);
  const parts=active.length||limit<9?[$('count').textContent,format(t.newSubtotal,cart('total').textContent)]:[t.stockAdvice];
  if(limit<9)parts.push(retained?format(t.keepSubtotal,retained,complete?subtotal+retained:t.cartPending):t.updateOnly);
  sticky.textContent=parts.join(' · ');
  const advice=!active.length&&limit===9;
  if(intent!==advice){
   intent=advice;
   panel.dispatchEvent(new CustomEvent('intentchange'));
  }
  cart('empty').hidden=!!active.length;
  cart('empty').textContent=only?t.racksOnly:limit<9?t.updateOnly:t.adviceHelp;
  for(const item of options){
   item.check.disabled=item.locked||!item.check.checked&&active.length>=limit;
   item.panel.hidden=!item.check.checked;
  }
  // 两侧共享同一个值；只在所选款式改变时重排，防止逐字输入时丢失光标。
  const nodes=[];
  for(const x of active){
   const {line,name,amount,edit}=x.preview??=previewRow(x);
   rackCaption(name,x.name,x.value.racks,x.value.waiting);
   const conflict=x.value.waiting||racksText(x.value.racks).length>210||!/^[1-9]\d{0,5}$/.test(qty(x.input.value));
   line.classList.toggle('conflict',!!conflict);
   if(conflict)name.append(make('small',t.cartPending));
   amount.textContent=qty(x.input.value)||'—';
   if(edit.value!==x.input.value)edit.value=x.input.value;
   edit.setAttribute('aria-invalid',x.input.getAttribute('aria-invalid'));
   nodes.push(line);
  }
  if(preview.childElementCount!==nodes.length+2||nodes.some((node,i)=>preview.children[i+2]!==node)){
   preview.replaceChildren(make('small',t.pickReady),make('strong',t.pickQuantity),...nodes);
  }
  const notice=needsReview?reviewText():active.length>=limit?format(t.pickLimit,limit):'';
  feedback.hidden=only||!notice;
  feedback.textContent=notice;
  if(edition)remember(true);
 }
 function reviewText(){
  const lost=unmatched.filter(v=>!selected.has(v.key)).map(v=>t[v.key]+' · '+racksText(v.racks)+' · '+(qty(v.quantity)||'—'));
  return lost.length?format(t.pickLost,lost.join(' / '))+'\n'+t.pickReview:t.pickReview;
 }
 function entry(product,locked){
  const {item,racks}=product,key=keyOf(item.id);
  const wrap=make('section'),label=make('label',null,'pick-name'),check=make('input');
  check.type='checkbox';check.dataset.pickProduct=item.id;
  const value=selected.get(key)||{key,racks:[],quantity:''};
  check.checked=selected.has(key);
  label.append(check,make('span',item.name),make('small',locked?t.pickLocked:format(t.stockMatches,racks.size)));
  const box=make('div',null,'pick-fields'),amount=make('label',t.pickQuantity),input=make('input');
  input.type='text';input.inputMode='numeric';input.autocomplete='off';input.dir='ltr';
  input.value=value.quantity;input.dataset.pickQty=item.id;
  input.setAttribute('aria-label',item.name+' · '+t.pickQuantity);
  const alert=make('div',null,'pick-alert'),error=make('small',null,'warn'),undo=make('button',t.undo,'bare');
  undo.type='button';undo.hidden=true;undo.dataset.pickUndo=item.id;
  alert.append(error,undo);
  error.id='pick-error-'+item.id;error.hidden=true;error.setAttribute('role','status');
  error.tabIndex=-1;
  input.setAttribute('aria-describedby',error.id);
  amount.append(input);
  const rackBox=make('details'),head=make('summary'),buttons=make('div',null,'pick-locations');
  const all=make('button',t.pickAll,'bare');
  all.type='button';
  const filters=make('div',null,'pick-search'),find=make('input'),chosen=make('button',t.pickSelected,'bare');
  const none=make('small',t.pickNone);
  none.setAttribute('role','status');none.hidden=true;
  find.type='search';find.inputMode='numeric';find.maxLength=7;find.autocomplete='off';
  find.setAttribute('aria-label',item.name+' · '+t.rackNumber);find.placeholder=t.rackNumber;
  chosen.type='button';chosen.setAttribute('aria-pressed','false');
  filters.append(find,chosen);
  function filterRacks(){
   const query=rackQuery(find.value),selectedOnly=chosen.getAttribute('aria-pressed')==='true';
   let count=0;
   for(const b of buttons.children){
    b.hidden=(selectedOnly&&!value.racks.includes(+b.dataset.rack))||!b.dataset.rack.startsWith(query);
    if(!b.hidden)count++;
   }
   none.hidden=!!count;
  }
  chosen.onclick=()=>{
   chosen.setAttribute('aria-pressed',String(chosen.getAttribute('aria-pressed')!=='true'));
   filterRacks();
  };
  find.oninput=filterRacks;
  find.onkeydown=e=>{
   if(e.key==='Enter'&&!e.isComposing){
    e.preventDefault();
    [...buttons.children].find(b=>!b.hidden&&b.dataset.rack===rackQuery(find.value))?.focus();
   }
  };
  let previous;
  const meter=make('small',null,'pick-meter');
  const change=(numbers,explicitAll=false)=>{
   previous={racks:value.racks,waiting:value.waiting};
   value.racks=numbers;
   value.waiting=!numbers.length&&!explicitAll;
   refreshRacks();feedbackFor(false);draw();
  };
  undo.onclick=()=>{
   if(!previous)return;
   Object.assign(value,previous);previous=null;
   refreshRacks();feedbackFor(false);draw();
   (error.hidden?head:error).focus();
  };
  const refreshRacks=()=>{
   const numbers=value.racks;
   const remaining=210-racksText(numbers).length;
   meter.textContent=numbers.length?format(remaining<0?t.pickOver:t.pickSpace,numbers.length,Math.abs(remaining)):'';
   meter.hidden=!numbers.length;
   head.replaceChildren(t.pickMore,numbers.length?'':' · '+(value.waiting?t.pickWaiting:t.pickAll),meter);
   if(numbers.length){
    const ranges=make('bdi',rackRanges(numbers));
    ranges.dir='ltr';head.append(ranges);
   }
   all.setAttribute('aria-pressed',String(!numbers.length&&!value.waiting));
   for(const button of buttons.children)button.setAttribute('aria-pressed',String(numbers.includes(+button.dataset.rack)));
   filterRacks();
  };
  all.onclick=()=>{chosen.setAttribute('aria-pressed','false');find.value='';change([],true)};
  rackBox.append(head,all,filters,buttons,none);
  rackBox.ontoggle=()=>{
   if(!rackBox.open||buttons.childElementCount)return;
   const frag=document.createDocumentFragment();
   for(const number of racks){
    const b=make('button','#'+number,'bare');
    b.type='button';b.dataset.rack=String(number);b.dir='ltr';
    b.onclick=()=>{
     change(value.racks.includes(number)?value.racks.filter(n=>n!==number):[...value.racks,number].sort((a,b)=>a-b));
    };
    frag.append(b);
   }
   buttons.append(frag);refreshRacks();
  };
  refreshRacks();
  box.append(amount,alert,rackBox);
  alert.hidden=true;
  wrap.append(label,box);
  choices.append(wrap);
  function feedbackFor(required){
   const n=qty(input.value),bad=!/^[1-9]\d{0,5}$/.test(n);
   const show=check.checked&&bad&&(required||!!n);
   const long=check.checked&&racksText(value.racks).length>210;
   const empty=check.checked&&value.waiting;
   input.setAttribute('aria-invalid',String(show));
   error.textContent=show?t.pickError:long?t.pickShorten:empty?t.pickChoose:'';
   error.hidden=!error.textContent;
   alert.hidden=error.hidden;
   undo.hidden=(!long&&!empty)||!previous;
   if(empty&&required)rackBox.open=true;
   if(long||empty)head.setAttribute('aria-describedby',error.id);
   else head.removeAttribute('aria-describedby');
   return !error.hidden?(show?input:error):null;
  }
  input.oninput=()=>{value.quantity=input.value;feedbackFor(false);draw()};
  input.onblur=()=>feedbackFor(true);
  check.onchange=()=>{
   if(check.checked&&selected.size<limit)selected.set(key,value);
   else{check.checked=false;selected.delete(key)}
   feedbackFor(false);draw();
  };
  feedbackFor(false);
  return {check,input,panel:box,value,name:item.name,feedbackFor,locked,wrap,racks,change,rackBox,
   query:normalized(item.name+' '+item.id+' '+key)};
 }
 // 收起右侧清单之前，把输入交还给同款商品，保留光标和选区，不触碰采购量。
 function transferQuantity(){
  const edit=document.activeElement;
  const row=options.find(x=>x.preview?.edit===edit&&x.check.checked);
  if(!row||only||preview.inert)return;
  const {selectionStart,selectionEnd,selectionDirection}=edit;
  if(row.wrap.hidden)reveal();
  else panel.open=true;
  row.input.focus({preventScroll:true});
  row.input.setSelectionRange(selectionStart,selectionEnd,selectionDirection);
 }
 function focusRack({id,number}){
  reveal();
  const row=options.find(x=>x.check.dataset.pickProduct===id&&x.racks.has(number));
  if(!row||row.check.disabled){
   feedback.textContent=!row?t.pickReview:row.locked?t.pickLocked:format(t.pickLimit,limit);
   feedback.hidden=false;
   feedback.tabIndex=-1;feedback.focus();feedback.scrollIntoView({block:'center'});
   return;
  }
  const {check,input,value}=row;
  const fresh=!check.checked;
  if(fresh)check.click();
  if(!value.racks.includes(number)){
   const add=value.racks.length>0;
   if(fresh||value.waiting||confirm(format(add?t.pickAdd:t.pickSwap,'#'+number))){
    row.change([...value.racks,number].sort((a,b)=>a-b));
   }
  }
  input.focus({preventScroll:true});
  input.scrollIntoView({block:'center',behavior:'instant'});
 }
 function start(rows,tag,seed){
  const initial=!edition;
  limit=Math.min(9,Math.max(0,Number.isInteger(seed?.limit)?seed.limit:9));
  retained=Number.isSafeInteger(seed?.retained)&&seed.retained>0&&seed.retained<=(9-limit)*999999?seed.retained:undefined;
  const state=basket();
  // 空选品的回改方案可能仅调整装修风格；有商品时才在下方核对版号和柜号。
  if(initial&&carried)needsReview=!!carried.needsReview;
  carried=null;
  unmatched=[];
  const available=new Map(rows.map(row=>[keyOf(row.item.id),row.racks]));
  if(state.picks.length&&(initial?state.edition:edition)!==tag)needsReview=true;
  selected=new Map();
  const seen=new Set(Array.isArray(seed?.locked)?seed.locked:[]);
  for(const v of [...state.picks,...state.unmatched]){
   const allowed=available.get(v?.key);
   if(!validPick(v)||seen.has(v.key)){needsReview=true;continue}
   seen.add(v.key);
   // 不把已失效的指定柜位悄悄扩大成全店。
   if(state.unmatched.includes(v)||selected.size>=limit||!allowed||!v.racks.every(n=>allowed.has(n))){needsReview=true;unmatched.push(v);continue}
   selected.set(v.key,{key:v.key,quantity:v.quantity,racks:v.racks.slice(),waiting:!v.racks.length&&v.waiting===true});
  }
  edition=tag;
  search.value='';filter.setAttribute('aria-pressed','false');
  if(initial)panel.open=false;
  choices.replaceChildren();
  $('help').textContent=format(t.pickHelp,limit);
  options=rows.map(row=>entry(row,Array.isArray(seed?.locked)&&seed.locked.includes(keyOf(row.item.id))));
  draw();
 }
 function valid(){
  if(only)return true;
  const bad=options.map(item=>item.feedbackFor(true)).find(Boolean);
  if(bad){
   reveal();
   bad.focus({preventScroll:true});
   (bad.closest('.pick-alert')||bad).scrollIntoView({block:'center',behavior:'instant'});
   return false;
  }
  if(needsReview){
   if(!confirm(reviewText()))return false;
   needsReview=false;unmatched=[];draw();
  }
  return true;
 }
 function value(){
  return only?[]:options.filter(item=>item.check.checked).map(({value:v})=>({
   key:v.key,quantity:qty(v.quantity),racks:v.racks.slice()
  }));
 }
 function text(){
  const lines=value().map(v=>t[v.key]+' · '+(selected.get(v.key)?.waiting?t.pickWaiting:racksText(v.racks))+' · '+t.pickQuantity+': '+(v.quantity||'—'));
  return lines.length?'\n\n'+lines.join('\n'):'';
 }
 return {start,advice:()=>!!intent,focusRack,transferQuantity,resume,remember,forget,scope(v){only=v;draw()},valid,value,text,pending,carry,reset,checkpoint,replacesPicks,restore,lock(v){panel.inert=preview.inert=v}};
}
