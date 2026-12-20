import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";
import { chromium, webkit } from "playwright";

const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const url = (lang, page) => base + (lang === "zh" ? "" : "/" + lang) + "/" + page + "/";
const header = ["Product","Quantity","Cartons","Length (m)","Width (cm)","Height (cm)","Total Amount","Currency"];
const valid = [header,["Cup","۸",400,1,50,40,100,"₦"],["Plate","١٢",0,1,50,40,200,"CNY"]];
const invalid = [header.map(x => x === "Width (cm)" ? "Width" : x),valid[1],["Plate","TBD",0,1,50,40,200,"local credit"]];
function fixture(name, rows) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "Order");
  return { name, mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer:Buffer.from(XLSX.write(book,{type:"base64",bookType:"xlsx"}),"base64") };
}

// Check each problem independently as well as the combined browser fixture.
const self = {};
vm.runInNewContext(readFileSync(new URL("../assets/calculator-order-worker.js",import.meta.url),"utf8"),{self,Intl,Uint8Array,TextDecoder});
function analyze(rows) {
  const {name,buffer} = fixture("cases.xlsx",rows);
  return self.JabbarOrderWorkerCore.createSession().parse(buffer,XLSX,name).result;
}
for (const [quantity,want] of [["۱٬۲۳۴٫۵",1234.5],["١٫٢٣٤",1.234],["۵ pcs",5],["10–20",null],["١٢٬٣٤",null],["TBD",null]]) {
  const r=analyze([header,["Item",quantity,1,1,50,40,50,"NGN"]]);
  assert.equal(r.metrics.quantity,want);
  assert.equal(r.issueCells.source_quantity_pending.includes("B2"),want===null);
}
for (const [currency,value] of [["NGN","NGN"],["₦","NGN"],["USD","USD"],["XYZ",null],["local credit",null]]) {
  const r=analyze([header,["Item",2,1,1,50,40,50,currency]]);
  assert.equal(r.metrics.amounts[0]?.currency || null,value);
  assert.equal(r.issueCells.source_currency_pending.includes("H2"),value===null);
}
for (const [w,h,v] of [["Width (cm)","Height (mm)",8],["Width","Height (cm)",null],["Width (ft)","Height (cm)",null]]) {
  const r=analyze([header.map((x,i)=>i===4?w:i===5?h:x),["Item",8,400,1,50,40,50,"NGN"]]);
  assert.equal(r.metrics.volume,v);
  assert.equal(r.issueCells.source_dimension_pending.includes("E2"),v===null);
}
const conflicting=analyze([header.map((x,i)=>i===6?"Total Amount (USD)":x),["Item",1,1,1,50,40,10,"NGN"]]);
assert.equal(conflicting.metrics.amounts.length,0); assert(conflicting.issueCells.source_currency_pending.includes("H2"));
for (const [label,amount] of [["Total Amount","100 USDT"],["Total Amount (USDT)",100],["Total Amount","100 韩元"]]) {
  const r=analyze([header.map((x,i)=>i===6?label:x),["Item",1,1,1,50,40,amount,null]]);
  assert.equal(r.metrics.amounts.length,0); assert(r.pending.currency);
}

const mixed = [["Product","Quantity","Unit Weight (g)","Total Weight (kg)","Unit Volume (cm3)","Total Volume (m3)"],
  ["Plate",2,500,1,2500,0.005],["Cup",10,500,null,2500,null]];
const pack = [["Product","Cartons","Quantity per carton","Unit price (USD)"],["Cup",10,24,2]];
const byCarton = [["Product","Quantity","Cartons","Unit price per carton (USD)"],["Cup",240,10,24]];
const mixedResult = analyze(mixed);
assert.equal(mixedResult.metrics.weight,6);
assert(Math.abs(mixedResult.metrics.volume - 0.030) < 1e-10);
assert.equal(mixedResult.items[0].weightUnit,"kg");
assert.equal(mixedResult.items[1].weightUnit,"g");
assert.equal(mixedResult.items[1].volumeUnit,"cm3");
for (const [rows,amount] of [[pack,480],[byCarton,240]]) {
  const r=analyze(rows);
  assert.equal(r.metrics.quantity,240);
  assert.equal(r.metrics.cartons,10);
  assert.equal(r.metrics.amounts[0].value,amount);
  assert.equal(r.metrics.amounts[0].currency,"USD");
  assert(!Object.values(r.pending).some(Boolean));
}
const localizedPacking=[
  ["每箱件数","每箱单价"],["Qty per CTN","Price per CTN"],["Unidades por caja","Precio por caja"],
  ["عدد القطع في الكرتون","سعر الكرتون"],["Quantité par carton","Prix par carton"],["Unidades por caixa","Preço por caixa"],
  ["Штук в коробке","Цена за коробку"],["Stück pro Karton","Preis pro Karton"],
  ["Pezzi per cartone","Prezzo per cartone"],["Koli içi adet","Koli fiyatı"]];
