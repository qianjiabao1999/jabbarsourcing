// 单个门店／图纸分区的米制面积。柜号与询价、平面图的四位编号一致。
export const MAX_AREA=10000,MAX_RACKS=9999;

export function readArea(s,min=8,lang=document.documentElement.lang.split('-')[0]){
 let raw=String(s).trim().normalize('NFKC').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
 const separator=({zh:',',en:',',ar:'٬',fr:' ',ru:' '})[lang]||'.';
 const parts=raw.match(/^([1-9]\d?)([.,٬ ])(\d{3})(?:([.,٫])(\d{1,2}))?$/);
 if(parts&&(parts[2]===separator||lang==='ar'&&parts[2]===',')&&parts[4]!==parts[2]){
  raw=parts[1]+parts[3]+(parts[5]?'.'+parts[5]:'');
 }
 raw=raw.replace(/[,٫]/g,'.');
 return /^\d{1,5}(?:\.\d{1,2})?$/.test(raw)&&+raw>=min&&+raw<=MAX_AREA?+raw:NaN;
}
