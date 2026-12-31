import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const self = {};
vm.runInNewContext(readFileSync(new URL("../assets/calculator-order-worker.js", import.meta.url), "utf8"), { self, Intl, Uint8Array, TextDecoder });

function parse(...rows) {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), "订单");
  const session = self.JabbarOrderWorkerCore.createSession();
  const { result, mapping, overrides, stockIssues, stockFormulas, quantityChoices } = session.parse(XLSX.write(wb, { type: "array" }), XLSX, "order.xlsx");
  return { ...result, mapping, stockIssues, stockFormulas, quantityChoices, remap: (changes, options) => session.remap({ ...mapping, ...changes }, { ...overrides, mappingConfirmed: true, ...options }).result };
}
function priced(result, amount) {
  assert.equal(result.metrics.amounts[0]?.value, amount);
  assert.equal(result.metrics.amounts[0].currency, "USD");
  assert(!Object.values(result.pending).some(Boolean), result.warnings.join(", "));
}
for (const label of [
  "Unit Price (USD/100 pcs)", "USD/100pcs", "Price per 100 units (USD)", "每百件单价 (USD)",
  "每100件价格 (USD)", "USD/100件", "100件单价（美元）", "Precio por 100 piezas (USD)",
  "سعر لكل ١٠٠ قطعة (USD)", "Prix par 100 pièces (USD)", "Preço por 100 unidades (USD)",
  "Цена за 100 шт. (USD)", "Preis pro 100 Stück (USD)", "Prezzo per 100 pezzi (USD)", "100 adet başına fiyat (USD)"
]) {
  priced(parse(["Product","Quantity (pcs)",label],["Cup",200,5]), 10);
}
const weight = ["Product","Quantity (pcs)","Total Weight (kg)","Unit Price (USD/kg)"];
priced(parse(weight,["Rope",10,54,3]),162);
for (const label of ["每公斤单价", "Precio por kg", "سعر لكل كغ", "Prix par kg", "Preço por kg",
  "Цена за кг", "Preis pro kg", "Prezzo per kg", "kg başına fiyat"]) {
  priced(parse([...weight.slice(0,3),label+" (USD)"],["Rope",10,54,3]),162);
}
priced(parse(["Product","Qty","Total Weight (g)","USD/kg"],["Rope",10,54000,3]),162);
for (const raw of ["USD 3 per kg","3 USD/kg","3美元/公斤","USD 3每千克"]) {
  priced(parse([...weight.slice(0,3),"Unit price"],["Rope",10,54,raw]),162);
}
priced(parse([...weight.slice(0,3),"每千克单价 (USD)"],["Rope",10,54,3]),162);
priced(parse(["Product","Qty","Unit Price (USD)"],["Cup",200,"5/100 pcs"]),10);
// 英文商品表也常用 item 指按件报价；不能把每百件误当成单件或接受未知单位。
priced(parse(["Product","Quantity (pcs)","Price per item (USD)"],["Cup",10,5],["Tray",4,4]),66);
priced(parse(["Product","Quantity (items)","Price per 100 items (USD)"],["Cup",200,5]),10);
const unknownBasis = parse(["Product","Quantity (pcs)","Price per item pack (USD)"],["Cup",10,5]);
assert(unknownBasis.pending.priceBasis && !unknownBasis.metrics.amounts.length);
for (const [header, raw] of [["Price (USD 100 kg)",3],["Price (USD/pc)","3/kg"],
  ["USD/kg","3/pc"],["Price (USD)","2/3"],["USD/100 pcs","5/10 pcs"]]) {
  const pending = parse([...weight.slice(0,3),header],["Rope",10,54,raw]);
  assert(!pending.metrics.amounts.length && (pending.pending.priceBasis || pending.pending.priceRange),header);
}
for (const label of ["Unit Price (USD/kg)", "Price (USD/100)", "Unit Price (USD/pair)", "Price (USD/0 pcs)"]) {
  const r = parse(["Product","Qty",label],["Rope",10,3]);
  assert(r.pending.priceBasis && !r.metrics.amounts.length, label);
}
for (const length of ["40–60","40 to 60","٤٠-٦٠","40~60 cm","40/60","40±2"]) {
  const r = parse(["Product","Cartons","Length (cm)","Width (cm)","Height (cm)"],["Cup",100,length,50,40]);
  assert.equal(r.metrics.volume,null);
  assert(r.issueCells.source_dimension_value_pending.includes("C2"),length);
}
const both = ["产品","数量","箱数","每箱重量(kg)","总重量(kg)","每箱体积(m³)","总体积(m³)"];
const clash = parse(both,["碗",240,10,12,1200,0.05,50]);
assert.equal(clash.metrics.weight,null);
assert.equal(clash.metrics.volume,null);
assert.equal(clash.metrics.knownVolume,null);
for (const cell of ["D2","E2","F2","G2"]) assert(clash.issueCells.source_total_pending.includes(cell));
assert.deepEqual(Array.from(clash.comparisons, c => [c.first, c.count, c.expected, c.second, c.total, c.unit]), [
  ["D2", 10, 120, "E2", 1200, "kg"], ["F2", 10, 0.5, "G2", 50, "m³"]
]);
const picked = clash.remap({ totalWeight:null,totalVolume:null });
assert.equal(picked.metrics.weight,120);
assert.equal(picked.metrics.volume,0.5);
assert.equal(picked.comparisons.length,0);
assert(!Object.values(picked.pending).some(Boolean));
const equal = parse(both,["碗",240,10,12,120,.05,.5]);
assert(!Object.values(equal.pending).some(Boolean));
const missing = parse(["Product","Qty","Unit Price","Currency"],["Cup",10,2,"USD"],["Bowl",20,2,null]);
assert(missing.pending.currency && missing.issueCells.source_currency_pending.includes("D3"));
assert.equal(missing.metrics.amounts.length,1);
assert.equal(missing.metrics.amounts[0].currency,"USD");
assert.equal(missing.metrics.amountRows,1);
assert.equal(missing.items[1].currency,null);
assert(missing.remap({}).pending.currency);
const dims = parse(["产品","箱数","长(cm)","宽(cm)","高(cm)","数量"],["杯子",10,60,40,30,20]);
assert(dims.pending.dimensionBasis);
assert.equal(dims.metrics.volume,null);
assert.equal(dims.remap({}, { dimensionBasis:"cartons" }).metrics.volume,0.72);
assert.equal(dims.remap({}, { dimensionBasis:"quantity" }).metrics.volume,1.44);
// 明确单件尺寸不得乘箱数，明确箱规不得回退到商品数量。
for (const prefix of ["Unit ","Item ","Product ","Per piece ","单件","商品"]) {
  const names = (prefix.endsWith(" ") ? ["Length","Width","Height"] : ["长度","宽度","高度"]).map(s=>prefix+s+" (cm)");
  const item=parse(["Product","Quantity (pcs)","Cartons",...names],["Cup",200,10,20,10,5]);
  assert(Math.abs(item.metrics.volume-0.2)<1e-10,prefix);
}
const sizes=["Carton Length (cm)","Carton Width (cm)","Carton Height (cm)"];
const missingBox=parse(["Product","Quantity",...sizes],["Cup",200,60,40,30]);
assert(missingBox.pending.packing && missingBox.metrics.volume===null);
const filled=parse(["Product","Quantity","PCS/CTN",...sizes],["Cup",200,20,60,40,30]);
assert.equal(filled.metrics.cartons,10);
assert.equal(filled.metrics.volume,0.72);
assert(filled.warnings.includes("cartons_from_pieces"));
for(const supplied of [null,0,2.5,"n/a"]){
  const r=parse(["Product","Qty","Cartons","PCS/CTN",...sizes],["Cup",supplied===null?201:200,supplied,20,60,40,30]);
  assert(r.pending.packing && r.metrics.volume===null);
}
const independent=parse(["Product","Quantity","Total volume (m³)",...sizes],["Cup",200,0.72,60,40,30]);
assert.equal(independent.metrics.quantity,200);
assert.equal(independent.metrics.volume,0.72);
assert.equal(independent.metrics.cartons,null);
for(const [key,v] of [["Total volume (m3)",72],["Volume per carton (m3)",0.72],["Unit volume (m3)",0.1]]) {
  const bad=parse(["Product","Quantity","Cartons",...sizes,key],["Cup",200,10,60,40,30,v]);
  assert(bad.pending.volumeConflict && bad.metrics.volume===null && bad.comparisons.length===1,key);
  assert.equal(bad.comparisons[0].expected,0.72);
  assert.equal(bad.remap({totalVolume:null,cartonVolume:null,unitVolume:null}).metrics.volume,0.72);
}
const partialBox=parse(["Product","Cartons",...sizes],["Cup",2.5,60,40,30]);
assert(partialBox.pending.packing && partialBox.metrics.volume===null);
for(const [label,value,perPack,expected] of [["Quantity (dozens)",10,null,120],["Quantity (pcs)","20 dozen",null,240],["Quantity (packs)",10,12,120],["数量（打）",10,null,120],["数量（包）",10,12,120]]){
  const r=parse(["Product",label,"Pieces per pack","Unit price (USD/pc)"],["Cup",value,perPack,2]);
  priced(r,expected*2);
  assert.equal(r.metrics.quantity,expected);
}
for(const [label,value] of [["Quantity (kg)",50],["Quantity (packs)",4],["Quantity","10 kg"],["Quantity (sets)",2]]) {
  const r=parse(["Product",label,"Unit price (USD/pc)"],["Cup",value,2]);
  assert(r.pending.quantityValue && r.metrics.amounts.length===0,label);
}
// 普通表同样检查储存值与显示格式。拒绝后重按“确认”也不能把原值送去询价。
for (const [column,valid,bad,kind] of [
  ["Quantity (pcs)",'0"件"',{v:20,z:'0"箱"'},"stockUnit"],
  ["Quantity (pcs)",'#,##0" pcs"',{v:10000,z:'0,"件"'},"stockScale"],
  ["Quantity (pcs)",'0.00',{v:20,z:'"$"0.00'},"currency"],
  ["Cartons",'0"箱"',{v:20,z:'0"件"'},"stockUnit"],
  ["PCS/CTN",'0" pcs"',{v:10000,z:'0,"pcs"'},"stockScale"],
  ["Pieces per pack",'0"件"',{v:20,z:'0" USD"'},"currency"]
]) {
  const r=parse(["Product",column],["Cup",{t:"n",v:20,z:valid}],["Plate",{t:"n",...bad}]);
  assert.equal(r.quantityIssues.length,1,column);
  assert.equal(r.quantityIssues[0].kind,kind,column);
  assert.equal(r.quantityIssues[0].address,"B3");
  assert(r.quantityIssues[0].raw.includes(String(bad.v)));
  const again=r.remap({});
  assert(again.pending.quantityValue || again.pending.packing);
  assert.equal(again.metrics.quantity,null);
  assert(!again.metrics.quantities);
}
for (const [column,piece,dozen] of [
  ["采购数量单位","件","打"],["Unit","pcs","dozen"],["Unidad","uds.","docenas"],["وحدة الكمية","قطعة","دستة"],
  ["Unité","pièces","douzaines"],["Unidade","un.","dúzias"],["Ед. изм.","шт.","дюж."],
  ["Mengeneinheit","Stk.","Dutzend"],["Unità","pz","dozzine"],["Birim","adet","düzine"]
]) {
  const r=parse(["Product","Quantity",column],["Socks",10,dozen],["Cup",50,piece]);
  assert.equal(r.mapping.qtyUnit,2,column);
  assert(!Object.values(r.pending).some(Boolean),column);
  assert.equal(r.metrics.quantity,null);
  assert.deepEqual({...r.metrics.quantities},{dozen:10,goods:50});
  assert.equal(r.metrics.quantityRows,2);
  assert.deepEqual(Array.from(r.items,i=>[i.quantity,i.orderUnit]),[[10,"dozen"],[50,"goods"]]);
}
for (const raw of ["case?",null,"kg","pack / pcs"]) {
  const r=parse(["Product","Quantity","UOM"],["Socks",10,raw],["Cup",50,"pcs"]);
  assert(r.pending.quantityValue);
  assert.equal(r.unitChecks[0].address,"C2");
  assert(r.remap({}).pending.quantityValue);
  const fixed=r.remap({},{orderUnits:{[r.unitChecks[0].id]:"pack"}});
  assert.equal(fixed.metrics.quantity,null);
  assert.deepEqual({...fixed.metrics.quantities},{pack:10,goods:50});
}
for (const [label,n,unit] of [["Qty (pcs)",10,"dozen"],["Quantity","10 dozen","pcs"],["Qty",1.5,"packs"]]) {
  assert(parse(["Product",label,"Unit"],["Cup",n,unit]).pending.quantityValue);
}
for(const price of ["USD 20/pc","USD 20/100pcs","20 per 100 pcs"]){
  const conflict=parse(["Product","Quantity","Unit","Price"],["Cup",10,"dozen",price]);
  assert(conflict.pending.quantityValue && !conflict.metrics.amounts.length,price);
}
for(const title of ["Page Total","Sub-total","本页合计","第1页小计（件）","Zwischensumme"]){
  const order=(n)=>parse(["Product","Quantity","Unit"],["Cup",10,"pcs"],["Bowl",30,"pcs"],[title,n,"pcs"]);
  assert.equal(order(40).metrics.quantity,40);
  const mismatch=order(41);
  assert(mismatch.pending.quantityValue && mismatch.pending.summaryRows);
  assert.equal(mismatch.metrics.quantity,null);
  assert.equal(mismatch.quantityIssues[0].address,"B4");
  assert.equal(parse(["SKU","Product","Quantity"],["Ax",title,3]).metrics.quantity,3);
  assert.equal(parse(["Product","Quantity","Notes"],["A",3,title]).metrics.quantity,3);
}
for(const label of ["Quantity (pcs)","Quantity (pz)","Quantity (Stk.)","Quantity (uds.)"]){
  const order=parse(["Product",label,"Unit"],["Cup",10,null],["Bowl",30,"pcs"]);
  assert.deepEqual({...order.metrics.quantities},{goods:40});
}
assert.deepEqual({...parse(["Product","Qty"],["Cup",{t:"n",v:10,z:'0" 件"'}]).metrics.quantities},{goods:10});
assert(parse(["Product","Qty"],["Cup","10 pcs unclear"]).pending.quantityValue);
const columns=["Product","Quantity (pcs)","Quantity (pcs)"];
for(const [left,right] of [[10,100],[100,10]]){
  const ambiguous=parse(columns,["Cup",left,right],["Plate",right,left],["Total",110,110]);
  assert(ambiguous.pending.quantityColumn && ambiguous.pending.quantityValue);
  assert.equal(ambiguous.mapping.qty,undefined);
  assert.equal(ambiguous.metrics.quantity,null);
  assert(ambiguous.remap({}).pending.quantityColumn,"不选列不能跳过确认");
  assert.deepEqual(Array.from(ambiguous.quantityChoices,c=>[c.address,c.sample,c.total]),[["B2",String(left),110],["C2",String(right),110]]);
  for(const [index,first] of [[1,left],[2,right]]){
    const resolved=ambiguous.remap({qty:index});
    assert(!resolved.pending.quantityColumn);
    assert.equal(resolved.metrics.quantity,110);
    assert.equal(resolved.items[0].quantity,first);
  }
}
const same=parse(columns,["A",10,10],["B",20,20]);
assert.equal(same.quantityChoices.length,0);
assert.equal(same.metrics.quantity,30);
assert.equal(parse(columns,["A",10,{t:"n",v:10,z:"0.00"}]).quantityChoices.length,0);
const misleading=parse(columns,["A",10,{t:"n",v:10000,z:'0,"件"'}]);
assert(misleading.pending.quantityColumn);
assert.equal(misleading.quantityChoices[1].total,null);
assert(misleading.remap({qty:2}).pending.quantityValue);
assert.equal(misleading.remap({qty:1}).metrics.quantity,10);
assert.equal(parse(["商品","件数","数量"],["Cup",1,10]).quantityChoices.length,0);
assert.equal(parse(["商品","辅助数量","数量"],["Cup",null,10]).quantityChoices.length,0);
assert.equal(parse(["Product","Qty (pcs)","Qty (dozen)"],["Cup",10,10]).quantityChoices.length,2);
for(const unit of ["Unidad de medida","Unité de mesure","Unidade de medida","Unità di misura","Ölçü birimi","وحدة القياس"]){
  assert.equal(parse(["Product","Quantity",unit],["Cup",1,"cm"]).mapping.dimensionUnit,2,unit);
  assert.equal(parse(["Product","Quantity",unit],["Cup",1,"dozen"]).mapping.qtyUnit,2,unit);
}
for(const [sym,code] of [["R$","BRL"],["C$","CAD"],["A$","AUD"],["HK$","HKD"],["US$","USD"]]){
  const r=parse(["Product","Qty","Unit price ("+sym+")"],["Cup",20,4]);
  assert.equal(r.metrics.amounts[0]?.currency,code,sym);
  assert.equal(r.metrics.amounts[0]?.value,80);
}
for(const cur of [""," (USD)"]){
  const wb=XLSX.utils.book_new();
  const s=XLSX.utils.aoa_to_sheet([["Product","Quantity","Unit price"+cur],["Cup",20,5]]);
  s.C2.z='"€" #,##0.00';
  XLSX.utils.book_append_sheet(wb,s,"商品");
  const { result:r }=self.JabbarOrderWorkerCore.createSession().parse(XLSX.write(wb,{type:"array"}),XLSX,"test.xlsx");
  if(cur) assert(r.pending.currency && !r.metrics.amounts.length);
  else assert(r.metrics.amounts[0]?.currency==="EUR" && r.metrics.amounts[0].value===100);
}
const detailHeader = ["Product","Quantity (pcs)","Cartons","Pieces per carton","Unit price (USD)",...sizes];
const item = ["Cup",240,10,24,2,60,40,30];
function variant(column, raw) {
  const row = [...item];
  row[0] = "Bottle";
  row[column] = raw;
  return parse(detailHeader, item, row);
}
for (const [index, cell] of [[5,"F3"],[6,"G3"],[7,"H3"]]) {
  const r = variant(index, 0);
  assert(r.pending.dimensionValue && r.issueCells.source_dimension_value_pending.includes(cell), cell);
  assert.equal(r.metrics.volume,null);
  assert.equal(r.metrics.knownVolume,0.72);
  assert.equal(r.metrics.volumeRows,1);
}
for (const [index, raw] of [[2,"10 kg"],[2,"10 pcs"],[3,"24 kg"],[3,"24 ctn"]]) {
  const r = variant(index, raw);
  assert(r.pending.packing && !r.metrics.amounts.length,raw);
  assert(r.issueCells.source_packing_pending.includes(index === 2 ? "C3" : "D3"));
}
for (const unit of ["ctns","boxes","箱","cajas","كراتين","cartons","caixas","коробок","Kartons","cartoni","koli"]) priced(variant(2,"10 "+unit),960);
for (const unit of ["件","pcs","piezas","قطعة","pièces","unidades","шт.","Stück","pezzi","adet"]) {
  priced(variant(3,"24 "+unit),960);
  const r = parse(["Product","Quantity ("+unit+")","Unit price (USD)"],["Cup",2.5,2]);
  assert(r.pending.quantityValue && !r.metrics.amounts.length, unit);
}
for (const price of ["10%","10％","١٠٪",{t:"n",v:0.1,z:"0.00%"}]) {
  const r = variant(4,price);
  assert(r.pending.percent && !r.metrics.amounts.length && r.issueCells.source_percent_pending.includes("E3"));
  assert.equal(r.items[1].amount,null);
}
for (const header of ["Price per carton (USD)", "Amount (USD)"]) {
  const r = parse(["Product","Cartons",header],["Cup",10,{t:"n",v:0.1,z:"0%"}]);
  assert(r.pending.percent && !r.metrics.amounts.length && r.issueCells.source_percent_pending.includes("C2"), header);
}
const textPrice = variant(4,"0.125");
assert(textPrice.pending.numericFormat && textPrice.issueCells.numeric_format_pending.includes("E3"));
assert.equal(textPrice.numericExamples[0].raw,"0.125");
priced(variant(4,0.125),510);

