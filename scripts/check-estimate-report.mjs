import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const env={window:{}};
vm.runInNewContext(readFileSync(new URL("../assets/estimate-report.js",import.meta.url),"utf8"),env);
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
  assert.equal(legacy(other,"买家自写\nNotes: abc"),"买家自写\nNotes: abc");
  assert.equal(format(l,{...d,qty:-2},product),"");
}
console.log("十语人工与 Excel 估算模板、旧草稿迁移和用户原文检查通过。");
