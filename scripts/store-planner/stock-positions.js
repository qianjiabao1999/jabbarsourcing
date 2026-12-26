import {icon} from './icons.js';
import {uiText as t,format} from './uiText.js';

// 分柜清单和层位明细都用同一份陈列结果，不能把不同层位的同款商品计成多柜。
export function onRack(row,product){
 const levels=[];
 let qty=0;
 for(const line of row.layers)if(line.item.id===product.item.id){
  qty+=line.qty;
  levels.push(line.hook?t.hookLine+' '+line.hook:line.level);
 }
 return {qty,levels};
}

export function stockPositions(pick){
 const $=id=>document.getElementById('number-'+id);
 const toggle=$('toggle'),pane=$('distribution'),canvas=$('map');
 const plan=pane.closest('.number-plan'),body=plan.closest('.number-body');
 const tools=plan.querySelectorAll('.number-toolbar>.icon');
 const percent=new Intl.NumberFormat(document.documentElement.lang,{style:'percent',maximumFractionDigits:1});
 const help=$('help').querySelector('span');
 let product,filtered,active;
 const buttons=new Map();
 // 屏幕旋转或软键盘改变高度时，内层清单和外层弹窗的可见范围都会变化。
 function align(){
  if(pane.hidden||!pane.clientHeight)return;
  const focus=document.activeElement;
  const target=pane.contains(focus)?focus:buttons.get(active);
  if(!target)return;
  pane.scrollTop+=target.getBoundingClientRect().top-pane.getBoundingClientRect().top-(pane.clientHeight-target.offsetHeight)/2;
  const edge=body.getBoundingClientRect(),r=target.getBoundingClientRect();
  if(r.top<edge.top)body.scrollTop+=r.top-edge.top-5;
  else if(r.bottom>edge.bottom)body.scrollTop+=r.bottom-edge.bottom+5;
 }
 const observer=new ResizeObserver(align);
 observer.observe(pane);observer.observe(body);
 function reveal(target){
  // 只移动弹窗内的内容，不滚动下方的设计页或唤起数字键盘。
  body.scrollTop=0;
  target.focus({preventScroll:true});
  // 横屏时外层可视高度可能还小于列表本身，须保证焦点行不被固定下载栏挡住。
  if(pane.contains(target)){
   const bottom=target.getBoundingClientRect().bottom;
   body.scrollTop=Math.max(0,bottom-body.getBoundingClientRect().bottom+6);
  }
 }
 function highlight(){
  if(pane.hidden)return;
  const current=buttons.get(active);
  for(const b of buttons.values()){
   b.tabIndex=b===(current||pane.firstElementChild)?0:-1;
   if(b===current)b.setAttribute('aria-current','true');
   else b.removeAttribute('aria-current');
  }
  if(current){
   const y=current.offsetTop;
   if(y<pane.scrollTop||y+current.offsetHeight>pane.scrollTop+pane.clientHeight)
    pane.scrollTop=y-(pane.clientHeight-current.offsetHeight)/2;
  }
 }
 function build(){
  const fragment=document.createDocumentFragment();
  for(const row of filtered){
   const {qty,levels}=onRack(row,product);
   const b=document.createElement('button');
   b.type='button';b.dataset.number=String(row.number);
   const n=document.createElement('bdi'),where=document.createElement('span'),q=document.createElement('bdi');
   const kind=document.createElement('small'),share=document.createElement('i');
   kind.textContent=row.fixture.name;
   share.textContent=percent.format(qty/product.qty);
   share.title=t.stockShare+' · '+qty+' / '+product.qty;
   share.style.setProperty('--share',(qty/product.qty*100)+'%');
   n.textContent='#'+row.number;
   where.textContent=t.stockLevel+' '+levels.join(' · ');
   q.textContent='× '+qty;
   b.title=format(t.showInPlan,n.textContent);
   b.append(n,kind,where,share,q,icon('right'));
   b.onclick=()=>{
    show(false);
    pick(row);
    reveal(canvas);
   };
   buttons.set(row,b);fragment.append(b);
  }
  pane.replaceChildren(fragment);
 }
 function show(open){
  const expanded=!!(open&&product);
  if(expanded&&!buttons.size)build();
  pane.hidden=!expanded;
  // 切换时保留画布的像素尺寸和缩放中心，不重置用户调整过的视角。
  canvas.inert=expanded;
  canvas.style.visibility=expanded?'hidden':'';
  for(const b of tools)b.hidden=expanded;
  $('sort').hidden=$('columns').hidden=!expanded;
  if(expanded)$('sort').disabled=filtered.length<2;
  $('whole').hidden=expanded||!canvas.classList.contains('magnified');
  toggle.setAttribute('aria-expanded',String(expanded));
  toggle.replaceChildren(icon(expanded?'map':'grid'),expanded?t.backToMap:t.byLocation);
  help.textContent=expanded?t.rackListHint:t.stockMapHint;
  highlight();
 }
 function set(next,rows){
  const keep=!pane.hidden&&next;
  product=next;filtered=rows;active=null;
  buttons.clear();pane.replaceChildren();
  $('product').hidden=!product;
  $('total').textContent=product?format(t.planSamples,product.qty):'';
  if(!pane.hidden)show(keep);
 }
 function select(row){
  active=row;
  highlight();
 }
 function display(open){
  show(open);
  reveal(pane.hidden?toggle:pane.querySelector('[tabindex="0"]'));
 }
 toggle.onclick=()=>display(pane.hidden);
 pane.onkeydown=e=>{
  const first=pane.firstElementChild,last=pane.lastElementChild;
  const b=e.target.closest('button');
  if(!b)return;
  if(e.key==='Escape'){
   e.preventDefault();e.stopPropagation();display(false);
   return;
  }
  let next;
  switch(e.key){
   case 'ArrowUp':next=b.previousElementSibling||last;break;
   case 'ArrowDown':next=b.nextElementSibling||first;break;
   case 'Home':next=first;break;
   case 'End':next=last;break;
   default:return;
  }
  e.preventDefault();
  b.tabIndex=-1;next.tabIndex=0;next.focus();
 };
 return {set,select,display,reveal};
}