// 日期是 Excel 序列数，百分比底层也是数字；不能误算成件数、箱数或体积。
const serial = {t:"n",v:46023,z:"m/d/yy"};
const pctCell = {t:"n",v:2,z:"0%"};
for (const raw of [serial,pctCell,{t:"n",v:0.5,z:"hh:mm"},"20%","３５％","٢٥٪"]) {
  for (const field of ["Quantity","Cartons","Length (cm)","Total Weight (kg)","Total Volume (m3)"]) {
    const r = parse(["Product",field,"Unit Price (USD)"],["Cup",raw,2]);
    assert(r.pending.cellFormat && r.issueCells.source_format_pending.includes("B2"),field);
    for (const k of ["quantity","cartons","weight","volume","amount"]) assert.equal(r.items[0][k], null, field+" "+k);
  }
}
for (const label of ["Amount (USD)","Unit price (USD)"]) {
  const r = parse(["Product","Quantity",label],["Cup",10,serial]);
  assert(r.pending.cellFormat && !r.metrics.amounts.length && r.issueCells.source_format_pending.includes("C2"));
}
for (const raw of ["1 23","1  2","10\n20","1\n234","20\t10","1,23.45","1.23,45","1.2.3,50","1,2,3.45","1.2.3","1,,234"]) {
  const r = parse(["Product","Quantity","Unit price (USD)","Total Volume (m3)"],["Cup",raw,raw,raw]);
  assert.equal(r.metrics.quantity,null,raw);
  assert(!r.metrics.amounts.length && r.metrics.volume === null && r.pending.numericFormat,raw);
}
for (const [q, price, amount] of [["１２","１．５０",18],["1 234","1,5",1851],["١٬٢٣٤","٢٫٥",3085],
  ["1 234","1.234,56",1234*1234.56],["1 234","1,234.56",1234*1234.56],["1 000 000","3,5",3500000]]) {
  priced(parse(["Product","Quantity","Unit Price (USD)"],["Cup",q,price]),amount);
}
for (const v of ["0.125","1,234"]) {
  const r = parse(["Product","Quantity","Unit Volume (m³)","Total Weight (kg)"],["Cup",2,v,v]);
  assert(r.pending.numericFormat && r.metrics.knownVolume===null && r.metrics.weight===null);
}
for (const sep of [",","\t"]) {
  const csv = [["Product","SKU","Quantity","Unit Price (USD)"],["Cup","00013","10",'"1,20"']].map(r=>r.join(sep)).join("\r\n");
  const r = self.JabbarOrderWorkerCore.createSession().parse(Buffer.from(csv),XLSX,sep===","?"buyer.csv":"buyer.tsv").result;
  priced(r,12);
  assert.equal(r.items[0].sku,"00013");
}
// 隐藏页在排除后不得经工作表选择器、默认项或重新计算带入。
for (const hidden of [0,1,2]) {
  const book = XLSX.utils.book_new();
  for (const [name,n] of [["Archive",10800],["Confirmed",120]]) {
    XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet([["Product","Quantity (pcs)"],["Cup",n]]),name);
  }
  XLSX.utils.book_set_sheet_visibility(book,0,hidden);
  const session = self.JabbarOrderWorkerCore.createSession();
  const initial = session.parse(XLSX.write(book,{type:"array"}),XLSX,"multi.xlsx");
  if (hidden) {
    assert.equal(initial.sheetNames.join(","),"Confirmed");
    assert.equal(initial.result.metrics.quantity,120);
    assert.throws(()=>session.selectSheet("Archive",XLSX),/sheet_not_available/);
  } else {
    assert(initial.result.pending.sheet);
    const chosen = session.selectSheet("Confirmed",XLSX);
    assert(!session.remap(chosen.mapping,{...chosen.overrides,confirmedSheet:chosen.sheetName}).result.pending.sheet);
  }
}
const mixed = parse(["Product","Cartons","Quantity (pcs)","Total Weight (kg)","Total Volume (m3)"],
  ["Cups",10,100,"12 kg/CTN","0.05 m³/CTN"]);
