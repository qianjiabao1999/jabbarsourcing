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
    await p.goto(url(lang,"calculator"),{waitUntil:"domcontentloaded"});
    await p.locator('[data-calculator-mode="excel"]').click();
    if (await p.locator("[data-order-load]").count()) await p.locator("[data-order-load]").click();
    const upload=async f=>{
      await p.locator("[data-order-file]").setInputFiles(f);
      await p.waitForFunction(name=>window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.fileName===name &&
        document.querySelector("[data-order-analyzer]").getAttribute("aria-busy")!=="true",f.name);
    };
    await upload(bad);
    const warning=p.locator(".order-analyzer__warnings");
    for (const ref of ["B3","E2","H3"]) assert((await warning.innerText()).includes(ref),ref);
    assert.equal(await p.locator("[data-order-export]").isDisabled(),true);
    const link=p.locator("[data-order-inquiry]");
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
    assert.deepEqual(writes,[]); assert.deepEqual(errors,[]);
  } finally {await ctx.close();}
}
await Promise.all([[chromium,1280],[webkit,390]].map(async ([engine,width])=>{
  const b=await engine.launch();
  try {
    for(const lang of locales) {
      await verify(b,width,lang);
      console.log("%s %dpx %s: source units, currencies, quantities and inquiry verified",engine.name(),width,lang);
    }
  } finally {await b.close();}
}));
