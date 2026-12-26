import {uiText,format} from './uiText.js';
import {drawPlan} from './draw.js';
import {drawingBasis,runs} from './drawn-layout.js';
import {rackNumber} from './rack-label.js';

const make=(tag,text)=>{
 const el=document.createElement(tag);
 if(text!=null)el.textContent=text;
 return el;
};
export function showLayouts(designs,original,select,goals=false){
 const dialog=document.getElementById('layout-options'),cards=document.getElementById('layout-cards');
 document.getElementById('comparison-title').textContent=goals?uiText.compareTargets:uiText.compareDesigns;
 document.getElementById('comparison-hint').textContent=goals?uiText.goalHint:uiText.compareHint;
 cards.classList.toggle('goals',goals);
 cards.replaceChildren();
 for(const [i,model] of designs.entries()){
  const active=goals?model.config.strategy===original:original===(i===0);
  const card=make('section'),title=make('h3',uiText[goals?model.config.strategy:i?'cadAuto':drawingBasis(model)]);
  const canvas=make('canvas');canvas.width=612;canvas.height=350;
  canvas.setAttribute('aria-hidden','true');
  const g=canvas.getContext('2d');
  function paint(params={}){
   g.clearRect(0,0,canvas.width,canvas.height);
   return drawPlan(g,model,canvas.width,canvas.height,{compact:true,overview:goals,route:false,...params});
  }
  const {s}=paint();
  const special=r=>r.type==='island'&&r.fixture&&r.fixture!=='real_center';
  const list=make('dl'),counts=goals?[
   [uiText.plannedQty,model.info.count],
   [uiText.featureCount,model.units.filter(special).length],
   [model.pendingTill?uiText.tillFound:uiText.checkout,model.info.cash],
   [uiText.orientation,uiText[model.config.direction]],
   [uiText.storeClearance,model.facing?model.facing.d.toFixed(3)+' m':'—']
  ]:[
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
  button.onclick=()=>{
   dialog.close();
   if(!goals||!active)select(goals?model:i===0);
  };
  card.append(title,canvas,list);
  for(const gap of [model.facing,model.radial]){
   if(!gap)continue;
   const tight=gap.d<model.config.spacing-1e-5,round=gap===model.radial;
   if(!round&&!tight)continue;
   const label=round?tight?uiText.roundTight:uiText.roundGap:uiText.tightAisle;
   const note=make('p',format(label,gap.d.toFixed(3),model.config.spacing.toFixed(2)));
   card.append(note);
   if(tight){
    note.className='warn';
    const ids=[gap.rack,gap.opposite].map(id=>rackNumber(model,id)).filter(Boolean);
    const locate=make('button',uiText.locateAisle+' · '+ids.map(n=>'#'+n).join(' / '));
    locate.type='button';locate.className='action';locate.setAttribute('aria-expanded','false');
    locate.onclick=()=>{
     const on=locate.getAttribute('aria-expanded')!=='true';
     for(const el of card.querySelectorAll('[aria-expanded]'))el.setAttribute('aria-expanded',String(on&&el===locate));
     paint(on?{selection:gap.rack,mark:round?'radial':'facing',
      center:gap.p.map((x,j)=>(x+gap.point[j])/2),zoom:Math.max(1,65/s)}:{});
     canvas.scrollIntoView({block:'nearest'});
    };
    card.append(locate);
   }
  }
  card.append(button);cards.append(card);
 }
 dialog.showModal();dialog.scrollTop=0;
}