assert(mixed.pending.measure && mixed.pending.volumeConflict && mixed.pending.weightConflict);
assert.equal(mixed.metrics.volume,null);
assert.equal(mixed.metrics.weight,null);
assert(mixed.remap({},{}).pending.measure);
for (const check of mixed.basisChecks) {
  assert.equal(check.value,check.fields[0] === "totalWeight" ? 12 : 0.05);
  assert.equal(check.factors.join(","),"1,10");
  assert.equal(check.totals[1],check.value * 10);
}
for (const i of [0,1]) {
  const measures = Object.fromEntries(mixed.basisChecks.map(c=>[c.id,c.fields[i]]));
  const r = mixed.remap({},{measures});
  assert.equal(r.metrics.weight,i ? 120 : 12);
  assert.equal(r.metrics.volume,i ? .5 : .05);
  assert(!Object.values(r.pending).some(Boolean));
}
const codes = parse(["Product","SKU","Quantity"],["Mug",{t:"n",v:13,z:"00000"},12],["Mug","13",15]);
assert.equal(codes.items[0].sku,"00013");
assert.equal(codes.metrics.uniqueProducts,2);
const prefixCodes=parse(["Product","SKU","Quantity"],["Mug",{t:"n",v:123,z:'"ABC-"000'},10],["Mug",{t:"n",v:123,z:'"DEF-"000'},50]);
assert.deepEqual(Array.from(prefixCodes.items,i=>i.sku),["ABC-123","DEF-123"]);
assert.equal(prefixCodes.metrics.quantity,60);
assert.equal(prefixCodes.metrics.uniqueProducts,2);
assert(!Object.values(prefixCodes.pending).some(Boolean));
const web = url => ({ t:"s",v:"Open item",l:{Target:url} });
const itemURL="https://example.org/items?id=12&variant=blue";
const linked=parse(["Product","Quantity","Product link"],
  ["Cup",12,web(itemURL)],
  ["Glass",3,{...web(itemURL),v:"https://example.org/other"}],
  [web("https://example.org/not-a-product-link"),2,""]);
