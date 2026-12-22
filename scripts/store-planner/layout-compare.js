import {uiText} from './uiText.js';
import {drawPlan} from './draw.js';
import {drawingBasis,runs} from './drawn-layout.js';

const make=(tag,text)=>{
 const el=document.createElement(tag);
 if(text!=null)el.textContent=text;
 return el;
};
export function showLayouts(designs,original,select){
 const dialog=document.getElementById('layout-options'),cards=document.getElementById('layout-cards');
 cards.replaceChildren();
 for(const [i,model] of designs.entries()){
  const active=original===(i===0);
  const card=make('section'),title=make('h3',uiText[i?'cadAuto':drawingBasis(model)]);
  const canvas=make('canvas');canvas.width=612;canvas.height=350;
  canvas.setAttribute('aria-hidden','true');
  drawPlan(canvas.getContext('2d'),model,canvas.width,canvas.height,{compact:true,route:false});
  const list=make('dl'),counts=[
   [uiText.plannedQty,model.info.count],
   [uiText.endAccessory,model.review?.ends??0],
   [uiText.rowCount,model.review?.rows??runs(model.units)],
   [uiText.storeClearance,model.facing?model.facing.d.toFixed(3)+' m':'—'],
   [uiText.removedUnits,(model.dropped?.length||0)+(model.removed?.length||0)],
   [uiText.conflicts,model.review?.bad.size??'—']
  ];
  for(const [k,n] of counts)list.append(make('dt',k),make('dd',n));
  const button=make('button',active?uiText.selectedLayout:uiText.useLayout);
  button.type='button';button.className=active?'main':'action';button.setAttribute('aria-pressed',String(active));
  button.onclick=()=>{dialog.close();select(i===0)};
  card.append(title,canvas,list,button);cards.append(card);
 }
 dialog.showModal();dialog.scrollTop=0;
}
