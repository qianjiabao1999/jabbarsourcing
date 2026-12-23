import {layout} from './plan.js';

// 未提供图纸时，只假设矩形、前方居中入口。展示的是推算尺寸，不虚构柱位或原柜。
// 小店稍收窄面宽，以便入口两侧仍能布置靠墙柜。
export function estimatedRoom(area){
 const ratio=Math.min(1.2,.9+(area-8)*.01);
 const w=Math.sqrt(area*ratio),d=area/w;
 return {outline:[[0,0],[w,0],[w,d],[0,d]],blocks:[],door:{edge:2,t:.5},area};
}

export function recommend(plan,options){
 // 有图纸原柜时禁止为了多放货架而改变其位置、朝向或分区。
 if(plan.cad?.original||!options.smart)return layout(plan,options);
 const designs=['along','across'].map(direction=>layout(plan,{...options,flow:true,direction}));
 function score(m){
  const kinds=new Set(m.units.map(u=>u.fixture).filter(Boolean));
  const aisle=Math.min(m.facing?.d??Infinity,m.radial?.d??Infinity);
  // 先比较可通行与收银区，再比较柜型覆盖和陈列面。相同得分保留入门纵向。
  return [Number(m.info.count>0),Number(!m.cashTight&&aisle>=options.spacing-1e-5),
   m.info.cash,Number(m.info.island>0),kinds.size,m.info.length,-m.removed.length];
 }
 const a=score(designs[0]),b=score(designs[1]);
 const index=a.findIndex((x,i)=>x!==b[i]);
 return index>=0&&b[index]>a[index]?designs[1]:designs[0];
}