assert.equal(linked.items[0].referenceUrl,itemURL);
assert.equal(linked.items[0].differentLink,"");
assert.equal(linked.items[1].referenceUrl,itemURL);
assert.equal(linked.items[1].differentLink,"https://example.org/other");
assert.equal(linked.items[2].referenceUrl,"");

// 实际导出表头由同一份十语文案生成。换列、改页签名或从旧文件复制时也不能用陈列数替代采购数。
const [, ...catalog] = readFileSync(new URL("./store-planner/messages.tsv",import.meta.url),"utf8").trim().split("\n").map(line=>line.split("\t"));
for(let locale=1;locale<=10;locale++){
  const t=Object.fromEntries(catalog.map(([key,...values])=>[key,values[locale-1]]));
  // 同一型号多种宽度：不能将规格混为一款，也不能把货架规格当装箱尺寸。
  const fixtures = [
    [t.modelCode,t.modelType,t.dimensions+" (mm)",t.plannedQty,t.stockOrder,t.stockNotes],
    ["CAD-MIXED-WALL","Wall","1000 × 375 × 2180",32,32,"North"],
    ["CAD-MIXED-WALL","Wall","1200 × 375 × 2180",4,4],
    ["CAD-MIXED-WALL","Wall","800 × 375 × 2180",1,1],
    ["—",t.reserveTill,"—",1,90],
    ["RESERVED-CHECKOUT","Renamed","—",1,80],
    ["—",t.checkout,"—",1,2],
    ["—",t.endAccessory,"900 × 360 mm",3,3]
  ];
  for (const reverse of [false,true]) {
    const lines=fixtures.map(line=>reverse ? [...line,...Array(6-line.length).fill(null)].reverse() : line);
    const shelf=parse(["Jabbar Sourcing  /  "+t.stockFixtures],["36"],[t.stockComment],...lines);
    assert.equal(shelf.metrics.quantity,42,JSON.stringify(shelf.stockIssues));
    assert.deepEqual({...shelf.metrics.quantities},{fixtures:42});
    assert.equal(shelf.metrics.uniqueProducts,5);
    assert.equal(shelf.metrics.volume,null);
    assert.equal(shelf.items.length,5);
    assert.deepEqual(Array.from(shelf.items,x=>x.quantity),[32,4,1,2,3]);
    for(const [i,width] of [1000,1200,800].entries()){
      assert.equal(shelf.items[i].product,"Wall · "+width+"×375×2180 mm");
      assert.equal(shelf.items[i].sku,"CAD-MIXED-WALL");
    }
    assert.equal(shelf.items[0].memo,"North");
    assert.equal(shelf.items[3].product,t.checkout);
    assert.equal(shelf.items[4].product,t.endAccessory+" · "+(t.endAccessory==="ملحقات الأطراف"?"W×D: ":"")+"900×360 mm");
  }
  const badSpec=parse(["Jabbar Sourcing  /  "+t.stockFixtures],[],[],fixtures[0],fixtures[1],
    ["CAD-MIXED-WALL","Wall","?",1,4]);
  assert(badSpec.pending.quantityValue);
  assert.equal(badSpec.remap({},{excludeStockIssues:true}).metrics.quantity,32);
  const imported=(...lines)=>parse(["Jabbar Sourcing  /  "+t.stockFixtures],[],[],...lines);
  const translated=imported(fixtures[0],["A","وحدة حائط","1000 × 375 × 2180",1,2],["A","Wall","1000 × 375 × 2180",1,4]);
  assert.equal(translated.items[0].product,"وحدة حائط · W×D×H: 1000×375×2180 mm");
  assert.equal(translated.items[0].fixtureSize,"1000×375×2180 mm");
  assert.equal(translated.metrics.uniqueProducts,1,"只是品名语言不同，规格与编号相同仍为同一款");
  assert.equal(translated.metrics.quantity,6);
  for(const [code,title,dims] of [["A","Wall","0×375×2180"],["B","Wall","1000×375"],["—",t.endAccessory,"—"]]){
    assert(imported(fixtures[0],fixtures[1],[code,title,dims,1,4]).pending.quantityValue);
  }
  assert.equal(imported(fixtures[0],["POS-02",t.checkout,"—",1,2]).metrics.quantity,2);
  assert.equal(imported(fixtures[0],fixtures[1],["CAD-MIXED-WALL","Wall","０１０００ × ٣٧٥ × 2180 mm",1,3]).metrics.uniqueProducts,1);
  assert.equal(imported([...fixtures[0],t.modelCode],fixtures[1]).metrics.quantity,null);
  assert.equal(imported(fixtures[0].map((v,i)=>i===2?t.stockReview:v),fixtures[1]).metrics.quantity,null);
  for(const goods of [false,true]){
    const name=goods?t.stockSummary:t.stockFixtures;
    const header=[t.modelCode,goods?t.stockGoods:t.modelType,goods?t.stockRackCount:t.plannedQty,t.stockOrder,t.stockNotes];
    if(goods)header.push(t.stockSample);
    const test=(cols,first=20,second=12)=>{
      const make=(id,q)=>cols.map(c=>[id,"Bottle",8,q,"",76][c]);
      return parse(["Jabbar Sourcing  /  "+name],["36"],[t.stockComment],cols.map(i=>header[i]),make("X",first),make("Y",second));
    };
    const cols=header.map((_,i)=>i);
    const extra=line=>parse(["Jabbar Sourcing  /  "+name],[],[],header,["X","Bottle",8,32,"合计"],line);
    for(const title of ["合计","Grand Total","Итого","المجموع"]){
      const subtotal=extra(["—",title,null,{t:"n",f:"SUM(D5:D5)",v:32}]);
      assert.equal(subtotal.metrics.quantity,32);
      assert.equal(subtotal.items.length,1);
    }
    for(const title of ["总计（件）","采购合计","Total (pcs)","TOTAL QTY","Total (uds.)","المجموع (قطعة)","Total (pièces)","Total (un.)","Итого (шт.)","Gesamt (Stk.)","Totale (pz)","Toplam (adet)"]){
      const sum=extra([null,title,null,{t:"n",f:"SUM($D$5:$D$5)",v:32}]);
      assert.equal(sum.metrics.quantity,32,title);
      assert.equal(sum.items.length,1,title);
    }
    assert.equal(extra(["ABC","Total (pcs)",null,4]).metrics.quantity,36);
    const localPage=["本页小计（件）","Page Total","Total de la página","إجمالي الصفحة","Total de la page",
      "Total da página","Итого по странице","Seitensumme","Totale pagina","Sayfa toplamı"][locale-1];
    for (const title of ["本页合计","Sub-total",localPage]) {
      const sum=extra([null,title,null,32]);
      assert.equal(sum.metrics.quantity,32,title);
      assert.equal(sum.items.length,1,title);
      assert.deepEqual({...sum.metrics.quantities},goods?{goods:32}:{fixtures:32});
      const mismatch=extra([null,title,null,33]);
      assert(mismatch.pending.quantityValue,title);
      assert(!mismatch.metrics.quantities);
      assert.equal(mismatch.stockIssues[0].kind,"possibleTotal");
    }
    assert.equal(extra(["X2","Total Care",null,14,"合计"]).metrics.quantity,46);
    assert.equal(extra([3,"Total Care",null,14,"合计"]).metrics.quantity,46);
    for (const [id,title,qty] of [["003","合计（件）",32],[3,"Total (pcs)",33],["#３","合计",32],["٣","المجموع (قطعة)",32],
      [null,"3、合计（件）",32],["No. 03 Total (pcs)",null,32]]) {
      const numbered=extra([id,title,null,qty]);
      assert.equal(numbered.stockIssues[0]?.kind,"possibleTotal");
      assert.equal(numbered.stockIssues[0]?.address,"D6");
      assert.equal(numbered.metrics.quantity,null);
      assert.equal(numbered.remap({},{excludeStockIssues:true}).metrics.quantity,32);
    }
    const coded=parse(["Jabbar Sourcing  /  "+name],[],[],header,
      [{t:"n",v:123,z:'"ABC-"000'},"Cup",1,10],[{t:"n",v:123,z:'"DEF-"000'},"Cup",1,50]);
    assert.deepEqual(Array.from(coded.items,x=>x.sku),["ABC-123","DEF-123"]);
    assert.equal(coded.metrics.uniqueProducts,2);
    assert.equal(coded.metrics.quantity,60);
    for(const id of [{t:"n",v:12345,z:"0,"},{t:"n",v:123,z:"0%"},{t:"n",v:123,z:'"123"0,'},
      {t:"n",v:123,z:'"123"'},{t:"n",v:123,z:"0.00E+00"},1234567890123456]){
      const ambiguous=extra([id,"Cup",1,50]);
      assert.equal(ambiguous.stockIssues[0]?.kind,"skuFormat");
      assert.equal(ambiguous.stockIssues[0]?.address,"A6");
      assert.equal(ambiguous.metrics.quantity,null);
      assert.equal(ambiguous.remap({},{excludeStockIssues:true}).metrics.quantity,32);
    }
    assert.equal(extra(["001234567890123456","Cup",1,50]).items[1].sku,"001234567890123456");
    for (const [placeholder,title] of [[null,"采购总计（件）"],["-","合计（件）"],["--","总采购量（件）"],
      ["–","计划采购量合计"],["/","Total Qty (pcs)"],["—","TOTAL ORDER QTY"],["","الإجمالي (قطعة)"],
      ["#","货架合计（节）"],["","Combined Total"]]) {
      const total=extra([placeholder,title,null,32]);
      assert.equal(total.metrics.quantity,32,title);
      assert.equal(total.items.length,1,title);
    }
    for (const title of ["合计","总采购量（件）","Grand Total Qty","Total","小计","合计（箱）","Total price"]) {
      const mismatch=extra([null,title,null,42]);
      assert.equal(mismatch.stockIssues[0]?.kind,"possibleTotal",title);
      assert.equal(mismatch.metrics.quantity,null);
      assert.equal(mismatch.remap({},{excludeStockIssues:true}).metrics.quantity,32);
    }
    for (const [f,v] of [["SUM(D5:D5)",12],["SUM(C5:C5)",32],["SUM(D4:D8)",32]]) {
      const mismatch=extra(["—","Total (pcs)",null,{t:"n",f,v}]);
      assert(mismatch.pending.quantityValue);
      assert.equal(mismatch.remap({},{excludeStockIssues:true}).metrics.quantity,32);
    }
    const blankLine=extra([null,null,null,32]);
    assert(blankLine.pending.quantityValue);
    assert.equal(blankLine.remap({},{excludeStockIssues:true}).metrics.quantity,32);
    assert(test(cols,"2件未确认",3).pending.quantityValue);
    const piece=["件","pcs","uds.","قطعة","pièces","un.","шт.","Stk.","pz","adet"][locale-1];
    const rack=["节","fixtures","muebles","وحدة رفوف","meubles","móveis","секц.","Regale","scaffali","raf"][locale-1];
    for(const qty of goods ? ["2 pcs","2件","2 "+piece] : ["2节","2 "+rack]){
      assert.equal(test(cols,qty,3).metrics.quantity,5,qty);
    }
    for(const qty of goods ? ["2节","2 "+rack] : ["2件","2 pcs","2 "+piece]){
      const mismatch=test(cols,qty,3);
      assert.equal(mismatch.stockIssues[0]?.kind,"stockUnit",qty);
      assert.equal(mismatch.stockIssues[0].raw,qty);
      assert.equal(mismatch.metrics.quantity,null);
      assert.equal(mismatch.remap({},{excludeStockIssues:true}).metrics.quantity,3);
    }
    assert.equal(test(cols,{t:"n",v:2,z:'0" '+(goods?piece:rack)+'"'},3).metrics.quantity,5);
    assert.equal(test(cols,{t:"n",v:2,z:'0" '+(goods?rack:piece)+'"'},3).stockIssues[0]?.kind,"stockUnit");
    for (const z of ['0;0;"-"',"###"]) assert.equal(test(cols,{t:"n",v:0,z},3).metrics.quantity,3);
    for (const z of ['#,0" pcs"',';;;']) assert.equal(test(cols,{t:"n",v:123,z},3).stockIssues[0]?.kind,"stockScale");
    // 带隐藏行的原生工作簿必须明确选范围；备注只跟随所在行，工作表间不能混合数量。
    const wb=XLSX.utils.book_new();
    const makeSheet=(title,head,...lines)=>XLSX.utils.aoa_to_sheet([["Jabbar Sourcing  /  "+title],["36"],[t.stockComment],head,...lines]);
    const blank=goods?t.stockFixtures:t.stockSummary;
    const other=[t.modelCode,goods?t.modelType:t.stockGoods,goods?t.plannedQty:t.stockRackCount,t.stockOrder,t.stockNotes];
    if(!goods)other.push(t.stockSample);
    XLSX.utils.book_append_sheet(wb,makeSheet(blank,other,["Z","Blank",88,null,"",60]),"Empty");
    const page=makeSheet(name,header,["A","Bottle",8,10,"Blue",76],["B","Bag",9,200,"Red",52]);
    page["!rows"]=[];page["!rows"][5]={hidden:true};
    XLSX.utils.book_append_sheet(wb,page,"Selected");
    const session=self.JabbarOrderWorkerCore.createSession();
    const workbook=XLSX.write(wb,{type:"array",cellStyles:true});
    const sample=session.parse(workbook,XLSX,"stock.xlsx");
    assert(sample.contentKey);
    assert(sample.sheetContentKey);
    const copy=self.JabbarOrderWorkerCore.createSession();
    const renamed=copy.parse(new Uint8Array(workbook),XLSX,"stock (1).xlsx");
    assert.equal(renamed.contentKey,sample.contentKey);
    assert.equal(renamed.sheetContentKey,sample.sheetContentKey);
    const blankCopy=copy.selectSheet("Empty",XLSX);
    assert.equal(blankCopy.contentKey,sample.contentKey);
    assert.notEqual(blankCopy.sheetContentKey,sample.sheetContentKey);
    assert.equal(copy.selectSheet("Selected",XLSX).sheetContentKey,sample.sheetContentKey);
    wb.Props={Author:"QA",CreatedDate:new Date("2024-01-02T00:00:00Z")};
    const rewrapped=copy.parse(XLSX.write(wb,{type:"array",compression:true,cellStyles:true}),XLSX,"saved.xlsx");
    assert.notEqual(rewrapped.contentKey,sample.contentKey);
    assert.equal(rewrapped.sheetContentKey,sample.sheetContentKey);
    page.D5.v=15;
    const modified=copy.parse(XLSX.write(wb,{type:"array",cellStyles:true}),XLSX,"stock.xlsx");
    assert.notEqual(modified.contentKey,sample.contentKey);
    assert.notEqual(modified.sheetContentKey,sample.sheetContentKey);
    assert.equal(sample.sheetName,"Selected");assert.equal(sample.stockHidden.length,1);
    assert.equal(sample.stockTotal,210);assert(sample.result.pending.stockVisibility);
    for(const [stockVisibility,total] of [["visible",10],["all",210]]){
      const {result,contentKey,sheetContentKey}=session.remap(sample.mapping,{...sample.overrides,stockVisibility,confirmedSheet:sample.sheetName});
      assert.equal(contentKey,sample.contentKey);
      assert.equal(sheetContentKey,sample.sheetContentKey);
      assert.equal(result.metrics.quantity,total);assert(!result.pending.stockVisibility);
      assert.equal(result.items[0].memo,"Blue");
      if(stockVisibility==="all")assert.equal(result.items[1].memo,"Red");
    }
    const notesBook=XLSX.utils.book_new(), notesSession=self.JabbarOrderWorkerCore.createSession();
    const noteHead=[...header,t.stockNotes];
    const duplicate=(id,qty,a,b)=>[id,"Glass",8,qty,a,...(goods?[76]:[]),b];
    const notesSheet=makeSheet(name,noteHead,duplicate("A",10,"Blue","No logo"),duplicate("B",20,"Red",{t:"e",v:7}));
    XLSX.utils.book_append_sheet(notesBook,notesSheet,"Colors");
    const exactNote="🧑🏽‍💼".repeat(32), longNote=exactNote+" · Label";
    XLSX.utils.book_append_sheet(notesBook,makeSheet(name,noteHead,duplicate("C",44,exactNote,longNote)),"More");
    const initial=notesSession.parse(XLSX.write(notesBook,{type:"array"}),XLSX,"notes.xlsx","Colors");
    assert(initial.result.pending.stockNotes);
    assert.equal(initial.stockNoteColumn,null);
    assert.equal(initial.result.items[0].memo,undefined);
    const tail=noteHead.length-1;
    assert.deepEqual(Array.from(initial.stockNoteColumns,c=>[c.index,c.column,c.preview]),
      [[4,"E","Blue"],[tail,goods?"G":"F","No logo"]]);
    const selectNotes=(stockNoteColumn,confirmedSheet="Colors",excludeStockIssues=false)=>
      notesSession.remap(initial.mapping,{...initial.overrides,confirmedSheet,stockNoteColumn,excludeStockIssues});
    for (const unexpected of ["",null,0,2,99,4.5,"4"]) assert(selectNotes(unexpected).result.pending.stockNotes);
    const colors=selectNotes(4);
    assert.equal(colors.sheetContentKey,initial.sheetContentKey);
    assert(!colors.result.pending.stockNotes);
    assert.equal(colors.stockNoteColumn,4);
    assert.equal(colors.result.metrics.quantity,30);
    assert.deepEqual(Array.from(colors.result.items,x=>x.memo),["Blue","Red"]);
    const labels=selectNotes(tail);
    assert.equal(labels.sheetContentKey,initial.sheetContentKey);
    assert.equal(labels.stockIssues[0]?.address,goods?"G6":"F6");
    assert.equal(labels.result.metrics.quantity,null);
    const partial=selectNotes(tail,"Colors",true);
    assert.equal(partial.result.metrics.quantity,10);
    assert.equal(partial.result.items[0].memo,"No logo");
    const skipped=selectNotes(-1);
    assert.equal(skipped.sheetContentKey,initial.sheetContentKey);
    assert.equal(skipped.stockNoteColumn,-1);
    assert.equal(skipped.result.metrics.quantity,30);
    assert(!skipped.result.pending.stockNotes);
    assert(skipped.result.items.every(x=>x.memo==null));
    assert.equal(selectNotes(4).result.items[0].memo,"Blue");
    assert(selectNotes(null).result.pending.stockNotes);
    const more=notesSession.selectSheet("More",XLSX);
    assert(more.result.pending.stockNotes);
    assert.equal(more.stockNoteColumns[0].preview,exactNote);
    assert.equal(more.stockNoteColumns[1].preview,"🧑🏽‍💼".repeat(31)+"…");
    assert(selectNotes(4).result.pending.stockNotes);
    assert.equal(selectNotes(4,"More").result.items[0].memo,exactNote);
    assert.equal(selectNotes(tail,"More").result.items[0].memo,longNote);
    assert(notesSession.selectSheet("Colors",XLSX).result.pending.stockNotes);
    if(locale===1){
      // 不以汇总值替代原表。备注、行序、未选择的列、公式、链接与隐藏标识均可能影响报价。
      function keyOf(edit=()=>{}) {
        const a=duplicate("A",10,"Blue","No logo"), b=duplicate("B",20,"Red","No print");
        const sheet=makeSheet(name,noteHead,a,b);
        edit(sheet);
        const book=XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book,sheet,"Saved");
        const state=copy.parse(XLSX.write(book,{type:"array",cellStyles:true}),XLSX,"test.xlsx");
        return state.sheetContentKey;
      }
      const key=keyOf();
      for(const change of [
        sheet=>{sheet.D5.v=11;sheet.D6.v=19;},
        sheet=>{sheet.A5.v="C";},
        sheet=>{sheet.B5.v="Plate";},
        sheet=>{sheet.E5.v="Yellow";},
        sheet=>{sheet[(goods?"G":"F")+"5"].v="No tag";},
        sheet=>{sheet.C4.v="Other";},
        sheet=>{sheet.D5.z='0"套"';},
        sheet=>{sheet.D5.f="5+5";},
        sheet=>{sheet.B5.l={Target:"https://example.invalid/item"};},
        sheet=>{sheet["!rows"]=[];sheet["!rows"][4]={hidden:true};},
        sheet=>{for(const col of "ABCDEF") [sheet[col+"5"],sheet[col+"6"]]=[sheet[col+"6"],sheet[col+"5"]];}
      ]) assert.notEqual(keyOf(change),key,String(change));
    }
    for(const order of [cols,[...cols].reverse()]){
      const file=test(order);
      assert.equal(file.mapping.qty,order.indexOf(3),name);
      assert.equal(file.mapping.product,order.indexOf(1),name);
      assert.equal(file.metrics.quantity,32,name);
      assert.equal(file.metrics.volume,null);
      assert.equal(file.remap({qty:order.indexOf(2)}).metrics.quantity,32);
      assert.equal(test(order,null,null).metrics.quantity,null);
      assert.equal(test(order,0,3).metrics.quantity,3);
      assert.equal(test(order,null,12).metrics.quantity,12);
      assert(test(order,"abc",3).pending.quantityValue);
      for (const invalid of [1.5,0.0001,1000000,"1.5",{t:"e",v:7,f:"5/0"},{t:"n",f:"3*4"}]) {
        const issue=test(order,invalid,24);
        assert(issue.pending.quantityValue,name+" 不能把异常采购格当作空白或有效数量");
        assert.equal(issue.metrics.quantity,null);
        assert.equal(issue.remap({},{excludeStockIssues:true}).metrics.quantity,24);
      }
      const saved=test(order,999999,{t:"n",f:"3*2",v:6});
      assert(saved.pending.quantityValue);
      assert.equal(saved.metrics.quantity,null);
      const address=String.fromCharCode(65+order.indexOf(3))+"6";
      assert.equal(saved.stockFormulas[0].address,address);
      assert.equal(saved.remap({},{confirmedSheet:"订单",savedCells:[address]}).metrics.quantity,1000005);
      assert.equal(saved.remap({},{confirmedSheet:"其他",savedCells:[address]}).metrics.quantity,null);
      assert.equal(saved.remap({},{excludeStockIssues:true}).metrics.quantity,999999);
      const zero=test(order,32,{t:"n",f:"C6*2",v:0});
      assert.equal(zero.stockFormulas[0]?.quantity,0);
      assert.equal(zero.metrics.quantity,null);
      assert.equal(zero.remap({},{confirmedSheet:"订单",savedCells:[address]}).metrics.quantity,32);
      for (const z of ['"$"0.00','[$€-407]#,##0.00','"USD "0.00','0.00" руб."','0.00" د.إ"','0" ريال"','0.00 "TL"']){
        const money=test(order,{t:"n",v:10,z},50);
        assert.equal(money.stockIssues[0]?.kind,"currency",z);
        assert(money.pending.quantityValue);
        assert.equal(money.remap({},{excludeStockIssues:true}).metrics.quantity,50);
      }
      for (const z of ['0"箱"','0"打"','0" kg"','0" Cartons"','0" Dozen"']) {
        const wrong=test(order,{t:"n",v:50,z},32);
        assert.equal(wrong.stockIssues[0]?.kind,"stockUnit",z);
        assert.equal(wrong.metrics.quantity,null);
        assert.equal(wrong.remap({},{excludeStockIssues:true}).metrics.quantity,32);
      }
      for (const z of [goods?'0"节"':'0"件"',goods?'0"fixtures"':'0" pcs"','0"套"']) {
        const conflict=test(order,{t:"n",v:50,z},32);
        assert.equal(conflict.stockIssues[0]?.kind,"stockUnit",z);
        assert.equal(conflict.metrics.quantity,null);
        assert.equal(conflict.remap({},{excludeStockIssues:true}).metrics.quantity,32);
      }
      for (const z of [goods?'0,"件"':'0,"节"','0,','"10"0']) {
        const scaled=test(order,{t:"n",v:10000,z},32);
        assert.equal(scaled.stockIssues[0]?.kind,"stockScale",z);
        assert.equal(scaled.metrics.quantity,null);
        assert.equal(scaled.remap({},{excludeStockIssues:true}).metrics.quantity,32);
      }
      for (const z of [goods?'0" pcs"':'0" fixtures"',goods?'0"件"':'0"节"','#,##0','000000']) {
        assert.equal(test(order,{t:"n",v:1000,z},50).metrics.quantity,1050,z);
      }
    }
    const badFields=extra([{t:"e",v:23},"Glass",8,50,{t:"e",v:7}]);
    assert.equal(badFields.stockIssues.map(c=>c.address).join(),"A6,E6");
    assert.equal(badFields.remap({},{excludeStockIssues:true}).metrics.quantity,32);
    assert.equal(extra([null,"Glass",8,50,null]).metrics.quantity,82);
    assert.equal(test(cols.filter(i=>i!==3)).metrics.quantity,null);
    assert.equal(test([...cols,3]).metrics.quantity,null);
    assert.equal(parse(["Jabbar Sourcing  /  "+t.stockByRack],[],[],header,["X","Bottle",8,76]).metrics.quantity,null);
  }
}
console.log("十语备货清单核对通过：只读计划采购量，缺列或重名时不猜测。");
console.log("计价基数、装箱单位、整数件数、百分比、数字歧义、箱规区间、合计冲突、缺失币种和尺寸含义核对通过。");
