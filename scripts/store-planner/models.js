import {uiText,format} from './uiText.js';
import {FIXTURES} from './fixtures.js';
// 本地自建模型库：尺寸以毫米存档；渲染、排架、GLB 导出统一换算为米。
export const REVISION='1.0.0';
export const SHELVES={
 wall:{id:'wall',name:uiText.wallSingle,w:900,d:405,h:2120,levels:5,color:'#fafaf8',accent:'#c5c9ce'},
 island:{id:'island',name:uiText.doubleIsland,w:900,d:820,h:1500,levels:4,color:'#fafaf8',accent:'#c5c9ce'}
};
export const PRODUCTS=[
 ['bowl',uiText.bowls,200,200,193,'#87b7b1','#efbc83'],
 ['mug',uiText.mug,163,125,143,'#f0a076','#fff5df'],
 ['flask',uiText.flask,128,128,261,'#70a19a','#e6cca6'],
 ['lidded',uiText.storage,258,240,171,'#dec4a0','#f5ead1'],
 ['basket',uiText.basket,237,178,215,'#afcfbf','#f5e7c1'],
 ['towel',uiText.towel,261,171,209,'#e4b48b','#f8dfc0'],
 ['cleaner',uiText.cleaner,119,104,250,'#64b8ca','#f7faf8'],
 ['pump',uiText.pump,133,129,237,'#87b4c5','#3a6767'],
 ['wash',uiText.shampoo,114,98,267,'#76afa4','#f0e5ce'],
 ['perfume',uiText.perfume,115,79,164,'#f5b3b8','#bc915e'],
 ['cream',uiText.cream,120,120,105,'#efb293','#f7e4bd'],
 ['lipstick',uiText.lipstick,126,90,218,'#d4868f','#a34d5c'],
 ['notebook',uiText.notebook,132,74,184,'#3769a3','#ecb766'],
 ['pencilBox',uiText.pencilBox,144,64,190,'#efb94e','#477a83'],
 ['penCase',uiText.penCase,192,82,96,'#8eb6b2','#f6d3a0'],
 ['gift',uiText.gift,187,186,225,'#a385c0','#fde5a0'],
 ['bear',uiText.bear,226,151,266,'#d6ae89','#ffe3b6'],
 ['duck',uiText.duck,188,202,187,'#f5cf6c','#ef9367']
].map(([id,name,w,d,h,color,accent],i)=>({id,name,w,d,h,color,accent,cat:Math.floor(i/3)}));
// 矮层专用，同类小件有独立的尺寸和模型，不缩放用户导入的商品。
PRODUCTS.push(...[
 ['pocketCup',uiText.pocketCup,92,82,86,'#438f84','#ffe6b6'],
 ['organizer',uiText.organizer,166,125,90,'#8ac6c2','#eaedd6'],
 ['travel',uiText.travel,86,65,138,'#8ca2d9','#e4f3fb'],
 ['compact',uiText.compactCase,106,92,56,'#c77980','#ecc280'],
 ['roadster',uiText.roadster,145,96,78,'#db7351','#f5ce79']
].map(([id,name,w,d,h,color,accent],cat)=>({id,name,w,d,h,color,accent,cat:id==='roadster'?5:cat,smallItem:true})));
export const SPECIALS=[
 {id:'beauty',name:uiText.makeupStand,cat:3},
 {id:'toys',name:uiText.toyStand,cat:5}
].map(p=>({...p,special:true,w:900,d:820,h:1500,color:'#fafaf8',accent:'#c5c9ce'}));
export const MODELS=[...Object.values(SHELVES),...PRODUCTS,...SPECIALS,...FIXTURES];
export const base=id=>MODELS.find(x=>x.id===id);
export const limits=id=>base(id)?.fixture?Object.fromEntries(['w','d','h'].map(k=>[k,[base(id)[k],base(id)[k]]])):base(id)?.special?{w:[900,900],d:[820,820],h:[1500,1500]}:id==='wall'?{w:[660,1350],d:[320,560],h:[1500,2150],levels:[3,7]}:
 id==='island'?{w:[660,1350],d:[640,1080],h:[1050,1900],levels:[2,6]}:{w:[50,410],d:[40,375],h:[45,450]};
