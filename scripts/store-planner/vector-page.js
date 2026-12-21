// PDF.js 的页面坐标包括 /Rotate 和裁切框。文字与路径必须使用同一变换；
// 不推断纸张的打印比例，也不以文件名、图名、整页边框或纸张单位当作物理尺寸。
const multiply=([a,b,c,d,e,f],[A,B,C,D,E,F])=>[a*A+c*B,b*A+d*B,a*C+c*D,b*C+d*D,a*E+c*F+e,b*E+d*F+f];
const valid=p=>p.every(v=>Number.isFinite(v)&&Math.abs(v)<1e7);
const point=([a,b,c,d,e,f],x,y)=>[a*x+c*y+e,b*x+d*y+f];

function labels(items,view){
 const words=[];
 for(const {str,width,transform} of items){
  if(!str||!transform||str.length>320)continue;
  const t=str.normalize('NFKC').replace(/\s+/gu,'').replace(/[×✕＊]/gu,'*');
  if(!t)continue;
  const [a,b,c,d,x,y]=multiply(view,transform),k=Math.hypot(a,b),H=Math.hypot(c,d);
  const W=width*Math.hypot(view[0],view[1]);
  if(!k||!H||!valid([x,y,W,H]))continue;
  const u=a/k,v=b/k;
  const last=words.at(-1);
  if(last&&Math.abs(u-last.u)+Math.abs(v-last.v)<.013&&last.t.length+t.length<=72&&
     Math.hypot(last.left+last.w*u-x,last.top+last.w*v-y)<H*.38&&
     (/^[*xX\d.]/.test(t)&&/[0-9*xX.]$/.test(last.t)||/^[\p{Script=Han}]+$/u.test(t+last.t))){
   last.t+=t;last.w=(x-last.left)*u+(y-last.top)*v+W;
  }else words.push({t,u,v,left:x,top:y,h:H,w:W});
 }
 return words.map(({t,u,v,left,top,h,w})=>({t,x:left+u*w/2+v*h*.34,y:top+v*w/2-u*h*.34,u,v,h,w}));
}
function paths(ops,view,OPS){
 const lines=[],boxes=[],stack=[];
 let M=view,stroke='#000000',fill=stroke,budget=1250000;
 function line(a,b,color,solid){
  if(!a||!b||!valid(a)||!valid(b))return;
  const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy);
  if(l<.02)return;
  lines.push({a,b,x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,l,u:dx/l,v:dy/l,color,solid});
 }
 function path(op,data){
  if(op===OPS.endPath||!data?.length)return;
  budget-=data.length;
  if(budget<0)return;
  const solid=op!==OPS.stroke&&op!==OPS.closeStroke,color=solid?fill:stroke;
  let start,prev,chain=[],arc=false;
  function finish(){
   if(chain.length>=3&&chain.length<64&&chain.every(valid)){
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const [x,y] of chain){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y)}
    if(minX<maxX&&minY<maxY)boxes.push({x:(minX+maxX)/2,y:(minY+maxY)/2,w:maxX-minX,h:maxY-minY,color,solid,arc,closed:prev&&Math.hypot(prev[0]-start[0],prev[1]-start[1])<.15});
   }
   chain=[];arc=false;
  }
  let j=0;
  const get=()=>point(M,data[j++],data[j++]);
  // DrawOPS 由项目锁定的 pdfjs-dist 版本定义。仅取直线及曲线端点，去掉剪裁路径。
  while(j<data.length){
   const k=data[j++];
   if(k===0){finish();start=prev=get();chain.push(start)}
   else if(k===1||k===4){
    const p=k===4?start:get();
    if(!p)return;
    line(prev,p,color,solid);chain.push(p);prev=p;
   }else if(k===2||k===3){j+=k===2?4:2;arc=true;prev=get();chain.push(prev)}
   else return;
  }
  finish();
 }
 for(let i=0;i<ops.fnArray.length;i++){
  const op=ops.fnArray[i],p=ops.argsArray[i];
  if(stack.length>96||lines.length>100000||boxes.length>38000||budget<0)return null;
  if(op===OPS.save||op===OPS.paintFormXObjectBegin){
   stack.push([M,stroke,fill]);
   if(op===OPS.paintFormXObjectBegin&&p[0])M=multiply(M,p[0]);
  }else if(op===OPS.restore||op===OPS.paintFormXObjectEnd){
   if(stack.length)[M,stroke,fill]=stack.pop();
  }else if(op===OPS.transform)M=multiply(M,p);
  else if(op===OPS.setStrokeRGBColor)stroke=p[0];
  else if(op===OPS.setFillRGBColor)fill=p[0];
  else if(op===OPS.constructPath)path(p[0],p[1]?.[0]);
 }
 return {lines,boxes};
}
export function vectorPage(items,ops,viewport,OPS){
 if(items.length>16000||ops.fnArray.length>220000)return null;
 const words=labels(items,viewport.transform);
 if(!words.some(w=>/\d{3}|[mM]2/.test(w.t)))return null;
 const shape=paths(ops,viewport.transform,OPS);
 if(!shape)return null;
 return {...shape,words,width:viewport.width,height:viewport.height};
}
