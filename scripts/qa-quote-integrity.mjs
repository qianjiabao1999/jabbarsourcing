import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright";

const root = new URL(process.env.BASE_URL || "http://127.0.0.1:4173");
assert(["localhost","127.0.0.1","[::1]"].includes(root.hostname), "仅对本机测试站运行");
const langs = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const url = (lang,page="inquiry") => root.origin + (lang==="zh"?"":"/"+lang) + "/"+page+"/";
const next = lang => langs[(langs.indexOf(lang)+1)%langs.length];
const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const ready = "[data-direct-inquiry-ready=true]";
const send = ".js-inquiry-direct";
const choice = ".inquiry-estimate-choice[data-review=quantity]";
const attached = ".inquiry-estimate-text";
const referenceUrl = "https://example.org/item?sku=010";
const contact = "buyer@example.org";
const note = "Please keep the blue packaging";
const fields = { product:"Cup", quantity:"240 pcs", firstIsItem:true, referenceUrl, contact, note };
const report = { kind:"order", file:"cartons-120.xlsx", amounts:[], values:[1,1,2880,120,8.64,1440], coveredRows:1,
  quantities:{ goods:2880 }, quoteLine:{ product:"Cup", quantity:"2880 pcs", unit:"goods" } };
const proposal = { message:"Order", product:"Cup", report };

async function setup(context,errors) {
  await context.route("**/*",route => {
    const req = route.request();
    if (!["GET","HEAD"].includes(req.method())) {
      errors.push(req.method());
      return route.abort();
    }
    return new URL(req.url()).origin===root.origin ? route.continue() : route.abort();
  });
  // 直接在浏览器内截获提交，路由再拦截一切意外写入；不请求真实验证服务或收件端。
  await context.addInitScript(id => {
    const issue = () => {
      if (location.hash !== "#manual-check") setTimeout(() => window.fixtureChallenge.callback("test"),0);
    };
    window.turnstile = {
      render(_,opts) { window.fixtureChallenge = opts; issue(); return "test"; },
      reset:issue, remove() {}
    };
    window.deliveries = [];
    const native = window.fetch;
    window.fetch = function(input,options) {
      if (options?.method==="POST" && new URL(input,location.href).href==="https://inquiry-api.jabbarsourcing.com/inquiry") {
        window.deliveries.push(JSON.parse(options.body));
        return Promise.resolve(new Response(JSON.stringify({ok:true,requestId:id}),{
          status:201,headers:{"Content-Type":"application/json"}
        }));
      }
      return native.apply(this,arguments);
    };
  }, randomUUID());
}

async function fits(page) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(await page.locator(".inquiry-estimate-choice button:visible").evaluateAll(buttons =>
    buttons.filter(b=>b.scrollWidth>b.clientWidth+2).map(b=>b.innerText)),[]);
}

async function seed(page,lang,draft,transfer) {
  // 离开旧表单，让 pagehide 最后一次保存完成，再装入下一条独立用例。
  await page.goto(root.origin+"/robots.txt");
  await page.evaluate(([record,result]) => {
    sessionStorage.clear();
    const savedAt = Date.now();
    if (record) sessionStorage.setItem("jabbarInquiryDraftV1",JSON.stringify({version:1,savedAt,detailsOpen:true,...record}));
    if (result) sessionStorage.setItem("jabbarCalcResult",JSON.stringify({savedAt,...result}));
  },[draft,transfer]);
  await page.goto(url(lang));
  await page.waitForSelector(ready);
}

async function workbook(page,lang,cartons) {
  const wb = XLSX.utils.book_new();
  const rows = [
    ["商品名称","SKU","数量 (件)","箱数","每箱件数","外箱长 (cm)","外箱宽 (cm)","外箱高 (cm)","每箱毛重 (kg)","每件单价","币种"],
    ["Cup",null,cartons*24,cartons,24,60,40,30,12,2,"USD"]
  ];
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),"Order");
  await page.goto(url(lang,"calculator"));
  await page.click("[data-calculator-mode=excel]");
  if (await page.locator("[data-order-load]").count()) await page.click("[data-order-load]");
  await page.setInputFiles("[data-order-file]",{
    name:"cartons-"+cartons+".xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer:Buffer.from(XLSX.write(wb,{type:"base64",bookType:"xlsx"}),"base64")
  });
  if (cartons===10) {
    await page.click("[data-order-items]");
    await page.check(".order-item-line input[type=checkbox]");
    await page.click("[data-order-import]");
  } else await page.click("[data-order-inquiry]");
  await page.waitForSelector(ready);
}