export const stock=(custom,id)=>({...base(id),...custom?.[id]});
export const shelfCatalog=c=>PRODUCTS.map(p=>{
 const item=stock(c.custom,p.id);
 if(c.packing?.[p.id]?.mode==='hang')item.hangOnly=true;
 return item;
});
export function checkSpec(id,v){
 const proto=base(id);
 if(!proto||!v||typeof v!=='object')throw Error(uiText.noModel);
 const out={};
 for(const [key,[a,b]] of Object.entries(limits(id))){
  const n=v[key];
  if(!Number.isInteger(n)||n<a||n>b)throw Error(proto.name+' · '+({w:uiText.width,d:uiText.depth,h:uiText.height,levels:uiText.levels})[key]+': '+format(uiText.integerRange,a,b));
  out[key]=n;
 }
 for(const k of ['color','accent']){
  if(typeof v[k]!=='string'||!/^#[0-9a-f]{6}$/i.test(v[k]))throw Error(uiText.invalidColor);
  out[k]=v[k];
 }
 if(proto.levels&&(out.h-295)/out.levels<176)throw Error(uiText.narrowLevels);
 return out;
}
export function rackDef(custom,key){
 const s=stock(custom,key);
 return {...s,w:s.w/1000,d:s.d/1000,h:s.h/1000};
}

// 每层的陈列品按真实外廓试放；超高超深改用同类里能放下的型号，不压扁模型。
// 同一品类的正面留白、纵深补货、每组陈列宽度。仅调整间距和行数，商品保持原尺寸。
export const presentation=[
 {gap:22,depth:1,run:3}, // 厨具
 {gap:26,depth:1,run:2}, // 家居
 {gap:13,depth:2,run:4}, // 日化
 {gap:29,depth:1,run:2}, // 美妆
 {gap:16,depth:2,run:3}, // 文具
 {gap:38,depth:1,run:2}  // 玩具
];
export const UNASSIGNED=6;
// 按节轮换主推款，复用相同的三种排样。与预览精度、镜头、设备无关。
export const assortment=r=>[...r.id].reduce((n,c)=>(n+c.charCodeAt(0))%3,0);
// 仅用于图纸明确标了挂摆、但外廓不适合原装实物网格的柜位。
// 下层摆放，上方留出挂杆及包装净空。层板与挂钩都在原图外廓内，尺寸单位为米。
export function mixedMount(r){
 const faces=r.type==='wall'?1:2;
 if(r.size<.9||r.w<.4||r.d/faces<.14)return;
 const levels=r.size>=1.23?2:1;
 // 按净高先留出层板商品的空间，再排挂杆。1.40–1.42 m 中柜可双排挂，
 // 不能把多余高度全部给下层，导致上方留白而只挂一排。
 const deckBase=.168,packageHeight=.17,topGap=.17,hookStep=.22;
 const available=r.size-deckBase-packageHeight-topGap;
 const rows=Math.max(1,Math.min(6,1+Math.floor((available-.335*levels+1e-8)/hookStep)));
 const pitch=Math.min(.36,(available-(rows-1)*hookStep)/levels);
 const first=deckBase+levels*pitch+packageHeight;
 const columns=Math.max(1,Math.min(12,Math.floor((r.w-.09)/.11)));
 const reach=Math.min(.31,r.d/faces-.068);
 const back=faces===1?-r.d/2+.036:.018;
 return {levels,pitch,first,hookStep,rows,columns,faces,back,reach,count:rows*columns*faces};
}
export const pitchFor=r=>r.mount?.pitch??(r.size-.286)/r.levels;
export function pickSKU(library,k,t,len,d,height){
 const from=k*3;
 for(let j=0;j<3;j++){
  const p=library[from+((t+j)%3)];
  if(!p.hangOnly&&p.w<=1000*len-8&&p.d<=1000*d-8&&p.h<=1000*height-10)return p;
 }
 const small=library.find(v=>v.cat===k&&v.smallItem&&!v.hangOnly);
 return small&&small.w<=1000*len-8&&small.d<=1000*d-8&&small.h<=1000*height-10?small:null;
}
