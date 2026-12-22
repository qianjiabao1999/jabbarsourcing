import {drawingType} from './drawn-layout.js';

// 收银台独立计数，主柜沿用陈列检查的顺序；端头和商品属于相应主柜。
export const racksOf=m=>m.units.filter(r=>r.type!=='counter');
export const rackNumber=(m,id)=>racksOf(m).findIndex(r=>r.id===id)+1;
export function rackLabel(row,number){
 const kind=row.drawing?drawingType(row):row.fixture||row.exhibit||row.type;
 return {number,id:row.id,kind,node:'#'+number+' · '+kind.replaceAll('_','-').toUpperCase()+' · '+row.id};
}
