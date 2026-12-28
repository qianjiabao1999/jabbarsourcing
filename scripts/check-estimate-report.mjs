import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const env={window:{}};
for (const file of ["order-subtotals","order-volume","estimate-report"]) vm.runInNewContext(readFileSync(new URL("../assets/"+file+".js",import.meta.url),"utf8"),env);
const {format,legacy}=env.window.jabbarEstimateReport;
const langs=["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const product="Notes: 买家原文",note="备注: 保留\nNotes: stay exactly as typed";
const d={dims:[60,40,30],unit:"cm",qty:25,per:0.072,total:1.8,buffer:1.89,kg:null,note};
const excel={kind:"order",file:"订单原文.xlsx",count:3,values:[4,3,5,2,140,null],amounts:[{currency:"USD",value:12.5},{currency:"",value:2}]};
for (let i=0;i<langs.length;i++){
  const l=langs[i],other=langs[(i+1)%langs.length],h=readFileSync(new URL("../"+(l==="zh"?"":l+"/")+"calculator/index.html",import.meta.url),"utf8");
  const t=JSON.parse(h.match(/var t = (.+);/)[1]), f=JSON.parse(h.match(/var feedback = (.+);/)[1]);
  const row=format(l,d,product),expectedLabels=[t.copyTitle,f.productLabel,f.sizeLabel,t.qty,t.perCbm,t.totalCbm,t.bufferCbm,t.container+" ("+t.bufferCbm+")",t.weightTotal,f.noteLabel];
  expectedLabels.forEach((v,j)=>assert(row.split("\n")[j].startsWith(v+(j?": ":""))));
  for(const data of [d,{...d,buffer:65,kg:0},{...d,buffer:200,kg:0.01},excel]){
    const saved=format(l,data,product),target=format(other,data,product),migrated=legacy(other,saved);
    assert.equal(migrated.split("\n")[0],target.split("\n")[0]);
    assert.equal(migrated.split("\n")[data===excel?9:7],target.split("\n")[data===excel?9:7]);
    assert(!migrated.includes("undefined"));assert.equal(legacy(l,saved),saved);
    if(data===excel) assert(migrated.includes(excel.file)); else {assert(migrated.includes(product));assert(migrated.endsWith(note));}
  }
  const mixed={...excel,values:[3,3,null,null,null,null],quantities:{fixtures:37,goods:20,other:6}};
  for(const code of [l,other]){
    const quantity=format(code,mixed,product).split("\n")[4];
    for(const n of [37,20,6])assert(quantity.includes(n.toLocaleString(code)),code+"：不同单位必须分别显示");
    assert(!quantity.includes((63).toLocaleString(code)),code+"：不同单位不可相加");
    assert.equal(format(code,{...mixed,quantities:{fixtures:-1,goods:20}},product),"");
  }
  const policy = env.window.JabbarOrderVolume.assess(l, 1, 1, 65);
  const part={...excel,values:[2,2,15,1,null,10],amounts:[{currency:"USD",value:20}],coveredRows:0,coverage:{weightRows:1,amountRows:1,cartonRows:1}};
  for (const target of [l,other]){
    const partialText=format(target,part,product).split("\n"), all=env.window.JabbarOrderVolume.templates[target];
    const fraction=(1).toLocaleString(target)+"/"+(2).toLocaleString(target);
    for(const j of [5,7,8]){
      assert(!partialText[j].startsWith(all[j]+": "),target+"：不可把已知小计说成总计");
      assert(partialText[j].includes(fraction),target+"：缺少小计覆盖行数");
    }
    assert(partialText[4].startsWith(all[4]+": "));
  }
  const exact = format(l,{...excel, coveredRows:1, values:[1,1,65,65,65,null]},product);
  assert(exact.includes(policy.bufferLabel) && exact.includes((68.25).toLocaleString(l)) && exact.includes(policy.coverage));
  assert(exact.includes("40HQ #2: <1%"), l + "：第二柜 0.25 m³ 不得标为 0%");
  for(const [pct, expected] of [[0,"0%"],[0.003,"<1%"],[0.99,"<1%"],[1,"1%"],[99,"99%"],[99.1,">99%"],[99.99999,">99%"],[100,"100%"]]) {
    assert.equal(env.window.JabbarOrderVolume.percentText(pct), expected);
  }
  for(const [net, expected] of [[67.9999,">99%"],[68,"100%"]]) {
    const manual = format(l,{...d,buffer:net},product);
    assert(manual.includes(expected), l + "：" + expected);
    if(l==="ar") assert(manual.includes("\u2066" + expected + "\u2069"));
  }
  const oldText = "Order analysis\nFile: raw-name.xlsx\nProduct rows: 2\nUnique products: 2\nTotal quantity: 400\nTotal cartons: Not provided\nTotal volume: 0.5 m³\nTotal weight: Not provided\nOrder value: Not provided\nContainer estimate: LCL / trial shipment · old scope";
  const safe = legacy(l,oldText);
  assert(safe.includes(policy.unavailable) && safe.includes("raw-name.xlsx") && !safe.includes("trial shipment"));
  assert.equal(legacy(l,safe),safe);
  assert.equal(legacy(other,"买家自写\nNotes: abc"),"买家自写\nNotes: abc");
  assert.equal(format(l,{...d,qty:-2},product),"");
}
for(const oldHelper of [undefined, {format:()=>"旧版报告"}]) {
  env.window.JabbarOrderVolume = oldHelper;
  assert(format("en",{...d,buffer:67.99},product).includes(">99%"));
  assert.equal(legacy("en","untouched"),"untouched");
}
console.log("十语人工与 Excel 估算模板、旧草稿迁移和用户原文检查通过。");
