import {uiText as t,format} from './uiText.js';
import {CATS,dist} from './plan.js';
import {rackIndex,rackQuery} from './rack-label.js';
import {fitView,flatBackground} from './draw.js';
import {planGestures,rackDistance} from './plan-view.js';
import {paintNumbers} from './stock-drawing.js';
import {icon} from './icons.js';
import {onRack,stockPositions} from './stock-positions.js';

const $=id=>document.getElementById('number-'+id);
const el=(tag,text)=>{
 const node=document.createElement(tag);node.textContent=text;return node;
};

// 仅浏览当前版本的柜号。查找、缩放、筛选均不改动原方案，也不缩减下载范围。
export function stockMap(locate,edit){
 const modal=document.getElementById('stock-map'),canvas=$('map'),g=canvas.getContext('2d');
 const filter=$('filter'),search=$('find'),info=$('info'),layers=$('layers');
 const view={zoom:1,pan:[0,0]};
 let list,active,filtered,visible,map,product,lastMatch;
 const positions=stockPositions(row=>choose(row));
 function paint(){
  if(!modal.open||!list)return;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  fitView(g,w,h);
  flatBackground(g,w,h);
  map=paintNumbers(g,list,w,h,{...view,active,filter:visible,byProduct:!!product});
  const counter=$('shown');
  counter.hidden=map.labels.length===filtered.length;
  if(!counter.hidden)counter.textContent=format(t.stockShown,map.labels.length,filtered.length);
  $('in').disabled=view.zoom>=10;
  $('out').disabled=view.zoom<=1;
 }
 function pick(p,touch){
  // 先匹配可见标签；留出更大的触屏命中区，但不把远处的点击算作选中。
  const label=map.labels.find(b=>Math.abs(b.x-p[0])<=b.w/2&&Math.abs(b.y-p[1])<=b.h/2);
  if(label){choose(label.row);return}
  const point=map.from(p);
  let row,min=touch?14:7,best=Infinity;
  for(const candidate of filtered){
   const d=rackDistance(candidate.rack,point,map.s);
   const center=dist(point,candidate.rack.c);
   if(d<min||d===min&&center<best){min=d;best=center;row=candidate}
  }
  // 筛选时，点中其他柜体不能因靠近匹配柜就误跳过去。
  if(min>0&&filter.value&&list.rows.some(r=>!visible.has(r.number)&&rackDistance(r.rack,point,map.s)===0))return;
  if(row)choose(row);
 }
 const {center,adjust}=planGestures(canvas,view,paint,pick);
 function reset(){
  view.pan=[0,0];view.zoom=1;canvas.classList.remove('magnified');paint();
 }
 new ResizeObserver(()=>{
  if(!modal.open)return;
  paint();
  if(active&&view.zoom>1)adjust(center(),1,map.to(active.rack.c));
 }).observe(canvas);
 const zoom=ratio=>{
  const p=active&&map.to(active.rack.c);
  const here=p&&p[0]>=0&&p[0]<=canvas.clientWidth&&p[1]>=0&&p[1]<=canvas.clientHeight;
  adjust(center(),ratio,ratio>1&&here?p:center());
 };
 $('in').onclick=()=>zoom(1.5);
 $('out').onclick=()=>zoom(1/1.5);
 $('reset').onclick=reset;
 function render(row){
  layers.replaceChildren();layers.scrollTop=0;info.replaceChildren();
  const invalid=!row&&search.value.trim()!=='';
  search.setAttribute('aria-invalid',String(invalid));
  $('error').textContent=invalid?format(t.invalidRack,list.rows.length):'';
  $('layer-hint').hidden=!row?.layers.length||!!product;
  // 仅有一个匹配柜也能在误输或清空后，用前后键回到该柜。
  $('prev').disabled=$('next').disabled=filtered.length===1&&filtered[0]===row;
  positions.select(row);
  $('locate').disabled=$('edit').disabled=!row;
  if(!row){canvas.setAttribute('aria-label',t.stockMap);return}
  const {rack,number,category,fixture,qty,hanging,warnings}=row;
  const heading=el('strong','');
  heading.append(el('bdi','#'+number),' · '+fixture.name);
  const tag=el('span',category),dot=el('i','');
  dot.style.backgroundColor=CATS[rack.cat].color;tag.prepend(dot);
  const size=el('bdi',fixture.dims.join(' × ')+' mm');size.dir='ltr';
  const meta=el('small','');
  meta.append(tag,' · ',size);
  if(rack.estimated)meta.append(' · '+t.heightEstimate);
  const summary=el('small',[t.stockSample+': '+qty,hanging&&t.stockHooks+': '+hanging,list.batches>1&&t.stockBatch+' '+row.batch].filter(Boolean).join('  ·  '));
  if(product&&product.racks.has(number)){
   summary.prepend(el('b',product.item.name+' × '+onRack(row,product).qty),' · ');
  }
  info.append(heading,meta,summary);
  canvas.setAttribute('aria-label',t.stockMap+' · '+heading.textContent+' · '+category);
  if(warnings.length)layers.append(el('p',warnings.join(' · ')));
  for(const {item,level,qty} of row.layers){
   const line=el('div','');
   const same=product?.item.id===item.id;
   if(same)line.setAttribute('aria-current','true');
   const button=el('button','');
   button.type='button';button.dataset.product=item.id;
   button.title=same?t.byLocation:format(t.sameProduct,item.name);
   button.append(el('small',t.stockLevel+' '+level),el('span',item.name),el('bdi','× '+qty),icon('right'));
   button.onclick=()=>{
    if(!list)return;
    if(!same){
     filter.value='item:'+item.id;
     applyFilter();
     choose(row);
    }
    positions.display(same);
   };
   line.append(button);
   layers.append(line);
  }
  if(hanging)layers.append(el('small',t.pegHint));
  const match=layers.querySelector('[aria-current]');
  if(match)layers.scrollTop=Math.max(0,match.getBoundingClientRect().top-layers.getBoundingClientRect().top-6);
  if(!warnings.length&&!row.layers.length&&!hanging)layers.append(el('small',t.emptyShelf));
 }
 function applyFilter(){
  const key=filter.value;
  product=list.products.find(p=>key==='item:'+p.item.id);
  filtered=list.rows.filter(r=>product?product.racks.has(r.number):
   !key||(key==='review'?r.warnings.length:String(r.rack.cat)===key));
  visible=new Set(filtered.map(r=>r.number));
  // 原生选项供键盘和系统选择器使用；收起时让名称换行，柜数独立显示。
  $('name').textContent=filter.selectedOptions[0].dataset.name;
  $('count').textContent=product?format(t.stockMatches,filtered.length):String(filtered.length);
  positions.set(product,filtered);
  lastMatch=filtered[0];
 }
 function choose(row,typing=false){
  // “2” 可能只是 “28” 的第一位，不能用中间值退出商品或品类筛选。
  const outside=row&&!visible.has(row.number);
  if(outside&&!typing){filter.value='';applyFilter()}
  if(row&&visible.has(row.number))lastMatch=row;
  if(!typing)search.value=String(row.number);
  active=row;
  render(row);
  if(row&&view.zoom>1&&(!typing||!outside))adjust(center(),1,map.to(row.rack.c));
  else paint();
 }
 function step(direction){
  let index=filtered.indexOf(active);
  if(index===-1&&direction===-1)index=0;
  choose(filtered[(index+direction+filtered.length)%filtered.length]);
 }
 $('prev').onclick=()=>step(-1);
 $('next').onclick=()=>step(1);
 filter.onchange=()=>{applyFilter();choose(filtered.includes(active)?active:filtered[0])};
 $('clear').onclick=()=>{
  const row=active||lastMatch;
  filter.value='';applyFilter();choose(row);
  positions.reveal(filter);
 };
 const entered=()=>list?.rows[rackIndex(rackQuery(search.value))];
 const preview=e=>{
  if(list&&!e.isComposing)choose(entered(),true);
 };
 search.addEventListener('input',preview);
 search.addEventListener('compositionend',preview);
 search.onfocus=()=>search.select();
 // 回车和点到别处走同一个提交入口。仅确认有效的范围外柜号时切换到全部货架。
 search.onblur=()=>{
  if(!list)return;
  const row=entered();
  // 已预览的柜号只需规范输入。失焦时重建明细会改变滚动位置，吞掉紧接的点击。
  if(!search.value.trim())choose(lastMatch);
  else if(row&&row===active&&visible.has(row.number))search.value=String(row.number);
  else if(row)choose(row);
  else if(active)choose(null,true);
 };
 // 范围外柜号提交时，长语种的筛选框可能从多行收为一行。
 // 等点击目标确定后再移交焦点，避免按钮在按下、抬起之间移走。键盘 Tab 仍按原顺序。
 const pendingButton=e=>document.activeElement===search&&active&&!visible.has(active.number)&&e.target.closest('button');
 modal.addEventListener('mousedown',e=>{
  if(e.button===0&&pendingButton(e))e.preventDefault();
 });
 modal.addEventListener('click',e=>{
  const button=pendingButton(e);
  if(!button)return;
  // 点分柜明细或明细中的柜号，是继续看当前商品，而非提交输入到一半的柜号。
  if(button.closest('#number-distribution,#number-toggle'))choose(lastMatch);
  button.focus({preventScroll:true});
 },true);
 search.onkeydown=e=>{
  if(e.isComposing)return;
  if(e.key==='Enter'&&(active||!search.value.trim())){e.preventDefault();search.blur()}
  if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();step(e.key==='ArrowUp'?-1:1)}
 };
 canvas.onkeydown=e=>{
  if(e.key==='+'||e.key==='=')zoom(1.5);
  else if(e.key==='-')zoom(1/1.5);
  else if(e.key==='0')reset();
  else if(e.key==='Enter'&&active)$('locate').click();
  else if(e.key.startsWith('Arrow'))step(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1);
  else return;
  e.preventDefault();
 };
 $('locate').onclick=()=>{
  if(!active)return;
  const {rack}=active;modal.close();locate(rack);
 };
 $('edit').onclick=()=>{if(active)edit(active.rack)};
 modal.addEventListener('close',()=>{
  if(!modal.open){
   positions.set(null,[]);
   list=active=filtered=visible=map=product=lastMatch=null;
  }
 });
 return (data,id)=>{
  const refresh=modal.open,priorFilter=filter.value;
  list=data;
  const {model,rows,section}=list;
  const context=document.getElementById('stock-map-context');
  const area=el('bdi',model.area+' m²');area.dir='ltr';
  context.replaceChildren();
  if(section&&model.parts>1)context.append(section,' · ');
  context.append(area,' · ',el('bdi',format(t.totalCount,rows.length)));
  context.title=format(t.rackTotal,rows.length);
  $('status').textContent=refresh?t.layoutSaved+' '+t.stockLimit:t.stockLimit;
  const option=(key,name,n,group=filter)=>{
   if(!n)return;
   const item=new Option(name+' · '+n,key);
   item.dataset.name=name;
   group.append(item);
  };
  filter.replaceChildren();
  option('',t.stockAll,rows.length);
  option('review',t.stockReview,rows.filter(r=>r.warnings.length).length);
  const group=label=>{
   const box=document.createElement('optgroup');box.label=label;filter.append(box);return box;
  };
  const categories=group(t.category);
  CATS.forEach((cat,i)=>option(String(i),cat.name,rows.filter(r=>r.rack.cat===i).length,categories));
  if(list.products.length){
   const items=group(t.stockGoods+' · '+t.stockRackCount);
   for(const {item,racks} of list.products)option('item:'+item.id,item.name,racks.size,items);
  }
  active=rows.find(r=>r.rack.id===id);
  // 删除柜体后不能用原柜号代指另一件货架。
  if(refresh&&!active){modal.close();return}
  active??=rows[0];
  if(refresh&&[...filter.options].some(o=>o.value===priorFilter))filter.value=priorFilter;
  applyFilter();
  if(!filtered.includes(active)){filter.value='';applyFilter()}
  lastMatch=active;
  search.value=String(active.number);render(active);
  if(refresh){
   paint();
   if(view.zoom>1)adjust(center(),1,map.to(active.rack.c));
   return;
  }
  modal.showModal();
  modal.querySelector('.number-body').scrollTop=0;
  reset();
 };
}
