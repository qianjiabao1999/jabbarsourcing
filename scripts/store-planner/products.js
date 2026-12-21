import {uiText} from './uiText.js';
// 自建实体构造。零件的局部坐标在 [−.5,.5] × [0,1] × [−.5,.5] 内，落地中心是原点。
// X=宽度，Y=高度，+Z=正面。能力相同的构造函数用于单品、整店、动画与可编辑文件。
import * as T from 'three';
export function profiles(n=18){
 const lathe=(path,seg=n)=>new T.LatheGeometry(path.map(([r,y])=>new T.Vector2(r,y-.5)),seg);
 return {
  // 剖面由底面、外壁、卷口、内壁构成；从上方看能看到真正中空的器物。
  cup:lathe([[0,0],[.35,0],[.42,.028],[.46,.12],[.495,.966],[.5,.985],[.478,1],[.448,.98],[.411,.16],[.35,.10],[0,.10]]),
  dish:lathe([[0,0],[.233,0],[.24,.07],[.29,.105],[.369,.264],[.446,.52],[.5,.964],[.484,1],[.464,.98],[.422,.57],[.346,.30],[.265,.17],[0,.17]]),
  bottle:lathe([[0,0],[.391,0],[.473,.027],[.5,.071],[.5,.72],[.491,.78],[.439,.844],[.343,.90],[.207,.939],[.207,1],[0,1]]),
  tin:lathe([[0,0],[.402,0],[.414,.015],[.416,.032],[.479,.070],[.5,.122],[.5,.881],[.479,.933],[.414,.969],[.414,1],[0,1]]),
  jar:lathe([[0,0],[.361,0],[.436,.032],[.491,.113],[.5,.228],[.5,.79],[.476,.88],[.441,.94],[.441,1],[0,1]]),
  ring:new T.TorusGeometry(.45,.05,6,Math.max(10,n)),
  cap:new T.CylinderGeometry(.5,.5,1,Math.max(10,n)),
 };
}
// 名称沿用到 GLB，便于在 Blender 中按泵头、瓶身、标签或提手分别选择。
export function shapeItem(put,p,c,accent,detail=2){
 const ink='#242d30',paper='#fff8ed',metal='#c0bfc0';
 const fine=detail===2;
 const q=(name,g,x,y,z,w,h,d,k,mat='matte',rx=0,ry=0,rz=0)=>put(name,g,x,y,z,w,h,d,k,mat,rx,ry,rz);
 const cub=(name,y,w,h,d,k,x=0,z=0)=>q(name,'box',x,y,z,w,h,d,k);
 const rnd=(name,y,w,h,d,k,x=0,z=0)=>q(name,detail?'round':'box',x,y,z,w,h,d,k);
 const cyl=(name,y,w,h,d,k,x=0,z=0)=>q(name,fine?'cap':'tube',x,y,z,w,h,d,k,'ceramic');
 const ball=(name,x,y,z,w,h,d,k)=>q(name,'orb',x,y,z,w,h,d,k);
 const form=(name,g,y,w,h,d,k,x=0,z=0)=>q(name,detail?g:'tube',x,y,z,w,h,d,k,'ceramic');
 const face=(y,w,h,z=.499)=>q('Label','panel',0,y,z,w,h,1,paper,'label');
 switch(p.id){
 case 'notebook':
  cub('Pages',.5,.97,.96,.94,paper);
  for(const side of [-1,1])cub('Cover',.5,1,1,.03,c,0,side*.485);
  cub('Spine',.5,.08,1,.98,accent,-.46);
  cub('Elastic',.5,.045,1,.03,accent,.38,.484);
  if(detail)cub('Index card',.68,.54,.18,.018,paper,-.02,.494);
  break;
 case 'pencilBox':
  cub('Pencil carton',.5,1,1,.97,c);
  cub('Window',.63,.83,.54,.01,paper,0,.49);
  if(detail)for(let i=0;i<7;i++)cub('Pencil',.63,.09,.48,.01,[ink,accent,'#ce6151','#f2c54c','#4e9276','#3770a2','#7a64a0'][i],(i-3)*.11,.496);
  cub('Band',.21,.98,.13,.02,accent,0,.49);
  break;
 case 'penCase':
  rnd('Pouch',.48,1,.94,1,c);
  cub('Zipper',.96,.89,.05,.084,accent);
  if(detail)cub('Pull',.98,.12,.04,.11,metal,.35);
  break;
 case 'roadster':
  rnd('Chassis',.385,.99,.42,.82,c);
  rnd('Cabin',.734,.57,.46,.72,'#354b61',-.065);
  rnd('Roof',.936,.49,.124,.68,accent,-.065);
  for(const side of [-1,1]){
   for(const x of [-.30,.30]){
    q('Wheel','tube',x,.215,side*.425,.212,.145,.42,ink,'matte',Math.PI/2);
    if(detail)q('Rim','tube',x,.215,side*.484,.095,.03,.197,metal,'ceramic',Math.PI/2);
   }
   if(detail)cub('Light',.46,.04,.135,.19,paper,.48,side*.23);
  }
  break;
 case 'organizer':
  rnd('Bin',.45,1,.9,1,c);
  rnd('Rim',.917,1,.166,1,accent);
  cub('Inside',.984,.85,.018,.846,ink);
  if(detail)for(const x of [-.19,.19])cub('Divider',.99,.04,.02,.91,accent,x);
  break;
 case 'travel':
  rnd('Bottle',.398,1,.796,.987,c);
  cyl('Cap',.896,.54,.208,.58,accent);
  if(detail)face(.41,.69,.39,.498);
  break;
 case 'compact':
  cyl('Case',.28,1,.56,1,c);
  cyl('Trim',.551,.98,.074,.98,metal);
  cyl('Top',.784,1,.413,1,accent);
  if(detail)cyl('Seal',.993,.49,.014,.49,c);
  break;
 case 'pocketCup':
  form('Cup','dish',.466,.976,.932,.976,c);
  cyl('Lid',.936,1,.128,1,accent);
  break;
 case 'bowl':
  for(let i=0;i<3;i++){
   form('Bowl-'+(i+1),'dish',.279+.221*i,1,.558,1,i===1?accent:c);
   if(fine)cyl('Foot-'+(i+1),.019+.221*i,.479,.036,.479,accent);
  }
  break;
 case 'mug':
  form('Body','cup',.5,.732,1,1,c,-.134);
  q('Handle','handle',.298,.523,0,.50,.804,.46,c,'ceramic');
  if(fine)cyl('Base',.043,.635,.077,.855,accent,-.134);
  break;
 case 'flask':
  form('Vacuum-bottle','bottle',.437,.988,.874,.988,c);
  cyl('Collar',.785,.681,.045,.681,metal);
  cyl('Stopper',.892,.625,.216,.625,accent);
  if(detail)cyl('Inset',.446,1,.063,1,paper);
  if(fine)cyl('Foot',.04,.946,.077,.946,accent);
  break;
 case 'lidded':
  rnd('Bin',.432,.929,.864,.939,c);
  rnd('Lid',.919,1,.162,1,accent);
  cub('Grip',.688,.397,.097,.033,'#706251',0,.465);
  if(fine)for(const x of [-1,1])rnd('Clip',.835,.083,.2,.278,'#bcaa91',.452*x);
  break;
 case 'basket':
  cub('Floor',.062,.902,.124,.93,c);
  for(const s of [-1,1]){
   cub('Side',.46,.064,.82,.948,c,s*.446);
   if(!fine)cub('Weave',.45,.90,.767,.048,c,0,s*.447);
   else {
    for(let i=-4;i<=4;i++)cub('Slat',.471,.045,.776,.05,c,i*.092,s*.447);
    for(let i=0;i<3;i++)cub('Band',.2+i*.212,.91,.082,.049,c,0,s*.45);
   }
   cub('Lip',.885,1,.12,.08,accent,0,s*.46);
   cub('Rim',.886,.074,.12,.866,accent,s*.458);
   cub('Handle',.953,.41,.093,.12,c,0,s*.432);
  }
  break;
 case 'towel':
  for(let i=0;i<3;i++){
   rnd('Fold-'+(i+1),i/3+1/6,1,1/3,.999,i===1?accent:c);
   if(fine)rnd('Hem',i/3+.153,.865,.053,.04,i===1?c:accent,0,.479);
  }
  break;
 case 'cleaner':
 case 'pump':
 case 'wash':{
  const pump=p.id==='pump',clean=p.id==='cleaner';
  const body=pump?.754:clean?.815:.868;
  form('Container','bottle',body*.5,.99,body,.99,c);
  cyl('Neck',body-.024,.477,.073,.478,accent);
  cyl('Paper-sleeve',body*.398,1,.27,1,paper);
  if(fine)face(body*.398,.65,.252,.501);
  if(pump){
   cyl('Thread',.805,.405,.112,.405,accent);
   cyl('Stem',.911,.111,.164,.111,metal);
   rnd('Pump',.966,.64,.068,.248,accent,.154);
   cub('Nozzle',.922,.103,.097,.21,accent,.423);
  }else if(clean){
   rnd('Trigger-housing',.906,.684,.188,.47,accent,-.03);
   cyl('Trigger-cap',.895,.426,.144,.477,c);
   cub('Sprayer',.953,.278,.086,.21,ink,.358);
  }else{
   cyl('Cap',.927,.565,.146,.565,accent);
   if(fine)cyl('Flip-top',.975,.577,.05,.577,paper);
  }
  break;
 }

 case 'perfume':
  rnd('Flacon',.36,1,.72,.993,c);
  cyl('Collar',.749,.351,.121,.48,accent);
  rnd('Crystal-cap',.9,.665,.20,.661,paper);
  cub('Label',.368,.562,.345,.009,'#fff9ef',0,.496);
  if(fine)cub('Motif',.37,.321,.044,.013,accent,0,.493);
  break;
 case 'cream':
  form('Glass-jar','jar',.3825,.987,.765,.987,c);
  cyl('Seal',.735,.96,.087,.96,'#c78f50');
  cyl('Lid',.884,1,.212,1,accent);
  if(fine)cyl('Emblem',.993,.746,.014,.746,paper);
  break;
 case 'lipstick':
  cub('Box',.5,1,1,.978,c);cub('Gold-band',.29,1,.043,1,accent);
  if(detail)face(.59,.79,.521,.491);
  break;
 case 'snack':
  rnd('Pouch',.505,.965,.863,.995,c);
  for(const y of [.054,.946])cub('Crimp',y,1,.108,.423,accent);
  if(detail)face(.50,.811,.695,.499);
  if(fine)for(const y of [.045,.955])cub('Seal',y,.964,.012,.431,paper);
  break;
 case 'miniTin':
 case 'can':
  form('Can','tin',.5,.987,1,.987,c);
  cyl('Lid',.981,.856,.038,.856,metal);
  if(detail)cyl('Wrap',.577,1,.243,1,paper);
  if(fine)face(.577,.607,.241,.501);
  if(fine){
   q('Tab','ring',0,.986,.063,.208,.281,.194,ink,'ceramic',Math.PI*.5);
   cyl('Lower-stripe',.266,1,.078,1,accent);
  }
  break;
 case 'cereal':
  cub('Carton',.50,1,1,.995,c);
  if(detail)face(.499,.994,.985,.499);
  cub('Fold',.933,.99,.089,.994,accent);
  if(fine){
   cub('Top seam',.998,.95,.004,.065,accent);
   for(const x of [-.498,.498]){
    cub('Side print',.61,.004,.34,.68,paper,x);
    for(const y of [.5,.55,.65,.7])cub('Side rule',y,.005,.012,.51,ink,x);
   }
  }
  break;
 case 'gift':
  cub('Box',.3785,.934,.757,.934,c);
  cub('Lid',.795,.983,.128,.983,c);
  cub('Ribbon-X',.43,.129,.86,1,accent);
  cub('Ribbon-Z',.432,1,.864,.119,accent);
  if(detail)for(const s of [-1,1])q('Bow','ring',s*.113,.931,0,.254,.138,.782,accent,'matte',0,0,.05*s);
  break;
 case 'bear':
  ball('Body',0,.322,-.044,.698,.617,.912,c);
  ball('Head',0,.675,.02,.812,.548,.842,c);
  for(const side of [-1,1]){
   ball('Ear',side*.291,.889,.011,.247,.222,.245,c);
   ball('Foot',side*.221,.122,.23,.319,.244,.54,accent);
   ball('Arm',side*.381,.319,.082,.238,.303,.414,c);
   if(detail)ball('Eye',side*.145,.70,.414,.061,.06,.091,ink);
  }
  if(detail){
   ball('Snout',0,.599,.40,.362,.194,.2,accent);
   ball('Nose',0,.633,.469,.109,.067,.059,ink);
  }
  break;
 case 'duck':
  ball('Body',0,.2905,-.076,.893,.581,.842,c);
  ball('Head',0,.697,.047,.681,.606,.639,c);
  ball('Bill',0,.632,.382,.481,.123,.236,accent);
  for(const side of [-1,1]){
   ball('Wing',side*.398,.345,-.091,.204,.249,.499,accent);
   if(detail)ball('Eye',side*.151,.752,.325,.083,.088,.092,ink);
  }
  break;
 default:throw Error(uiText.unknownItem);
 }
}
