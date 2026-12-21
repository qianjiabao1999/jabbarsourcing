// 连续等距的踏步线表示不可排柜的楼梯段，转角平台用两段实际外沿相接。
// 仅当邻近小隔间同时有双墙线与封口线时才一并留空，仍可在校图时逐项删除。
export function stairBays(lines,k,reserve,landings){
 const runs=[],edges=lines.filter(l=>!l.solid&&l.l>=k*.66&&Math.abs(l.u*l.v)<.008);
 if(edges.length>6000)return;
 for(const across of [true,false]){
  const treads=edges.filter(l=>l.l<k*1.82&&Math.abs(across?l.u:l.v)<.008)
   .map(l=>({pos:across?l.x:l.y,c:across?l.y:l.x,w:l.l})).sort((a,b)=>a.pos-b.pos);
  const groups=[];
  for(const p of treads){
   let g=groups.find(g=>Math.abs(g[0].w-p.w)<k*.065&&Math.abs(g[0].c-p.c)<k*.042);
   if(!g){g=[];groups.push(g)}
   if(!g.length||p.pos-g.at(-1).pos>.015*k)g.push(p);
  }
  for(const g of groups){
   for(let i=0;i<g.length-4;i++){
    const step=(g[i+1].pos-g[i].pos)/k;
    if(step<.21||step>.39)continue;
    let j=i+1;
    while(j+1<g.length&&Math.abs((g[j+1].pos-g[j].pos)/k-step)<.022)j++;
    if(j-i<4)continue;
    const seq=g.slice(i,j+1),a=g[i].pos,b=g[j].pos;
    const l=Math.min(...seq.map(p=>p.c-p.w/2)),r=Math.max(...seq.map(p=>p.c+p.w/2));
    runs.push(across?{a,b,l,r,across}:{a:l,b:r,l:a,r:b,across});i=j;
   }
  }
 }
 if(runs.length>48)return;
 const keep=(a,b,l,r,split=false)=>reserve((a+b)/2,(l+r)/2,Math.abs(b-a),Math.abs(r-l),split);
 for(const flight of runs){
  const {a,b,l,r,across}=flight;
  keep(a,b,l,r);
  if(across)continue;
  for(const other of runs){
   if(!other.across)continue;
   const side=Math.abs(b-other.a)<.085*k?-1:Math.abs(a-other.b)<.085*k?1:0;
   const dir=Math.abs(l-other.r)<.085*k?1:Math.abs(r-other.l)<.085*k?-1:0;
   if(!side||!dir)continue;
   keep(a,b,other.l,other.r);
   // 楼上不一定有沿街入口。沿最后一阶向店内退少许，作为候选起点。
   const y=(dir>0?r:l)+dir*k*.065,inset=.045*k;
   const path=[[a+inset,y],[b-inset,y]];
   if((b-a)/k>.84)landings.push(dir>0?path:path.reverse());
   const X=side<0?a:b,Y=dir>0?other.l:other.r;
   const length=Math.abs((dir>0?r:l)-Y);
   const inner=edges.filter(s=>Math.abs(s.u)<.008&&(s.x-X)*side>k&&
    (s.x-X)*side<2.7*k&&s.l>k*.73&&Math.abs(s.y-Y-dir*length*.5)<s.l*.78);
   const closed=inner.find(s=>
    inner.some(t=>Math.abs(s.x-t.x)>k*.07&&Math.abs(s.x-t.x)<k*.18)&&
    edges.some(t=>Math.abs(t.v)<.008&&Math.abs(t.l-Math.abs(s.x-X))<k*.19&&
     Math.abs(t.x-(s.x+X)*.5)<k*.13&&Math.abs(t.y-Y)<k*.16));
   if(closed){
    const x=closed.x;
    // 隔间的立墙有时短于最后一阶，不能因此覆盖下方通道。
    const boundary=edges.filter(s=>Math.abs(s.u)<.008&&Math.abs(s.x-X)<.018*k)
     .map(s=>(s.y-Y)*dir+s.l/2).filter(v=>v>length*.62&&v<=length).sort((a,b)=>a-b);
    keep(x,X,Y,Y+dir*(boundary[0]??length),true);
    const outer=edges.filter(e=>Math.abs(e.u)<.008&&(e.x-x)*side>k&&
     (e.x-x)*side<2.7*k&&e.l>k*1.18&&e.l<k*3.7&&Math.abs(e.y-dir*e.l/2-Y)<.11*k);
    for(const e of outer){
     if(!outer.some(s=>Math.abs(s.x-e.x)>k*.065&&Math.abs(s.x-e.x)<k*.165))continue;
     const end=e.y+dir*e.l/2;
     if(!edges.some(s=>Math.abs(s.v)<.008&&Math.abs(s.y-end)<k*.025&&
      Math.abs(s.x+side*s.l/2-e.x)<k*.025&&s.l<Math.abs(e.x-x)))continue;
     keep(e.x,x,Y,end);break;
    }
   }
  }
 }
}