for(const [units,price] of localizedPacking){
  const r=analyze([["Product","Cartons",units,price+" (USD)"],["Cup",10,24,24]]);
  assert.equal(r.metrics.quantity,240,units);
  assert.equal(r.metrics.amounts[0]?.value,240,price);
  assert.equal(r.metrics.amounts[0]?.currency,"USD");
}
const withoutCartons=[byCarton[0],["Cup",240,null,24]];
for (const rows of [withoutCartons,[byCarton[0],["Cup",240,0,24]],[pack[0],["Cup",0,24,2]],
  [pack[0],["Cup",2.5,24,2]],[byCarton[0].concat("Amount (USD)"),["Cup",240,10,24,480]],
  [byCarton[0].concat("Unit price (USD)"),["Cup",240,10,24,2]]]){
  const r=analyze(rows);
  assert.equal(r.metrics.amounts.length,0);
  assert(r.pending.packing && r.issueCells.source_packing_pending.length);
}
const mismatch=analyze([["Product","Qty","Cartons","PCS/CTN","Unit volume (L)"],["Cup",240,10,22,1]]);
assert.equal(mismatch.metrics.volume,null);
assert(mismatch.issueCells.source_packing_pending.includes("D2"));
const separated=analyze([["Product","Qty","CTNS","Unit price (USD)","Price/CTN (EUR)"],
  ["Plate",240,10,2,null],["Cup",300,10,null,24]]);
assert.equal(JSON.stringify(separated.metrics.amounts),JSON.stringify([{currency:"EUR",value:240},{currency:"USD",value:480}]));
const inline=analyze([["Product","Qty","Unit Weight","Unit Volume"],["Cup",2,"٥٠٠g","2500cm³"]]);
assert.equal(inline.metrics.weight,1);assert.equal(inline.metrics.volume,0.005);
const measure=analyze([["Product","Qty","Total Weight (kg)","Total Volume (mm3)"],["Cup",10,6,12000]]);
assert.equal(measure.metrics.weight,6);
assert.equal(measure.metrics.volume,null);assert(measure.issueCells.source_measure_pending.includes("D2"));
const ambiguous=analyze([["Product","Qty","Unit Weight","Total Weight (kg)"],["Cup",10,500,null]]);
assert.equal(ambiguous.metrics.weight,null);assert(ambiguous.issueCells.source_measure_pending.includes("C2"));

