import {uiText as t,format} from './uiText.js';
import {products} from './quote-terms.mjs';

const $=id=>document.getElementById('pick-'+id);
function make(tag,text,cls){
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 if(cls)node.className=cls;
 return node;
}
const qty=value=>value.trim().normalize('NFKC').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
const racksText=list=>list.length?list.map(n=>'#'+n).join(', '):t.pickAll;
function rackCaption(node,name,racks){
 const codes=make('bdi',racksText(racks));
 if(racks.length)codes.dir='ltr';
 node.replaceChildren(name+' · ',codes);
}
const keyOf=id=>products[id]||id;

// 只处理站内商品标识、正整数与柜号。不保存联系方式；只在用户确认时移交。
export function quotePicks(language){
 const panel=document.getElementById('quote-picks'),choices=$('options'),preview=$('preview'),feedback=$('feedback');
 let selected=new Map(),options=[],limit=9,only=false,needsReview=false,edition;
 // 换语仅续接同一标签、同一版的公开商品编号、柜号与数字。领取后立即移除。
 const marker='jabbar.planner.picksOnce';
 let carried;
 try{
  const record=JSON.parse(sessionStorage.getItem(marker));
  sessionStorage.removeItem(marker);
  const age=Date.now()-record?.time;
  if(record?.next===language&&age>=0&&age<90000&&Array.isArray(record.picks))carried=record;
 }catch{}
 function pending(tag){
  if(!edition&&carried?.edition===tag)return carried.picks;
  if(edition!==tag)return [];
  return [...selected.values()].map(v=>({key:v.key,racks:v.racks,quantity:qty(v.quantity)}));
 }
 function carry(next,tag){
  const picks=pending(tag);
  if(!picks.length&&!edition)return;
  // 只带合法数字或未填状态；不把任意文本写进会话。
  for(const p of picks)if(!/^[1-9]\d{0,5}$/.test(p.quantity))p.quantity='';
  try{sessionStorage.setItem(marker,JSON.stringify({next,edition:tag,picks,time:Date.now(),needsReview}))}catch{}
 }
 function reset(){
  carried=null;selected.clear();edition=null;needsReview=false;
  choices.replaceChildren();options=[];panel.open=false;draw();
 }
 function draw(){
  const active=only?[]:options.filter(x=>x.check.checked);
  $('count').textContent=format(t.pickCount,active.length);
  panel.hidden=only||!options.length;
  preview.hidden=!active.length;
  preview.replaceChildren();
  for(const item of options){
   item.check.disabled=item.locked||!item.check.checked&&active.length>=limit;
   item.panel.hidden=!item.check.checked;
  }
  if(active.length)preview.append(make('small',t.pickReady),make('strong',t.pickQuantity));
  for(const x of active){
   const line=make('div');
   const name=make('span');
   rackCaption(name,x.name,x.value.racks);
   line.append(name,make('bdi',qty(x.input.value)||'—'));
   preview.append(line);
  }
  const notice=needsReview?t.pickReview:active.length>=limit?format(t.pickLimit,limit):'';
  feedback.hidden=only||!options.length||!notice;
  feedback.textContent=notice;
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
  const error=make('small',null,'warn');
  error.id='pick-error-'+item.id;error.hidden=true;error.setAttribute('role','status');
  input.setAttribute('aria-describedby',error.id);
  amount.append(input);
  const rackBox=make('details'),head=make('summary'),buttons=make('div',null,'pick-locations');
  const all=make('button',t.pickAll,'bare');
  all.type='button';
  const refreshRacks=()=>{
   const numbers=value.racks;
   rackCaption(head,t.pickMore,numbers);
   all.setAttribute('aria-pressed',String(!numbers.length));
   for(const button of buttons.children)button.setAttribute('aria-pressed',String(numbers.includes(+button.dataset.rack)));
  };
  all.onclick=()=>{value.racks=[];feedbackFor(false);refreshRacks();draw()};
  rackBox.append(head,all,buttons);
  rackBox.ontoggle=()=>{
   if(!rackBox.open||buttons.childElementCount)return;
   const frag=document.createDocumentFragment();
   for(const number of racks){
    const b=make('button','#'+number,'bare');
    b.type='button';b.dataset.rack=String(number);b.dir='ltr';
    b.onclick=()=>{
     value.racks=value.racks.includes(number)?value.racks.filter(n=>n!==number):[...value.racks,number].sort((a,b)=>a-b);
     refreshRacks();feedbackFor(false);draw();
    };
    frag.append(b);
   }
   buttons.append(frag);refreshRacks();
  };
  refreshRacks();
  box.append(amount,rackBox,error);
  wrap.append(label,box);
  choices.append(wrap);
  function feedbackFor(required){
   const n=qty(input.value),bad=!/^[1-9]\d{0,5}$/.test(n);
   const show=check.checked&&bad&&(required||!!n);
   const long=check.checked&&racksText(value.racks).length>210;
   input.setAttribute('aria-invalid',String(show));
   error.textContent=show?t.pickError:long?t.pickShorten:'';
   error.hidden=!error.textContent;
   if(long)head.setAttribute('aria-describedby',error.id);
   else head.removeAttribute('aria-describedby');
   return !error.hidden?(show?input:head):null;
  }
  input.oninput=()=>{value.quantity=input.value;feedbackFor(false);draw()};
  input.onblur=()=>feedbackFor(true);
  check.onchange=()=>{
   if(check.checked&&selected.size<limit)selected.set(key,value);
   else{check.checked=false;selected.delete(key)}
   feedbackFor(false);draw();
  };
  return {check,input,panel:box,value,name:item.name,feedbackFor,locked};
 }
 function start(rows,tag,seed){
  const initial=!edition;
  limit=Math.min(9,Math.max(0,Number.isInteger(seed?.limit)?seed.limit:9));
  if(initial&&carried?.edition===tag){
   seed={...seed,edition:tag,picks:carried.picks};
   needsReview=!!carried.needsReview;
  }
  carried=null;
  const records=initial&&Array.isArray(seed?.picks)?seed.picks:[...selected.values()];
  const available=new Map(rows.map(row=>[keyOf(row.item.id),row.racks]));
  if(records.length&&(initial?seed?.edition:edition)!==tag)needsReview=true;
  selected=new Map();
  for(const v of records){
   const allowed=available.get(v?.key);
   // 不把已失效的指定柜位悄悄扩大成全店。
   if(selected.size>=limit||!allowed||!Array.isArray(v.racks)||typeof v.quantity!=='string'||
      !v.racks.every(n=>allowed.has(n))){needsReview=true;continue}
   selected.set(v.key,{key:v.key,quantity:v.quantity,racks:v.racks.slice()});
  }
  edition=tag;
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
   panel.open=true;bad.focus();bad.scrollIntoView({block:'center'});
   return false;
  }
  if(needsReview){
   if(!confirm(t.pickReview))return false;
   needsReview=false;draw();
  }
  return true;
 }
 function value(){
  return only?[]:options.filter(item=>item.check.checked).map(({value:v})=>({
   key:v.key,quantity:qty(v.quantity),racks:v.racks.slice()
  }));
 }
 function text(){
  const lines=value().map(v=>t[v.key]+' · '+racksText(v.racks)+' · '+t.pickQuantity+': '+(v.quantity||'—'));
  return lines.length?'\n\n'+lines.join('\n'):'';
 }
 return {start,scope(v){only=v;draw()},valid,value,text,pending,carry,reset,lock(v){panel.inert=v}};
}
