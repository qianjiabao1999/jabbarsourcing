// 正式站亦可只读验收：隔离标签页，拦截所有跨域及写请求；发送载荷仅在浏览器内捕获。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const langs=["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const root=l=>base+(l==="zh"?"/":"/"+l+"/");
const metrics=[];
async function check(browser,lang,next,width) {
  const context=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
  const writes=[];
  try {
    await context.route("**/*",r=>{
      if(!["GET","HEAD"].includes(r.request().method())) {writes.push(r.request().method());return r.abort();}
      return new URL(r.request().url()).origin===base?r.continue():r.abort();
    });
    await context.addInitScript(({origin})=>{
      if(location.origin!==origin) return;
      window.turnstile={render:(_,opts)=>{setTimeout(()=>opts.callback("fixture"),0);return "fixture";},reset(){}};
      const native=window.fetch;
      window.fetch=function(input,options){
        if(options?.method==="POST" && new URL(input,location.href).hostname==="inquiry-api.jabbarsourcing.com"){
          window.__estimateTestPayload=JSON.parse(options.body);
          window.__estimateTestType=new Headers(options.headers).get("Content-Type");
          return Promise.resolve(new Response(JSON.stringify({ok:true,requestId:"fixture"}),{status:201,headers:{"Content-Type":"application/json"}}));
        }
        return native.apply(this,arguments);
      };
    },{origin:base});
    const p=await context.newPage(),ready=p.locator("[data-direct-inquiry-ready]"),report=p.locator(".inquiry-estimate-text"),
      name=p.locator("[name=product]"),note=p.locator("[name=note]"),keep=p.locator(".inquiry-estimate-keep");
    const buyerNote="箱".repeat(1497)+"END";
    assert.equal(buyerNote.length,1500);
    async function calc(l,product,qty,action){
      await p.goto(root(l)+"calculator/",{waitUntil:"domcontentloaded"});
      await p.waitForFunction(()=>!document.querySelector("#unit").disabled);
      if(!await p.locator("#product").isVisible())await p.locator(".calculator-optional-summary").click();
      for(const [id,v] of Object.entries({product,length:"60",width:"40",height:"30",qty}))await p.locator("#"+id).fill(v);
      if(product==="Bowl B") await p.locator("#note").fill("分箱明细".repeat(900)+"END");
      await p.locator("#cbm-calculator button[type=submit]").click();
      const nav=p.locator("header.site-nav .site-nav-quote:visible");
      if (l === "zh" && qty === "10") {
        await p.evaluate(()=>{window.__denyTransfer=true;});
        await p.locator(".calculator-results .calculator-inquiry-cta").click();
        assert(await p.locator("#calculator-transfer-warning").isVisible());
        assert.equal(await p.locator("#qty").inputValue(),qty);
        assert.equal(p.url(),root(l)+"calculator/");
        await p.evaluate(()=>{window.__denyTransfer=false;});
      }
      await nav.click();await p.locator("[data-quote-"+action+"]").click();
      await p.waitForURL(root(l)+"inquiry/");await ready.waitFor();
    }
    const a="Cup A",b="Bowl B";
    if (lang === "zh") {
      await p.addInitScript(() => {
        const put = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key,value) {
          if (key === "jabbarCalcResult" && window.__denyTransfer) throw new DOMException("Quota","QuotaExceededError");
          return put.call(this,key,value);
        };
      });
    }
    await calc(lang,a,"10","attach");
    assert.match(await p.locator(".inquiry-review-estimate").innerText(),/10|١٠/);
    await calc(lang,b,"40","plain");
    assert.equal(await name.inputValue(),a);
    assert.equal(await report.count(),0);
    assert.equal(await p.locator(".inquiry-review-estimate:visible").count(),0);
    await p.reload({waitUntil:"domcontentloaded"});await ready.waitFor();
    assert.equal(await report.count(),0);
    await calc(lang,a,"10","attach");
    const old=await report.textContent();assert(old.includes(a));
    await p.locator("[name=contact]").fill("buyer@example.invalid");
    if(!await note.isVisible())await p.locator(".inquiry-additional-summary").click();
    await note.fill(buyerNote);
    await p.locator("[name=company]").fill("公司".repeat(75));
    await p.locator("[name=market]").fill("市场".repeat(55));
    assert.equal(await p.locator(".inquiry-estimate-warning:visible").count(),0);
    await calc(lang,b,"100","attach");
    await keep.waitFor();
    assert.equal(await report.textContent(),old);
    // 明确保留原估算时，仍须取消尚未接受的候选。
    await p.locator("a.site-nav-mobile-return-home:visible").click();await p.waitForURL(root(lang)+"calculator/");
    await calc(lang,b,"100","keep");
    assert.equal(await keep.count(),0);assert.equal(await report.textContent(),old);
    assert.equal(await note.inputValue(),buyerNote);assert.equal(await name.inputValue(),a);
    await calc(lang,b,"100","attach");
    await keep.click();await p.reload({waitUntil:"domcontentloaded"});await ready.waitFor();
    assert.equal(await report.textContent(),old);assert.equal(await name.inputValue(),a);
    await calc(lang,b,"100","attach");
    await p.locator(".site-nav-language summary").click();
    await p.locator('.site-nav-language a[href="'+new URL(root(next)).pathname+'inquiry/"]').click();
    await p.waitForURL(root(next)+"inquiry/");await keep.waitFor();
    assert((await report.textContent()).includes(a));assert.equal(await name.inputValue(),a);
    assert.equal(await note.inputValue(),buyerNote);
    await p.locator(".inquiry-estimate-use").click();
    const replacement=await report.textContent();
    assert(replacement.includes(b) && !replacement.includes(a));
    assert.equal(await name.inputValue(),b);
    assert.equal(await p.locator(".inquiry-estimate-warning:visible").count(),0);
    await p.locator(".js-inquiry-direct").click();await p.waitForFunction(()=>!!window.__estimateTestPayload);
    const payload=await p.evaluate(()=>window.__estimateTestPayload);
    assert.equal(payload.estimate,replacement);assert.equal(payload.note,buyerNote);
    assert(payload.estimate.length<=4096 && Buffer.byteLength(JSON.stringify(payload))>16*1024,"真实箱规报告及满额备注应覆盖多字节跨过16KiB");
    assert.equal(await p.evaluate(()=>window.__estimateTestType),"application/json; profile=estimate-v1");
    assert.equal(payload.product,b);assert.equal(payload.contact,"buyer@example.invalid");assert.equal(payload.locale,next);
    assert.deepEqual(writes,[]);
    metrics.push(browser.browserType().name()+":"+lang+"→"+next);
    console.log("%s 通过",metrics.at(-1));
  } catch(e) {
    throw new Error(browser.browserType().name()+":"+lang+"→"+next+": "+e.message,{cause:e});
  } finally {await context.close();}
}
for(const [engine,width] of [[chromium,320],[webkit,390]]) {
  const browser=await engine.launch();
  try {
    for(const [i,lang] of langs.entries()) await check(browser,lang,langs[(i+1)%10],width);
    console.log("%s：10/10 原估算保留、明确替换、返回取消、跨语满额备注、独立载荷。",engine.name());
  } finally {await browser.close();}
}
console.log("通过 %d/20 %s",metrics.length,metrics.join(" "));
