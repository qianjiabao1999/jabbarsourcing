import {drawingType} from './drawn-layout.js';

// 收银台独立计数，主柜沿用陈列检查的顺序；端头和商品属于相应主柜。
export const racksOf=m=>m.units.filter(r=>r.type!=='counter');
export const rackNumber=(m,id)=>racksOf(m).findIndex(r=>r.id===id)+1;
export const rackKind=r=>r.drawing?drawingType(r):r.fixture||r.exhibit||r.type;
export const rackCode=id=>id.replaceAll('_','-').toUpperCase();
export const rackQuery=value=>value.trim().normalize('NFKC').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/^#/,'');
export const rackIndex=query=>/^[0-9]{1,4}$/.test(query)?Number(query)-1:-1;
export function rackLabel(row,number){
 const kind=rackKind(row);
 return {number,id:row.id,kind,node:'#'+number+' · '+rackCode(kind)+' · '+row.id};
}
