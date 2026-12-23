// 均匀网格只做粗筛；实际轮廓、圆架、净距仍由几何谓词判定。
// 每件只按中心存一次；查询半径含双方外接圆和两个局部轴上的间隙。
export function nearby(items=[],radius=r=>Math.hypot(r.w,r.d)/2){
 const bins=new Map(),all=[],cell=3;
 let largest=0;
 function add(r){
  const [x,y]=r.c,key=Math.floor(x/cell)*4096+Math.floor(y/cell);
  if(!bins.has(key))bins.set(key,[]);
  bins.get(key).push(r);
  largest=Math.max(largest,radius(r));
  all.push(r);
 }
 for(const r of items)add(r);
 function around(r,gap=0){
  const reach=largest+radius(r)+Math.SQRT2*gap+.0001;
  if(all.length<32||reach>cell*16)return all;
  const [x,y]=r.c,result=[];
  const x1=Math.floor((x+reach)/cell),y1=Math.floor((y+reach)/cell);
  for(let a=Math.floor((x-reach)/cell);a<=x1;a++)for(let b=Math.floor((y-reach)/cell);b<=y1;b++){
   const bin=bins.get(a*4096+b);
   if(bin)for(const item of bin)result.push(item);
  }
  return result;
 }
 return {add,around};
}