async function submit(page) {
  await page.click(send);
  await page.waitForFunction(() => window.deliveries.length>0);
  const values = await page.evaluate(()=>window.deliveries);
  assert.equal(values.length,1);
  return values[0];
}

async function checkQuantity(page,lang) {
  const panel = page.locator(choice);
  const quantity = page.locator("[name=quantity]");
  const draft = () => page.evaluate(()=>JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1")));
  await workbook(page,lang,10);
  assert.equal(await page.inputValue("[name=product]"),"Cup");
  assert.match(await quantity.inputValue(),/^240\s+\S/);
  await page.fill("[name=contact]",contact);
  await page.evaluate(() => {
    for (const field of ["note","referenceUrl"]) {
      const details = document.querySelector("[name="+field+"]").closest("details");
      if (details) details.open=true;
    }
  });
  await page.fill("[name=note]",note);
  await page.fill("[name=referenceUrl]",referenceUrl);
  await workbook(page,lang,120);
  assert(await panel.isVisible(),lang+"：同款不同件数未触发核对");
  assert.equal(await page.locator(attached).count(),0);
  assert.match(await panel.innerText(),/240\s+\S.*\n.*2880\s+\S/s);
  assert(await panel.locator(".inquiry-estimate-use").isVisible());
  await fits(page);
  await page.click(send);
  assert.equal(await page.evaluate(()=>window.deliveries.length),0);
  assert(await panel.locator(".inquiry-estimate-keep").evaluate(b=>b===document.activeElement));
  await page.evaluate(()=>window.fixtureChallenge["error-callback"]("300001"));
  await page.waitForSelector(".inquiry-status-whatsapp");
  assert.equal(await page.getAttribute(".inquiry-status-whatsapp","href"),"#inquiry-estimate-choice");
  await page.goto(url(next(lang)));
  await page.reload();
  await panel.waitFor();
  await fits(page);
  const actual = (await draft()).pendingEstimate.report.quoteLine.quantity;
  assert.match(actual,/^2880\s+\S/);
  await panel.locator(".inquiry-estimate-use").click();
  assert.equal(await quantity.inputValue(),actual);
  assert.equal(await panel.count(),0);
  assert.equal((await draft()).pendingEstimate,undefined);
  await page.reload();
  await page.waitForSelector(ready);
  const saved = await submit(page);
  assert.equal(saved.product,"Cup");
  assert.equal(saved.quantity,actual);
  assert.equal(saved.contact,contact);
  assert.equal(saved.note,note);
  assert.equal(saved.referenceUrl,referenceUrl);
  assert.match(saved.estimate,/cartons-120\.xlsx/);
  assert(!saved.estimate.includes("240 "));
  assert(!("overallQuantity" in saved));
  assert(!("quoteLine" in saved));

  for (const current of ["240 cartons","240 节","to confirm"]) {
    await seed(page,lang,{fields:{...fields,quantity:current}},proposal);
    assert(await panel.isVisible(),lang+"：不同采购单位未拦截 "+current);
    assert.equal(await panel.locator(".inquiry-estimate-use").count(),0);
    await panel.locator(".inquiry-estimate-keep").click();
    assert.equal(await page.locator(attached).count(),0);
    assert.equal(await quantity.inputValue(),current);
    assert.equal((await draft()).pendingEstimate,undefined);
  }
  await seed(page,lang,{fields},proposal);
  await panel.locator(".inquiry-estimate-reference").click();
  assert.equal((await draft()).estimateReport.referenceOnly,true);
  await page.goto(url(next(lang)));
  await page.waitForSelector(ready);
  assert.equal(await panel.count(),0);
  const heading = await page.innerText(".inquiry-estimate summary");
  assert((await page.textContent(attached)).startsWith(heading+"\n"));
  const ref = await submit(page);
  assert.equal(ref.quantity,"240 pcs");
  assert(ref.estimate.startsWith(heading+"\n"));
  assert.match(ref.estimate,/cartons-120\.xlsx/);

  await seed(page,lang,{fields:{...fields,quantity:"2880 件"}},proposal);
  assert.equal(await panel.count(),0);
  assert.equal(await quantity.inputValue(),"2880 件");
  assert.equal(await page.locator(attached).count(),1);
  // 先附相同数量、再改回手写量，也必须重新核对；不能借此跳过明细检查。
  await quantity.fill("240 件");
  await quantity.blur();
  await panel.waitFor();
  await panel.locator(".inquiry-estimate-keep").click();
  assert.equal(await quantity.inputValue(),"240 件");
  assert.equal(await page.locator(attached).count(),0);
  const duplicate = {product:"Cup",quantity:"20 pcs",referenceUrl:""};
  await seed(page,lang,{fields:{...fields,additionalProducts:[duplicate]}},proposal);
  assert(await panel.isVisible());
  assert.equal(await panel.locator(".inquiry-estimate-use").count(),0);
  await panel.locator(".inquiry-estimate-keep").click();
  assert.equal(await quantity.inputValue(),"240 pcs");
  assert.equal(await page.inputValue("[data-item-field=quantity]"),"20 pcs");
}

async function checkTotal(page,lang) {
  const overall = page.locator("#inquiry-overall-quantity");
  const quantity = page.locator("[name=quantity]");
  const panel = page.locator("#inquiry-total-choice");
  const draft = {fields:{...fields,quantity:"60 pcs",overallQuantity:"100 pcs",
    additionalProducts:[{product:"Spoon",quantity:"40 件",referenceUrl:""}]}};
  await seed(page,lang,draft);
  assert.equal(await panel.count(),0);
  await page.click(".inquiry-item-remove");
  assert.deepEqual(await panel.locator("bdi").allTextContents(),["100 pcs","60 pcs","40 pcs"]);
  await page.click(".inquiry-item-undo");
  assert.equal(await panel.count(),0);
  await page.click(".inquiry-item-remove");
  await page.reload();
  await panel.waitFor();
  await fits(page);
  await page.click(send);
  assert.equal(await page.evaluate(()=>window.deliveries.length),0);
  assert(await panel.locator(".inquiry-total-keep").evaluate(b=>b===document.activeElement));
  await panel.locator(".inquiry-total-keep").click();
  await page.goto(url(next(lang)));
  await page.waitForSelector(ready);
  assert.equal(await panel.count(),0);
  assert.equal(await overall.inputValue(),"100 pcs");
  assert.equal(await quantity.inputValue(),"60 pcs");
  await quantity.fill("60 cartons");
  assert.equal(await panel.count(),0);
  await quantity.fill("48 pcs");
  assert.deepEqual(await panel.locator("bdi").allTextContents(),["100 pcs","48 pcs","52 pcs"]);
  await panel.locator(".inquiry-total-use").click();
  assert.equal(await overall.inputValue(),"48 pcs");
  assert.equal(await quantity.inputValue(),"48 pcs");
  assert.equal(await panel.count(),0);
  const saved = await submit(page);
  assert.equal(saved.overallQuantity,"48 pcs");
  assert.equal(saved.quantity,"48 pcs");
  assert(!("confirmedTotal" in saved));
}

async function checkInputs(page,lang) {
  await seed(page,lang,{fields,referenceOpen:true});
  const ref = page.locator("[name=referenceUrl]"), second = page.locator("[data-item-field=referenceUrl]");
  const fix = page.locator(".inquiry-link-fix"), who = page.locator("[name=contact]");
  const valid = field => field.evaluate(el=>el.validity.valid);
  for (const value of ["1234／","１２３４＋","buyer＠example","buyer@example.org；bad＠example",
    "+1 202 555 0131 / buyer@","qa@example.org／1234","x"]) {
    await who.fill(value);
    await who.blur();
    assert(!await valid(who),lang+"："+value);
    if (value.includes(" / buyer@")) assert.match(await page.innerText("#inquiry-contact-error"),/buyer@/);
  }
  for (const value of ["+12025550131/qa@example.org","buyer＠example.org；微信：buyer_zh",
    "sales/eu@example.org／+1 202 555 0131","buyer@example.org、sales/eu@example.org／+1 202 555 0131"]) {
    await who.fill(value);
    assert(await valid(who),lang+"："+value);
  }
  const one = "https://example.com/p", two = "https://example.org/b";
  const nested = "https://example.com/q?target=https://example.org/x?s=washed%20dishes.co";
  for (const value of ["https://example.com/q?s=washed%20dishes.co",nested]) {
    await ref.fill(value);
    await ref.blur();
    assert(await valid(ref),value);
    assert.equal(await fix.count(),0);
  }
  await ref.fill("https://"+one);
  await ref.blur();
  assert(!await valid(ref));
  assert.equal(await ref.inputValue(),"https://"+one);
  await fix.click();
  assert.equal(await ref.inputValue(),one);
  assert(await valid(ref));
  await ref.fill(one+"。"+two);
  await ref.blur();
  assert(!await valid(ref));
  await fix.click();
  assert.equal(await ref.inputValue(),one);
  assert.equal(await second.inputValue(),two);
  await second.fill("https://"+two);
  await second.blur();
  assert(!await valid(second));
  await fix.click();
  assert.equal(await second.inputValue(),two);
  await second.fill(two+"。");
  await second.blur();
  assert.equal(await second.inputValue(),two+"。");
  await fix.click();
  assert.equal(await second.inputValue(),two);
  await ref.fill(nested);
  await fits(page);
  const saved = await submit(page);
  assert.equal(saved.contact,"buyer@example.org、sales/eu@example.org,+1 202 555 0131");
  assert.equal(saved.referenceUrl,nested);
  assert.equal(saved.additionalProducts[0].referenceUrl,two);
}

async function checkSummary(page,lang) {
  const product = "Tea cup", notes = "Custom box 1", target = next(lang);
  const values = {length:"60",width:"40",height:"30",qty:"10"};
  const openCalculator = async () => {
    await page.waitForFunction(()=>!document.querySelector("#unit").disabled);
    if (!await page.locator("#product").isVisible()) await page.click(".calculator-optional-summary");
  };
  const attach = async lang => {
    await page.click("#cbm-calculator button[type=submit]");
    await page.click(".calculator-inquiry-cta:visible");
    await page.waitForURL(url(lang));
    await page.waitForSelector(ready);
  };
  await page.goto(root.origin+"/robots.txt");
  await page.evaluate(()=>sessionStorage.clear());
  await page.goto(url(lang,"calculator"));
  await openCalculator();
  for (const [id,value] of Object.entries({...values,product,note:notes})) await page.fill("#"+id,value);
  await attach(lang);
  assert((await page.textContent(attached)).includes(notes));
  await page.fill("[name=contact]",contact);
  if (!await page.locator("[name=note]").isVisible()) await page.click(".inquiry-additional-summary");
  await page.fill("[name=note]",note);
  await page.click(".site-nav-language summary");
  await page.click('.site-nav-language a[href="'+new URL(url(target)).pathname+'"]');
  await page.waitForURL(url(target));
  await page.reload();
  await page.waitForSelector(ready);
  if (page.viewportSize().width<600) {
    await page.click("a.site-nav-mobile-return-home:visible");
    await page.waitForURL(url(target,"calculator"));
  } else await page.goto(url(target,"calculator"));
  await openCalculator();
  for (const [id,value] of Object.entries(values)) {
    if (page.viewportSize().width<600) assert.equal(await page.inputValue("#"+id),value);
    else await page.fill("#"+id,value);
  }
  assert.equal(await page.inputValue("#product"),"");
  assert.equal(await page.inputValue("#note"),"");
  await attach(target);
  const panel = page.locator("[data-review=summary]");
  await panel.waitFor();
  await page.reload();
  await panel.waitFor();
  const compare = panel.locator(".inquiry-compare-estimate");
  assert.equal(await compare.count(),2);
  for (const i of [0,1]) await compare.nth(i).locator("summary").click();
  await fits(page);
  assert.equal(await compare.first().locator("pre").innerText(),await page.textContent(attached));
  const old = await page.textContent(attached);
  assert(old.includes(notes) && old.includes(product));
  const fresh = await compare.last().locator("pre").innerText();
  assert(!fresh.includes(notes) && !fresh.includes(product));
  await page.click(send);
  assert.equal(await page.evaluate(()=>window.deliveries.length),0);
  const pending = await page.evaluate(()=>JSON.parse(sessionStorage.jabbarInquiryDraftV1).pendingEstimate);
  await panel.locator(".inquiry-estimate-keep").click();
  await page.reload();
  await page.waitForSelector(ready);
  assert.equal(await panel.count(),0);
  assert.equal(await page.textContent(attached),old);
  // 再发起同一份数字估算，确认使用新版只影响估算内容。
  await page.evaluate(value=>sessionStorage.setItem("jabbarCalcResult",JSON.stringify({
    savedAt:Date.now(),message:value.text,product:value.product,report:value.report
  })),pending);
  await page.reload();
  await panel.locator(".inquiry-estimate-use").click();
  assert.equal(await page.textContent(attached),fresh);
  const saved = await submit(page);
  assert.equal(saved.product,product);
  assert.equal(saved.contact,contact);
  assert.equal(saved.note,note);
  assert.equal(saved.estimate,fresh);
}

async function checkChallenge(page,lang) {
  await page.goto(root.origin+"/robots.txt");
  await page.evaluate(()=>sessionStorage.clear());
  await page.goto(url(lang)+"#manual-check");
  await page.waitForFunction(()=>window.fixtureChallenge);
  const button = page.locator(send);
  const retry = page.locator(".inquiry-status-retry");
  const verify = async () => {
    await page.evaluate(()=>window.fixtureChallenge["before-interactive-callback"]());
    const help = (await page.innerText(".inquiry-status")).trim();
    assert(help.length>4);
    assert.equal((await page.innerText(ready)).split(help).length,2);
    assert(await button.isDisabled());
    assert.equal(await button.getAttribute("data-verification-state"),"waiting");
    assert.equal(await button.innerText(),await button.getAttribute("data-ready-label"));
    assert.equal(await retry.count(),0);
  };
  await verify();
  await page.evaluate(()=>{
    window.previousChallenge = window.fixtureChallenge;
    window.previousChallenge["timeout-callback"]();
  });
  assert.equal(await retry.count(),1);
  assert(await button.isDisabled());
  assert.equal(await button.getAttribute("data-verification-state"),"failed");
  await retry.click();
  await page.waitForFunction(()=>window.fixtureChallenge!==window.previousChallenge);
  await page.evaluate(()=>window.previousChallenge.callback("stale"));
  await verify();
  await page.evaluate(()=>window.fixtureChallenge.callback("valid"));
  assert(await button.isEnabled());
  await page.evaluate(()=>window.fixtureChallenge["expired-callback"]());
  assert(await button.isDisabled());
  assert.equal(await retry.count(),1);
  assert.equal(await page.evaluate(()=>window.deliveries.length),0);
}

for (const [engine,width,height] of [[webkit,375,667],[chromium,1366,768]]) {
  for (const lang of langs) {
    if (process.env.QA_LANG && process.env.QA_LANG!==lang) continue;
    const browser = await engine.launch();
    const errors=[];
    try {
      const context = await browser.newContext({viewport:{width,height}, isMobile:width<600,
        hasTouch:width<600, reducedMotion:"reduce", serviceWorkers:"block"});
      await setup(context,errors);
      const page = await context.newPage();
      page.on("pageerror",err=>errors.push(err.message));
      page.setDefaultTimeout(9000);
      await checkQuantity(page,lang);
      await checkTotal(page,lang);
      await checkInputs(page,lang);
      await checkSummary(page,lang);
      await checkChallenge(page,lang);
      assert.deepEqual(errors,[]);
      console.log("%s %d %s：同款数量、整单差额、链接、联系方式、新旧估算与人工验证通过",engine.name(),width,lang);
    } finally { await browser.close(); }
  }
}