const byBox = [["Product","Qty","Cartons","Weight per carton (kg)","Volume per carton (m3)"],["Cup",240,10,12,0.05]];
const partial = [["Product","Qty","Unit price (USD)","Unit weight (kg)"],["Cup",10,2,1],["Plate",5,null,null]];
const conflict = [["Product","Qty","Unit price (USD)","Amount (USD)"],["Cup",240,3,100]];
const negative = [["Product","Qty","Unit price (USD)"],["Cup",10,2],["Plate",-1,5]];
const range = [["Product","Qty","Unit price (USD)"],["Cup",10,"2-3"]];
const boxes=analyze(byBox);
assert.equal(boxes.metrics.weight,120);
assert.equal(boxes.metrics.volume,0.5);
assert(!Object.values(boxes.pending).some(Boolean));
for (const [price,weight,volume] of [
  ["Unit price (USD/CTN)","kg/box","Volume (m³/box)"],
  ["USD/CTN","kg/CTN","CBM/CTN"],
  ["Price (USD per box)","Weight (kg/carton)","m³/carton"],
  ["单价 (USD/箱)","重量 (kg/箱)","体积 (m³/箱)"]
]) {
  const r=analyze([["Product","CTNS","PCS per box",price,weight,volume],["Cup",10,24,24,12,0.05]]);
  assert.equal(r.metrics.quantity,240,price);
  assert.equal(r.metrics.amounts[0]?.value,240,price);
  assert.equal(r.metrics.weight,120,weight);
  assert.equal(r.metrics.volume,0.5,volume);
  assert(!Object.values(r.pending).some(Boolean),price);
}
assert.equal(analyze(partial).metrics.weightRows,1);
assert.equal(analyze(partial).metrics.amountRows,1);
assert(analyze(conflict).pending.priceConflict);
assert(!analyze(conflict).warnings.includes("subtotal_mismatch"));
assert.equal(analyze(range).metrics.amounts.length,0);
const boxColumns=[
  ["每箱重量","每箱体积"],["Weight per carton","Volume per carton"],["Peso por caja","Volumen por caja"],
  ["وزن الكرتون","حجم الكرتون"],["Poids par carton","Volume par carton"],["Peso por caixa","Volume por caixa"],
  ["Вес коробки","Объём коробки"],["Gewicht pro Karton","Volumen pro Karton"],
  ["Peso per cartone","Volume per cartone"],["Koli ağırlığı","Koli hacmi"]
];
function packedRows(lang){
  const [weight,volume]=boxColumns[locales.indexOf(lang)];
  return [["Product","Qty","Cartons",weight+" (kg)",volume+" (m³)"],["Cup",240,10,12,0.05]];
}
for(const lang of locales){
  const r=analyze(packedRows(lang));
  assert.equal(r.metrics.weight,120,lang);assert.equal(r.metrics.volume,0.5,lang);
  assert(!Object.values(r.pending).some(Boolean),lang);
}
for(const count of [null,0,1.5,"TBD"]){
  const r=analyze([byBox[0],["Cup",240,count,12,0.05]]);
  assert.equal(r.metrics.weight,null);assert.equal(r.metrics.volume,null);
  assert(r.issueCells.source_packing_pending.includes("D2"));
}
for(const v of ["2-3","2 – 3","٢ إلى ٣","2 至 3","USD 2 ~ USD 3","$2/$3","2 to 3","2 — 3"]){
  const r=analyze([range[0],["Cup",10,v]]);
  assert.equal(r.metrics.amounts.length,0,v);
  assert(r.issueCells.source_price_pending.includes("C2"),v);
  assert(!r.warnings.includes("amount_value_pending"),v);
}
for(const v of ["USD 2.50", "2.5", "2.5e0",2.5]){
  assert.equal(analyze([range[0],["Cup",10,v]]).metrics.amounts[0].value,25);
}
const explicitZero=analyze([partial[0],partial[1],["Plate",5,0,0]]);
const uncertainBox=analyze([byBox[0],["Cup",240,10,"12–15 kg","0.05 ~ 0.08 m³"]]);
assert.equal(uncertainBox.metrics.weight,null);
assert.equal(uncertainBox.metrics.volume,null);
assert.equal(uncertainBox.issueCells.source_measure_pending.join(","),"D2,E2");
const scientificBox=analyze([byBox[0],["Cup",240,10,"12 kg","5e-2 m3"]]);
assert.equal(scientificBox.metrics.volume,0.5);
assert.equal(scientificBox.metrics.weight,120);
assert(!Object.values(scientificBox.pending).some(Boolean));
assert.equal(explicitZero.metrics.weightRows,2);
assert.equal(explicitZero.metrics.amountRows,2);
const mixedCarton=analyze([["Product","Quantity","Cartons","Unit weight (g)","Weight per carton (kg)","Total weight (kg)","Unit volume (L)","Volume per carton (cm3)","Total volume (m3)"],
  ["A",10,1,500,null,null,1,null,null],["B",20,2,null,1,null,null,2500,null],["C",240,10,null,12,120,null,50000,0.5]]);
