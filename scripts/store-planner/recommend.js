import {layout} from './plan.js';

// 未提供图纸时，只假设矩形、前方居中入口。展示的是推算尺寸，不虚构柱位或原柜。
// 小店稍收窄面宽，以便入口两侧仍能布置靠墙柜。
export function estimatedRoom(area,room={}){
 const ratio=Math.min(1.2,.9+(area-8)*.01);
 const w=room.width||Math.sqrt(area*ratio),d=area/w;
 const door={edge:2,t:.5};
 if(room.door)door.fixed=room.door;
 const half=(door.fixed??Math.min(1.9,Math.max(1.25,Math.sqrt(area)*.18)))/2;
 if(room.side)door.t=.5-room.side*Math.min(.28,Math.max(0,.5-(half+.12)/w));
 return {outline:[[0,0],[w,0],[w,d],[0,d]],blocks:[],door,area};
}

export function recommend(plan,options){
 // 有图纸原柜时禁止为了多放货架而改变其位置、朝向或分区。
 if(plan.cad?.original||!options.smart)return layout(plan,options);
 const designs=['along','across'].map(direction=>layout(plan,{...options,flow:true,direction}));
 return choose(designs,options);
}

// 大面积分阶段计算，绘制状态后再进入下一步；两种入口共用同一评分函数。
export async function phasedLayout(plan,options,progress){
 await progress(1);
 if(plan.cad?.original||!options.smart)return layout(plan,options);
 const first=layout(plan,{...options,flow:true,direction:'along'});
 await progress(2);
 return choose([first,layout(plan,{...options,flow:true,direction:'across'})],options);
}
function choose(designs,options){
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
