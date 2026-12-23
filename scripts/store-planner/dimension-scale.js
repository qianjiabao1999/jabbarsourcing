// 只承认两端有刻度且文字居中的尺寸段。整张图可以有不同长度、不同方向的标注。
// 每个文字只投一次票，避免重复描线或连续短刻度主导校准。
export function dimensionScale({words,lines}){
 const candidates=[],ticks=lines.filter(l=>!l.solid);
 const labels=words.filter(p=>/^\d{3,6}(?:\.\d+)?(?:mm)?$/i.test(p.t));
 if(labels.length>800||ticks.length*labels.length>16000000)return;
 for(const p of labels){
  const m=parseFloat(p.t)/1000;
  if(m<.36||m>250)continue;
  const left=[],right=[];
  for(const l of ticks){
   if(l.l<p.h*.54||l.l>p.h*4.3||Math.abs(l.u*p.u+l.v*p.v)>.028)continue;
   const dx=l.x-p.x,dy=l.y-p.y,along=p.u*dx+p.v*dy,across=p.u*dy-p.v*dx;
   if(Math.abs(across)>p.h*1.35+l.l*.5||Math.abs(along)<p.w*.44)continue;
   (along>0?right:left).push({l,along,across});
  }
  const pairs=[];
  if(left.length*right.length>5000)continue;
  for(const a of left)for(const b of right){
   const delta=Math.abs(a.along+b.along),offset=Math.abs(a.across-b.across),diff=Math.abs(a.l.l-b.l.l);
   if(delta>p.h*.65||offset>p.h*.55||diff>p.h*.65)continue;
   const span=b.along-a.along,k=span/m,score=(delta+offset+diff)/p.h;
   if(k>1&&k<3000)pairs.push({k,span,m,p,score,a:a.l,b:b.l});
  }
  if(pairs.length)candidates.push(pairs.sort((a,b)=>a.score-b.score).slice(0,8));
 }
 const choices=candidates.flat();
 if(!choices.length)return;
 const votes=k=>candidates.map(set=>set.find(r=>Math.abs(r.k/k-1)<.009)).filter(Boolean);
 let best=0,matched=[];
 for(const q of choices.slice(0,600)){
  const list=votes(q.k);
  const score=list.reduce((s,r)=>s+Math.min(r.m,8)/(1+r.score),0);
  if(score>best){best=score;matched=list}
 }
 const fit=items=>items.reduce((s,r)=>s+r.span*r.m,0)/items.reduce((s,r)=>s+r.m*r.m,0);
 const initial=fit(matched);
 matched=votes(initial).filter(r=>Math.abs(r.k/initial-1)<.0027);
 if(matched.length<2||!matched.some(r=>r.m>=2.5))return;
 const k=fit(matched);
 const axes=matched.some(a=>matched.some(b=>Math.abs(a.p.u*b.p.u+a.p.v*b.p.v)<.16));
 if(!axes&&matched.length<4)return;
 return {k,matched,axes};
}