assert.equal(mixedCarton.metrics.weight,127);
assert.equal(mixedCarton.metrics.volume,0.515);
const good = fixture("confirmed-units.xlsx",valid);
const bad = fixture("verify-sources.xlsx",invalid);
async function verify(browser, width, lang) {
  const ctx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce"});
  try {
    const writes=[],errors=[];
    await ctx.route("**/*",route=>{
      const req=route.request();
      if (!["GET","HEAD"].includes(req.method())) {writes.push(req.method());return route.abort();}
      return new URL(req.url()).origin===base ? route.continue() : route.abort();
    });
    const p=await ctx.newPage(); p.setDefaultTimeout(15000); p.on("pageerror",e=>errors.push(e.message));
    const openTool=async()=>{
      await p.goto(url(lang,"calculator"),{waitUntil:"domcontentloaded"});
      await p.locator('[data-calculator-mode="excel"]').click();
      if (await p.locator("[data-order-load]").count()) await p.locator("[data-order-load]").click();
    };
    await openTool();
    const upload=async f=>{
      await p.locator("[data-order-file]").setInputFiles(f);
      await p.waitForFunction(name=>window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.fileName===name &&
        document.querySelector("[data-order-analyzer]").getAttribute("aria-busy")!=="true",f.name);
    };
    const warning=p.locator(".order-analyzer__warnings");
    const link=p.locator("[data-order-inquiry]");
    const plain=p.locator("[data-order-plain]");
    const topQuote = p.locator("header.site-nav .site-nav-quote:visible").first();
    // 冲突预览必须把每箱原值、箱数与合计分开；下拉选项和页面显示一致。
    await upload(fixture("conflict.xlsx", [
      ["Product","Cartons","Quantity (pcs)","Total Weight (kg)","Total Volume (m3)"],
      ["Cup",10,100,"12 kg/CTN","0.05 m³/CTN"]
    ]));
    assert(await link.isHidden());
    assert(await p.locator("[data-order-export]").isDisabled());
    const checks=p.locator("[data-measure-check]");
    assert.equal(await checks.count(),2);
    const observed=await p.locator(".order-basis-preview").evaluateAll(nodes=>nodes.map(n=>
      [...n.querySelectorAll("bdi")].map(v=>v.textContent)));
    const examples=await p.evaluate(()=>{
      const n=value=>value.toLocaleString(document.documentElement.lang);
      return [[12,120,"kg"],[.05,.5,"m³"]].map(([a,b,u])=>[
        n(a)+" "+u,n(a)+" "+u+" × "+n(10)+" = "+n(b)+" "+u
      ]);
    });
    assert.deepEqual(observed,examples);
    for(const [i,formula] of examples.entries()) {
      const options=await checks.nth(i).locator("option").allTextContents();
      assert(options[1].includes(formula[0]) && options[2].includes(formula[1]));
    }
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    for (const [name, rows, amount] of [
      ["per100", [["Product","Quantity (pcs)","Unit Price (USD/100 pcs)"],["Cup",200,5]], 10],
      ["inlineKg", [["Product","Qty","Total Weight (kg)","Unit Price"],["Rope",10,54,"USD 3 per kg"]], 162],
      ["byWeight", [["Product","Qty","Total Weight (kg)","Unit Price (USD/kg)"],["Rope",10,54,3]], 162]
    ]) {
      await upload(fixture(name+".xlsx", rows));
      assert.equal(await p.evaluate(()=>window.JABBAR_ORDER_ANALYZER_QA.lastResult.result.metrics.amounts[0].value),amount);
      const total = await p.evaluate(n=>"USD "+n.toLocaleString(document.documentElement.lang),amount);
      assert(!(await warning.innerText()).match(/price_by_|undefined|\{n\}/));
      await topQuote.click();
      const preview = p.locator("#quote-contents");
      await preview.waitFor();
      assert((await preview.innerText()).includes(total), lang+" 确认框须显示正确金额");
      await p.locator("[data-quote-attach]").click();
      await p.waitForURL(url(lang,"inquiry"));
      assert((await p.locator(".inquiry-estimate-text").textContent()).includes(total),lang+" 正确单价进入询价");
      await p.evaluate(()=>sessionStorage.clear());
      await openTool();
    }
    for (const [name,rows,cell] of [["no-cartons",withoutCartons,"D2"],["unknown-unit",[["Product","Quantity","Total weight (oz)"],["Cup",10,2]],"C2"],
      ["dateQty",[["Product","Quantity","Unit Price (USD)"],["Lamp",{t:"n",v:46023,z:"m/d/yy"},3]],"B2"],
      ["mixedPrice",[["Product","Quantity","Unit Price (USD)"],["Lamp",10,"1,23.45"]],"C2"],
      ["qtyLines",[["Product","Quantity","Unit Price (USD)"],["Lamp","10\n20",3]],"B2"],
      ["badMeasures",[["Product","Qty","Total volume (m³)","Total weight (kg)"],["Lamp",10,{t:"n",v:0.5,z:"0%"},"0,125"]],"C2"],
      ["byWeightMissing",[["Product","Qty","Unit Price (USD/kg)"],["Rope",10,3]],"C2"],
      ["conflictingBasis",[["Product","Qty","Unit Price (USD/pc)","Total Weight (kg)"],["Rope",10,"3/kg",54]],"C2"],
      ["mixedCurrency",[["Product","Qty","Unit Price","Currency"],["Cup",10,2,"USD"],["Bowl",20,2,null]],"D3"],
      ["dimensions",[["产品","箱数","长(cm)","宽(cm)","高(cm)"],["杯子",10,60,40,30]],"C2"],
      ["sizeRange",[["Product","Cartons","Length (cm)","Width (cm)","Height (cm)"],["Cup",100,"40–60",50,40]],"C2"],
      ["badTotals",[["产品","箱数","每箱重量(kg)","总重量(kg)","每箱体积(m³)","总体积(m³)"],["碗",10,12,1200,.05,50]],"D2"],
      ["range",range,"C2"],["mismatch",conflict,"D2"],["negative",negative,"B3"]]) {
      await upload(fixture(name+".xlsx",rows));
      assert((await warning.innerText()).includes(cell),lang+" "+name+" "+cell);
      if (["dateQty","qtyLines","mixedPrice","badMeasures"].includes(name)) {
        const review = await p.locator("[data-order-analyzer]").evaluate(el => el.__jabbarOrderAnalyzer.copy.needsReview);
        const values = await p.locator(".order-analyzer__metric strong").allInnerTexts();
        for (const i of name === "badMeasures" ? [4,5] : name === "mixedPrice" ? [6] : [2,6]) {
          assert.equal(values[i],review,lang+" "+name+" 数值未经核对不可当作合计");
        }
        assert(await p.locator(".order-analyzer__import").isHidden(),lang + "：待核对的明细不能带入询价");
      }
      if (["badTotals","sizeRange","dimensions","byWeightMissing"].includes(name)) {
        const values = await p.locator(".order-analyzer__metric strong").allInnerTexts();
        const indices = name === "badTotals" ? [4,5] : name === "byWeightMissing" ? [6] : [4];
        const review = await p.locator("[data-order-analyzer]").evaluate(el => el.__jabbarOrderAnalyzer.copy.needsReview);
        for (const i of indices) assert(values[i] && values[i] === review, lang+" "+name+" 须标记待确认");
      }
      if (name === "badTotals" || name === "mixedCurrency") {
        const lines = await warning.locator(".order-analyzer__comparison").allInnerTexts();
        const [n, a, b, v, w, money] = await p.evaluate(() => [10, 120, 1200, .5, 50, 40].map(x=>x.toLocaleString(document.documentElement.lang)));
        if (name === "badTotals") {
          assert.deepEqual(lines, ["C2 × "+n+" = "+a+" kg ≠ D2 = "+b+" kg", "E2 × "+n+" = "+v+" m³ ≠ F2 = "+w+" m³"]);
        } else {
          assert(lines.length === 1 && lines[0].includes(money) && !lines[0].includes("CNY"));
        }
      }
      assert(await p.locator("[data-order-export]").isDisabled());
      assert.equal(await link.getAttribute("href"),null);
      assert.equal(await link.getAttribute("aria-disabled"),"true");
      assert(await plain.isVisible());
      assert(!/source_\w+_pending|undefined/.test(await warning.innerText()));
      await link.evaluate(el=>el.click());
      assert.equal(await p.evaluate(()=>sessionStorage.getItem("jabbarCalcResult")),null);
      if(name==="dimensions"){
        await p.locator("[data-order-basis]").selectOption("cartons");
        await p.locator("[data-order-apply]").click();
        await p.waitForFunction(()=>!document.querySelector("[data-order-export]").disabled);
        assert.equal(await p.evaluate(()=>window.JABBAR_ORDER_ANALYZER_QA.lastResult.result.metrics.volume),.72);
        assert(await link.isVisible());
      }
      if(name==="mismatch"){
        // 折扣时明确保留供应商小计，忽略与其不一致的单价；改变列后重新核算。
        await p.locator('[data-order-column][data-column-index="2"]').selectOption("");
        await p.locator("[data-order-apply]").click();
        await p.waitForFunction(()=>!document.querySelector("[data-order-export]").disabled);
        assert.equal(await p.evaluate(()=>window.JABBAR_ORDER_ANALYZER_QA.lastResult.result.metrics.amounts[0].value),100);
        assert(await link.isVisible() && !await plain.isVisible());
        const mapping=p.locator("[data-order-mapping]");
        await mapping.locator("summary").click();
        await p.locator('[data-order-column][data-column-index="3"]').selectOption("");
        assert.equal(await link.getAttribute("href"),null);
        assert(await plain.isVisible() && await p.locator("[data-order-export]").isDisabled());
        await p.locator('[data-order-column][data-column-index="2"]').selectOption("unitPrice");
        await p.locator("[data-order-apply]").click();
        await p.waitForFunction(()=>!document.querySelector("[data-order-export]").disabled);
        assert.equal(await p.evaluate(()=>window.JABBAR_ORDER_ANALYZER_QA.lastResult.result.metrics.amounts[0].value),720);
        assert(await link.isVisible() && !await plain.isVisible());
      }
      if(name==="negative"){
        await plain.click();await p.waitForURL(url(lang,"inquiry"));
        await p.locator("[data-direct-inquiry-ready]").waitFor();
        assert.equal(await p.locator(".inquiry-estimate-text").count(),0);
        assert.equal(await p.locator("[name=product]").inputValue(),"");
        await openTool();
        continue;
      }
      await p.locator("[data-order-clear]").click();
    }
    await upload(bad);
    for (const ref of ["B3","E2","H3"]) assert((await warning.innerText()).includes(ref),ref);
    assert.equal(await p.locator("[data-order-export]").isDisabled(),true);
    assert.equal(await link.getAttribute("href"),null); assert.equal(await link.getAttribute("aria-disabled"),"true");
    await link.evaluate(el=>el.click()); assert.equal(p.url(),url(lang,"calculator"));
    await p.locator("[data-order-clear]").click();
    await upload(good);
    const metrics=await p.evaluate(()=>window.JABBAR_ORDER_ANALYZER_QA.lastResult.result.metrics);
    assert.equal(metrics.quantity,20); assert.equal(metrics.volume,80); assert.equal(metrics.volumeRows,2);
    assert.deepEqual(metrics.amounts,[{currency:"CNY",value:200},{currency:"NGN",value:100}]);
    assert.equal(await p.locator("[data-order-export]").isDisabled(),false);
    // Check actual report drawing and PNG creation, not just an internal metric.
    if (lang==="ar" || lang==="en") {
      await p.evaluate(()=>{
        const original=CanvasRenderingContext2D.prototype.fillText;
        window.drawnOrderText=[];
        CanvasRenderingContext2D.prototype.fillText=function(t,...args){window.drawnOrderText.push(String(t));return original.call(this,t,...args);};
      });
      const done=p.waitForEvent("download"); await p.locator("[data-order-export]").click(); await done;
      const drawn=await p.evaluate(()=>window.drawnOrderText.join("\n"));
      assert(drawn.includes("NGN") && drawn.includes("CNY") && drawn.includes("m³"));
    }
    await link.click(); await p.waitForURL(url(lang,"inquiry"));
    const report=p.locator(".inquiry-estimate-text"); await report.waitFor({state:"attached"});
    const terms=await p.evaluate(lang=>{
      const n=v=>v.toLocaleString(document.documentElement.lang), qty=window.JabbarOrderVolume.templates[lang][4];
      return [qty+": "+n(20),n(80)+" m³","NGN "+n(100),"CNY "+n(200)];
    },lang);
    const actual=await report.textContent();
    for (const term of [good.name,...terms]) assert(actual.includes(term),lang+" missing "+term+" in "+actual);
    for (const [name,rows,value] of [["mixed",mixed,null],["per-piece",pack,480],["per-carton",byCarton,240],
      ["box-measures",packedRows(lang),null],["partial",partial,null]]) {
      // 每张表模拟一次新会话，不沿用上张表的可恢复草稿。
      await p.evaluate(()=>sessionStorage.clear());
      await openTool();
      const file=fixture(name+".xlsx",rows);
      await upload(file);
      const expected=await p.evaluate(({lang,value,name})=>{
        const n=v=>v.toLocaleString(document.documentElement.lang), qty=window.JabbarOrderVolume.templates[lang][4];
        if(name==="box-measures")return [n(120)+" kg",n(0.5)+" m³"];
        if(name==="partial")return [n(10)+" kg","USD "+n(20),n(1)+"/"+n(2)];
        return value?[qty+": "+n(240),"USD "+n(value)]:[n(6)+" kg",n(0.03)+" m³"];
      },{lang,value,name});
      assert(!await p.locator("[data-order-export]").isDisabled());
      const labels=await p.locator(".order-analyzer__metric > span").allTextContents();
      if(name==="partial")for(const index of [5,6])assert(labels[index].includes(expected[2]),lang+" 小计应包含 1/2");
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),lang+" 订单汇总不溢出");
      if (["zh","en","ar"].includes(lang)) {
        await p.evaluate(()=>{
          const original=CanvasRenderingContext2D.prototype.fillText;
          window.drawnOrderText=[];
          CanvasRenderingContext2D.prototype.fillText=function(t,...args){window.drawnOrderText.push(String(t));return original.call(this,t,...args);};
        });
        const [download]=await Promise.all([p.waitForEvent("download"),p.locator("[data-order-export]").click()]);
        assert.equal(await download.failure(),null);
        const drawn=await p.evaluate(()=>window.drawnOrderText.join(" ").replace(/\s+/g," "));
        const numbers=name==="box-measures"?["120 kg","0.5 m³"]:name==="partial"?["10 kg","USD 20","1/2"]:
          value?["USD",String(value)]:["6","kg","0.03","m³"];
        for(const number of numbers){
          const rendered=drawn.replace(/[٠-٩]/g,x=>String(x.charCodeAt(0)-1632)).replace(/[٫,]/g,".");
          assert(rendered.includes(number),lang+" "+name+" 导出缺少 "+number+"："+drawn.slice(0,320));
        }
      }
      await link.click();await p.waitForURL(url(lang,"inquiry"));
      await report.waitFor({state:"attached"});
      const summary=await report.textContent();
      for(const term of [file.name,...expected])assert(summary.includes(term),lang+" "+name+" 缺少 "+term+"："+summary);
      if(name==="partial"){
        for(const i of [5,6])assert(summary.includes(labels[i]+":"),lang+" 页面与询价小计口径一致");
        const next=locales[(locales.indexOf(lang)+1)%locales.length];
        await p.locator(".site-nav-language > summary").click();
        await p.locator('.site-nav-language a[lang="'+(next==="zh"?"zh-CN":next)+'"]').click();
        await p.waitForURL(url(next,"inquiry"));
        const switched=await report.textContent();
        const fraction=await p.evaluate(()=>[1,2].map(v=>v.toLocaleString(document.documentElement.lang)).join("/"));
        assert.equal(switched.split(fraction).length-1,2,next+" 换语后金额与重量仍标明覆盖行数");
        assert(switched.includes("USD") && !switched.includes(labels[5]+":"),next+" 小计标题应切换语言");
      }
    }
    assert.deepEqual(writes,[]); assert.deepEqual(errors,[]);
  } finally {await ctx.close();}
}
await Promise.all([[chromium,1280],[webkit,390]].map(async ([engine,width])=>{
  const b=await engine.launch();
  try {
    for(const lang of locales) {
      await verify(b,width,lang);
      console.log("%s %dpx %s：计量、计价、异常阻断和小计换语已核对",engine.name(),width,lang);
    }
  } finally {await b.close();}
}));
