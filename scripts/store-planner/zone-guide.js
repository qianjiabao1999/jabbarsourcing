import {labelOrder} from './film.js';
import {CATS,clamp} from './plan.js';
import {UNASSIGNED} from './models.js';
import {uiText,format} from './uiText.js';
import {rackNumber} from './rack-label.js';
import {tag,poly} from './draw.js';

export const largeStore=m=>m.info.count>=450||m.area>=1000&&m.info.count>0;

// 屏幕导览不是图纸对象，不能写入方案、报价或导出物。每次重排只取各区一个真实柜位。
export function zoneGuide(layer,visit){
 const more=document.getElementById('zone-more'),picker=document.getElementById('zone-picker');
 const choices=document.getElementById('zone-choices');
 let pins=[],missing=[];
 function hide(){
  layer.hidden=more.hidden=true;missing=[];
 }
 more.onclick=()=>{
  if(!missing.length)return;
  if(missing.length===1)return missing[0].click();
  choices.replaceChildren(...missing.map(pin=>{
   const button=pin.cloneNode(true);
   button.className='bare';button.style.removeProperty('transform');button.style.removeProperty('visibility');
   button.onclick=()=>{picker.close();pin.click()};
   return button;
  }));
  picker.showModal();picker.scrollTop=0;
 };
 const focus=node=>node.focus({preventScroll:true});
 picker.addEventListener('close',()=>{
  if(picker.open)return;
  choices.replaceChildren();
  // 目录打开期间展开了屏幕，原入口可能已经消失。
  if(more.hidden&&document.activeElement===document.body)focus(document.getElementById('view'));
 });
 function build(model){
  picker.close();pins=[];layer.replaceChildren();hide();
  if(!largeStore(model))return;
  const seen=new Set();
  function add(rack){
   const key=rack?.cat,name=rack?CATS[key].name:uiText.entrance;
   const pin=document.createElement('button');
   pin.type='button';
   pin.dataset.zone=rack?String(key):'entry';
   pin.style.setProperty('--zone-color',rack?CATS[key].color:'#b4481a');
   pin.textContent=name;
   if(rack)pin.title=name+' · #'+rackNumber(model,rack.id);
   pin.onclick=()=>visit(rack);
   pins.push({pin,rack});
   layer.append(pin);
  }
  // 图纸局部坐标以主入口为原点，只有已经算出可站立机位才提供入口漫游。
  if(model.tour.spots.length)add(null);
  for(const r of labelOrder(model)){
   if(r.type==='counter'||r.cat===UNASSIGNED||!CATS[r.cat]||seen.has(r.cat))continue;
   seen.add(r.cat);add(r);
  }
 }
 function draw(g,view,w,h){
  layer.hidden=false;
  const occupied=[[w-66,h-112,w,h],[w-60,0,w,60]];
  const back=document.getElementById('whole-store');
  if(!back.hidden)occupied.push([0,0,back.offsetWidth+12,back.offsetHeight+12]);
  const boxes=pins.map(({pin})=>[pin.offsetWidth,pin.offsetHeight]);
  const hidden=[],focused=document.activeElement;
  // 根据当前投影、按钮实测尺寸避让缩放控件和长译文。放不下的分区仍可从完整目录进入。
  pins.forEach(({pin,rack},i)=>{
   const [x,y]=view.project(rack?rack.c:[0,0],rack?rack.size:0,w,h);
   const [W,H]=boxes[i];
   let visible=false;
   if(x>=0&&x<=w&&y>=0&&y<=h&&W<w-8&&H<h-8){
    const sign=rack?-1:1;
    for(const dy of [sign,-sign,2*sign,-2*sign])for(const dx of [0,-.7,.7]){
     if(visible)break;
     const a=Math.round(clamp(x-W/2+W*dx,4,w-W-4)),b=Math.round(y-H/2+dy*(H/2+10));
     if(b<4||b+H>h-4||occupied.some(([l,t,r,d])=>a<r+4&&a+W>l-4&&b<d+4&&b+H>t-4))continue;
     occupied.push([a,b,a+W,b+H]);
     pin.style.transform='translate('+a+'px,'+b+'px)';
     const path=[[x,y],[clamp(x,a+8,a+W-8),b+(dy<0?H:0)]];
     poly(g,path,null,'#fff',4,false);poly(g,path,null,'#124943',2,false);
     tag(g,x,y,3.8,'#fff','#106b62',1.6);
     visible=true;
    }
   }
   pin.style.visibility=visible?'visible':'hidden';
   if(!visible)hidden.push(pin);
  });
  if(hidden.length===missing.length&&hidden.every((pin,i)=>pin===missing[i]))return;
  missing=hidden;more.hidden=!missing.length;
  const label=format(uiText.moreZones,missing.length);
  more.textContent=label;
  more.title=missing.map(pin=>pin.title||pin.textContent).join(' · ');
  more.setAttribute('aria-label',label+' · '+more.title);
  if(missing.length>1)more.setAttribute('aria-haspopup','dialog');
  else more.removeAttribute('aria-haspopup');
  if(hidden.includes(focused))focus(more);
  else if(focused===more&&more.hidden)focus(document.getElementById('view'));
 }
 return {build,draw,hide};
}
