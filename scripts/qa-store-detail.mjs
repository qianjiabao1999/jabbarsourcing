// 自绘测试数据，避免把真实门店图纸、文件名或客户信息放进代码库。
export async function detailChecks(p){
 await p.evaluate(()=>{
  const G=window.plannerCheck;
  function check(ok,label){if(!ok)throw Error(label)}
  const P=[[0,0],[6,0],[6,8],[0,8]],word=(x,y,t)=>({x,y,t,u:1,v:0,h:.12});
  const arc=x=>({x,y:.55,w:1.1,h:1.1,arc:true,color:'a'});
  const jamb=x=>({x,y:.55,l:1.1,u:0,v:1,color:'a'});
  const door={edge:0,t:.5,fixed:1.7},room={boxes:[arc(2.45),arc(3.55)],lines:[jamb(1.9),jamb(4.1)]};
  const pair=G.pairedLeaves(room,P,1,door);
  check(pair.fixed===2.2&&pair.depth===1.1,'双开门按相对门扇量测');
  check(!G.pairedLeaves({...room,lines:room.lines.slice(1)},P,1,door),'无双侧门线不能推算双扇门');
  const box={closed:true,corners:4,x:4.5,y:4,w:1.6,h:.6};
  const shop={words:[word(4.5,4,'收银台')],boxes:[box],lines:[]};
  check(G.checkoutMark(shop,P,1,[],[]).w===1.6,'标注与闭合柜体匹配');
  check(!G.checkoutMark({...shop,boxes:[]},P,1,[],[]),'不得只凭文字生成收银台');
  for(const s of [.5,1,2.7]){
   const part={rect:[s*10,0,6*s,8*s]};
   G.roomLabels({words:[word(17,3,'层高3.6米'),word(11,4,'货架高2.6米')]},[part],1,s);
   check(part.height===3.6,'缩放不改变店高');
  }
  const sizes=[[2.2,1.1],[1.9,.94],[1.65,.79],[1.28,.52]];
  const sides=sizes.flatMap(([w,d])=>[-1,1].flatMap(sign=>[
   {x:3,y:5+sign*d/2,l:w-.18,u:1,v:0},{x:3+sign*w/2,y:5,l:d-.18,u:0,v:1}
  ]));
  const read=lines=>G.cabinetMarks({words:[word(3,5,'2200x1100')],lines,boxes:[]},1).hits[0];
  const table=read(sides);
  check(JSON.stringify(table.tiers)===JSON.stringify(sizes),'测量四圈台面');
  check(!read(sides.slice(0,-1)).tiers,'缺边时保留估算状态');
  const rack={...table,levels:4,size:1.25,drawing:'table',c:[3,5],U:[1,0]};
  check(G.decks(rack).at(-1).width===1.28,'顶板与内圈宽度一致');
  const mixed={id:'a',type:'island',cat:4,w:1.2,size:1.4,d:.66};
  mixed.mount=G.mixedMount(mixed);mixed.levels=mixed.mount.levels;
  const spec={mode:'both',w:196,h:121,d:86,hole:12};
  const config={packing:G.checkedPacking({penCase:spec})};
  const reason=(id,h,racks=[mixed])=>G.shelfOnlyReason(h?{custom:{[id]:{h}}}:{},racks,id);
  check(!!reason('notebook'),'笔记本高 184 mm，不能通过调整挂孔减少实际所需高度');
  check(!reason('notebook',161)&&!!reason('notebook',162),'孔下 168 mm 必须留 7 mm 余量');
  check(!!reason('penCase',0,[]),'无挂位时建议层板摆放');
  const narrow={...mixed,w:.2};
  check(!!reason('penCase',0,[narrow])&&!reason('penCase',0,[narrow,mixed]),'所选品类任一挂柜可用即可试挂');
  // 65 mm 商品加 4 mm 背卡：181 mm 柜刚好能挂。预判和实际挂点须一致。
  const travel={packing:G.checkedPacking({travel:{mode:'both',w:90,d:69,h:163,hole:12}})};
  for(const depth of [180,180.999999,181,182]){
   const wallRack={type:'wall',cat:2,size:1.8,w:1,d:depth/1000};
   wallRack.mount=G.mixedMount(wallRack);wallRack.levels=wallRack.mount.levels;
   const ok=depth>=181;
   check(!G.shelfOnlyReason({},[wallRack],'travel')===ok,'试挂深度预判 '+depth+' mm');
   check((G.hangPlan(travel,wallRack).output.length>0)===ok,'试挂深度实排 '+depth+' mm');
  }
  const hung=G.hangPlan(config,mixed);
  check(hung.output.length===16&&hung.free===24,'双面挂柜宽包装须跨位');
  check(hung.output.filter(r=>r.z>0).length===8&&hung.output.filter(r=>r.z<0).length===8,'挂柜正背面');
  const wider={...mixed,w:1.22};wider.mount=G.mixedMount(wider);
  check(G.hangPlan(config,wider).output.length===20,'单面两端预留后可用挂位须按柜宽变化');
  check(G.hangPlan({packing:{penCase:{...spec,h:232}}},mixed).output.length===0,'过高包装不得悬挂');
  check(G.hangPlan({packing:{penCase:{...spec,w:82}}},mixed).output.length===0,'不得缩放模型以通过校验');
  check(G.hangPlan({packing:{penCase:{...spec,d:82}}},mixed).output.length===0,'背卡厚度不可侵入商品');
  let invalid=false;
  try{G.checkedPacking({penCase:{...spec,hole:0}})}catch{invalid=true}
  check(invalid,'拒绝非法挂孔高度');
  const only=G.shelfCatalog({packing:{penCase:{...spec,mode:'hang'}}});
  check(!G.positions('real_center',4,only).output.some(row=>row.item.id==='penCase'),'仅挂款不能出现在层板');
  const wall=(x,y)=>({x,y,kind:'wall',w:1,d:.4,h:2,u:0,v:1,mixed:true});
  const center=(x,y)=>({...wall(x,y),kind:'island',d:.6,h:1.4});
  const marks=[wall(.194,5),wall(5.8,5),center(1.9,5),center(4.1,5)];
  const part={area:48,outline:P,rect:[0,0,6,8],marks,blocks:[],door,height:3.5};
  const cad={parts:[part],active:0,original:true,fit:'none',skipped:0,dimensions:3};
  const m=G.layout({...part,cad},{area:48,spacing:1.6});
  check(m.review.bad.size===0&&!G.obstruction(m,m.units[0]),'沿用图纸既有毫米误差');
  const edge=m.units[0],out=G.norm(G.minus(edge.c,m.units[1].c));
  check(G.obstruction(m,{...edge,c:G.plus(edge.c,G.mul(out,.001))}),'不能扩大越界');
  check(!G.obstruction(m,{...edge,c:G.plus(edge.c,G.mul(out,-.005))}),'允许向内纠正');
  check(G.obstruction(m,{...edge,id:'extra-4'}),'新增货架不得套用旧误差');
  const section=G.sectionCapacity(m,m.facing);
  check(section&&Math.abs(section.need-6.8)<1e-6,'计算目标所需的横断面宽度');
  const alt=G.reducedPreview(m,section,m.units[2]);
  check(alt&&alt.plan.info.count===3&&m.info.count===4,'减列预览不变更原图');
  check(G.restorePlacements(m,G.placements(alt.plan)).info.count===3,'可恢复减列布局');
 });
 console.log('门扇、店高、收银区、分层展台、挂摆试陈列、原位公差与减列预览通过。');
}
