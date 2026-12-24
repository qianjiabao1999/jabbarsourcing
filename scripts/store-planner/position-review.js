import {uiText,format} from './uiText.js';
import {rectOf,overlap,footprint} from './plan.js';
import {confirmedMarks} from './drawn-layout.js';

// 不把推测的相邻矩形直接当成采购清单。只保存已选柜位序号，不存原 PDF 文字。
export function positionReview($,setSelection,focus,remove){
 const select=$('candidate-row'),all=$('accept-candidates'),one=$('accept-row');
 let rows=[],chosen,items,scale,overlaps=[],active=null;
 const current=()=>rows[+select.value]||[];
 function setRow(){
  one.checked=current().every(i=>chosen.has(i));
  one.indeterminate=!one.checked&&current().some(i=>chosen.has(i));
 }
 select.onchange=setRow;
 $('row-locate').onclick=()=>{
  focus(current().flatMap(i=>{
   const {x,y,u,v,w,d}=items[i];
   return footprint({c:[x,y],U:[u,v],w:w*scale,d:d*scale});
  }));
 };
 all.onchange=()=>setSelection(all.checked?items.map((_,i)=>i):[]);
 one.onchange=()=>{
  for(const i of current())if(one.checked)chosen.add(i);else chosen.delete(i);
  setSelection([...chosen].sort((a,b)=>a-b));
 };
 $('column-locate').onclick=()=>{
  if(!overlaps.length)return;
  const i=(overlaps.indexOf(active)+1)%overlaps.length;
  active=overlaps[i];
  $('column-locate').textContent=uiText.cadLocate+' · '+(i+1)+' / '+overlaps.length;
  $('column-remove').hidden=false;
  focus(footprint(rectOf(active)));
 };
 $('column-remove').onclick=()=>{
  if(active&&overlaps.includes(active)&&confirm(uiText.removeOverlap+'?'))remove(active);
 };
 function show(draft,k){
  const {cad,blocks}=draft,part=cad.parts[cad.active],list=part.candidates||[];
  scale=k;
  $('cad-candidates').hidden=!list.length;
  if(list.length){
   if(items!==list){
    const grouped=new Map();
    list.forEach(({run=0},i)=>{
     if(!grouped.has(run))grouped.set(run,[]);
     grouped.get(run).push(i);
    });
    rows=[...grouped.values()];
    select.replaceChildren(...rows.map((row,i)=>new Option(format(uiText.candidateRow,i+1,row.length),i)));
    $('rows-check').open=false;
   }
   chosen=new Set(cad.include?cad.selected||list.map((_,i)=>i):[]);
   all.checked=chosen.size===list.length;all.indeterminate=!all.checked&&!!chosen.size;
   $('candidate-count').hidden=all.checked;
   $('candidate-count').textContent=format(uiText.candidateCount,list.length-chosen.size);
   setRow();
  }
  items=list;
  overlaps=[];
  if(cad.original&&k&&blocks.length){
   const racks=confirmedMarks(cad).map(({x,y,u,v,w,d})=>({c:[x,y],U:[u,v],w:w*k,d:d*k}));
   overlaps=blocks.filter(b=>{
    const r=rectOf(b);
    return racks.some(t=>overlap(r,t,-.035*k));
   });
  }
  $('column-review').hidden=$('column-risk').hidden=!overlaps.length;
  $('column-risk').textContent=uiText.columnRisk;
  if(!overlaps.includes(active)){
   active=null;$('column-remove').hidden=true;
   $('column-locate').textContent=uiText.cadLocate+' · '+overlaps.length;
  }
 }
 return {show,get overlaps(){return overlaps},get active(){return active},clear(){
  rows=[];chosen=items=active=null;overlaps=[];
  select.replaceChildren();
 }};
}
