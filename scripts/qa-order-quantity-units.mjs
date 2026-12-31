import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright";

const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const [langs,...catalog] = readFileSync(new URL("./store-planner/messages.tsv",import.meta.url),"utf8")
  .trim().split("\n").map(line=>line.split("\t"));
const pageURL = (lang,path) => origin+(lang==="zh"?"":"/"+lang)+"/"+path+"/";
function file(name,rows) {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(rows),"Order");
  return {name:name+".xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer:Buffer.from(XLSX.write(book,{type:"array"}))};
}
async function verify(browser,lang,width) {
  const ctx = await browser.newContext({viewport:{width,height:900},isMobile:width<600,hasTouch:width<1024,
    serviceWorkers:"block",reducedMotion:"reduce"});
  try {
    const t=Object.fromEntries(catalog.map(row=>[row[0],row[langs.indexOf(lang)]]));
    const errors=[];
    await ctx.route("**/*",route=>{
      const req=route.request();
      if(!["GET","HEAD"].includes(req.method())) {errors.push(req.method());return route.abort();}
      return new URL(req.url()).origin===origin ? route.continue() : route.abort();
    });
    const p=await ctx.newPage();
    p.setDefaultTimeout(15000);
    p.on("pageerror",e=>errors.push(e.message));
    const summary=p.locator("[data-order-inquiry]");
    const items=p.locator("[data-order-items]");
    const apply=p.locator("[data-order-apply]");
    const result=()=>p.locator("[data-order-analyzer]").evaluate(el=>{
      const analyzer=el.__jabbarOrderAnalyzer;
      return {report:analyzer.inquiryReport(),product:analyzer.inquiryProductText()};
    });
    const checkWidth=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),lang+" 横向溢出");
    const open=async()=>{
      if(p.url()!=="about:blank")await p.evaluate(()=>sessionStorage.clear());
      await p.goto(pageURL(lang,"calculator"),{waitUntil:"domcontentloaded"});
      await p.click("[data-calculator-mode=excel]");
      if (await p.locator("[data-order-load]").count()) await p.click("[data-order-load]");
    };
    const upload=async f=>{
      await p.setInputFiles("[data-order-file]",f);
      await p.waitForFunction(names=>{
        const root=document.querySelector("[data-order-analyzer]"), files=root.__jabbarOrderAnalyzer?.fileResults || [];
        return names.length===files.length && files.every((file,i)=>file.fileName===names[i]) && root.getAttribute("aria-busy")!=="true";
      },[f].flat().map(x=>x.name));
    };
    const stock=(name,rows)=>file(name,[["Jabbar Sourcing  /  "+t.stockSummary],["QA"],[t.stockComment],
      [t.modelCode,t.stockGoods,t.stockRackCount,t.stockSample,t.stockOrder,t.stockNotes],...rows]);
    const fixture=(name,count)=>file(name,[["Jabbar Sourcing  /  "+t.stockFixtures],["QA"],[t.stockComment],
      [t.modelCode,t.modelType,t.dimensions+" (mm)",t.plannedQty,t.stockNotes,t.stockOrder],
      ["W","Wall","1000 × 375 × 2180",3,"",count]]);
    const confirmSummary=async totals=>{
      await summary.waitFor();
      const {report}=await result();
      assert.deepEqual(report.quantities,totals);
      if(Object.keys(totals).length>1)assert.equal(report.values[2],null);
      else assert.equal(report.values[2],Object.values(totals)[0]);
      await summary.click();
      await p.waitForURL(pageURL(lang,"inquiry"));
      const next=langs[langs.indexOf(lang)%10+1];
      for(const target of [lang,next]) {
        if(target!==lang) {
          await p.click(".site-nav-language > summary");
          await p.click('.site-nav-language a[lang="'+(target==="zh"?"zh-CN":target)+'"]');
          await p.waitForURL(pageURL(target,"inquiry"));
        }
        const line=(await p.locator(".inquiry-estimate-text").textContent()).split("\n")[4];
        const localized=await p.evaluate(values=>window.JabbarOrderSubtotals.quantities(document.documentElement.lang,values),totals);
        assert(localized && line.includes(localized),target+"："+line+" ≠ "+localized);
        await checkWidth();
      }
    };
    await open();
    await upload(file("display",[["Product","Quantity (pcs)"],["Box",{t:"n",v:20,z:'0"箱"'}],
      ["Scale",{t:"n",v:10000,z:'0,"件"'}],["Money",{t:"n",v:20,z:'"$"0.00'}]]));
    assert(await summary.isHidden() && await items.isHidden() && await p.isDisabled("[data-order-export]"));
    const problems=await p.locator(".stock-problems").innerText();
    for(const term of ["B2","20箱","B3","10件","10000","B4","$20"])assert(problems.includes(term),term);
    await checkWidth();
    await apply.click();
    await p.waitForSelector("[data-order-apply]:enabled");
    assert(await summary.isHidden() && await items.isHidden());
    await upload(file("columns",[["Product","Quantity (pcs)","Quantity (pcs)"],["ColumnTest",10,100]]));
    const choices=p.locator("[data-order-quantity-choice]");
    assert.equal(await choices.count(),2);
    assert(await choices.first().isVisible());
    assert.equal(await p.locator("[data-order-quantity-choice]:checked").count(),0);
    assert.match(await choices.first().locator("..").textContent(),/B2: 10/);
    assert.match(await choices.last().locator("..").textContent(),/C2: 100/);
    assert(await summary.isHidden() && await items.isHidden() && await p.isDisabled("[data-order-export]"));
    await checkWidth();
    await choices.last().check();
    assert.equal(await p.inputValue('[data-order-column][data-column-index="2"]'),"qty");
    await apply.click();
    await summary.waitFor();
    assert.equal((await result()).report.values[2],100);
    await p.click("[data-order-mapping] > summary");
    await p.selectOption('[data-order-column][data-column-index="1"]',"qty");
    assert(await choices.first().isChecked());
    assert(await summary.isHidden());
    await apply.click();
    await summary.waitFor();
    assert.equal((await result()).report.values[2],10);
    await upload([
      file("pick-A",[["Product","Quantity (pcs)","Quantity (pcs)"],["A",5,7]]),
      file("pick-B",[["Product","Quantity (pcs)","Quantity (pcs)"],["B",17,13]])
    ]);
    assert(await summary.isHidden() && await items.isHidden());
    await choices.last().check();
    await apply.click();
    await p.waitForFunction(()=>document.querySelector("[data-order-quantity-choice]")?.closest("label")?.textContent.includes("B2: 17"));
    assert(await summary.isHidden() && await items.isHidden());
    assert.equal(await p.locator("[data-order-quantity-choice]:checked").count(),0);
    await choices.first().check();
    await apply.click();
    await summary.waitFor();
    assert.deepEqual((await result()).report.quantities,{goods:24});
    await upload(file("links",[["Product","Quantity","Product link"],
      ["A",1,"https://https://example.com/p"],["B",1,"https://example.com/a。https://example.com/b"],
      ["C",1,"https://example.com/p%20shop.example.com"],["D",1,"https://example.com/?s=washed%20dishes.co"],
      ["E",1,"https://example.com/?target=https://example.org/"]]));
    await items.click();
    assert.deepEqual(await p.locator(".order-item-line input").evaluateAll(nodes=>nodes.map(n=>[n.checked,n.disabled])),
      [[false,true],[false,true],[false,true],[true,false],[true,false]]);
    await items.click();
    await upload(file("unknown",[["Product","Quantity","Unit"],["Pens",6,"custom-A"],["Cup",8,"pcs"]]));
    assert(await summary.isHidden() && await items.isHidden());
    await p.selectOption("[data-order-unit]","pack");
    await apply.click();
    await summary.waitFor();
    assert.deepEqual((await result()).report.quantities,{pack:6,goods:8});
    await upload(stock("total",[["A","Cup",1,20,10],["B","Plate",1,58,50],["","本页合计",null,null,60]]));
    await summary.waitFor();
    const summed=await result();
    assert.equal(summed.report.values[2],60);
    assert.equal(summed.product,"Cup / Plate");
    await items.click();
    assert.equal(await p.locator(".order-item-line:has(input:checked)").count(),2);
    await p.click("[data-order-import]");
    await p.waitForURL(pageURL(lang,"inquiry"));
    await p.locator(".inquiry-product-row").waitFor();
    await p.reload();
    assert.equal(await p.locator(".inquiry-product-row").count(),1);
    assert.match(await p.inputValue("[name=quantity]"),/^10 \S/);
    assert.match(await p.inputValue("[data-item-field=quantity]"),/^50 \S/);
    await open();
    await upload(file("units",[["Product","Quantity","Unit"],["Pens",10,"dozen"],["Cup",50,"pcs"]]));
    await summary.waitFor();
    const mixed=await result();
    assert.equal(mixed.report.values[2],null);
    assert.deepEqual(mixed.report.quantities,{dozen:10,goods:50});
    assert(!mixed.report.quoteLine);
    const [dozen,goods]=await p.evaluate(lang=>["dozen","goods"].map(k=>window.JabbarOrderSubtotals.unitName(lang,k)),lang);
    const metric=await p.locator(".order-analyzer__metric strong").nth(2).textContent();
    assert(metric.includes(dozen) && metric.includes(goods));
    await items.click();
    await checkWidth();
    await p.click("[data-order-import]");
    await p.waitForURL(pageURL(lang,"inquiry"));
    assert.equal(await p.inputValue("[name=quantity]"),"10 "+dozen);
    assert.equal(await p.inputValue("[data-item-field=quantity]"),"50 "+goods);
    await open();
    await upload(stock("bear",Array.from({length:18},(_,i)=>["ID-"+i,i===17?"毛绒熊":"Other-"+i,1,200,i===17?70:null])));
    await summary.waitFor();
    const bear=await result();
    assert.equal(bear.product,"毛绒熊");
    assert.equal(bear.report.values[2],70);
    assert.deepEqual(bear.report.coverage,{quantityRows:1});
    assert.deepEqual(bear.report.quantities,{goods:70});
    assert.deepEqual(bear.report.quoteLine,{product:"毛绒熊 · ID-17",quantity:"70 "+goods,unit:"goods"});
    await summary.click();
    await p.waitForURL(pageURL(lang,"inquiry"));
    assert.equal(await p.inputValue("[name=product]"),"毛绒熊");
    assert((await p.locator(".inquiry-estimate-text").textContent()).split("\n")[4].includes(goods));
    await checkWidth();
    await open();
    await upload(fixture("wall",3));
    assert.equal((await result()).report.quoteLine.unit,"fixtures");
    await confirmSummary({fixtures:3});
    await open();
    await upload([fixture("wallA",3),fixture("wallB",4)]);
    await confirmSummary({fixtures:7});
    await open();
    await upload([fixture("wall",3),stock("cups",[["A","Cup",1,20,10],["B","Plate",1,58,50]]),
      file("pens",[["Product","Quantity","Unit"],["Pen",10,"dozen"],["Pencil",50,"pcs"]])]);
    await confirmSummary({fixtures:3,goods:110,dozen:10});
    assert.deepEqual(errors,[]);
  } finally {await ctx.close();}
}
await Promise.all([[webkit,390],[chromium,1366]].map(async ([engine,width])=>{
  const b=await engine.launch();
  try {
    for(const lang of langs.slice(1)){
      await verify(b,lang,width);
      console.log("%s %d %s：采购数量、汇总范围与明细带入通过",engine.name(),width,lang);
    }
  } finally {await b.close();}
}));
