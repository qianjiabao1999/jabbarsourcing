// 可对本地或正式站只读验证；禁止第三方访问和所有非只读请求。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const root = lang => lang === "zh" ? "/" : "/" + lang + "/";
const back = ".site-nav-mobile-return-home";
const fields = "#length,#width,#height,#qty,#weight";
const cta = ".calculator-results .calculator-inquiry-cta";
async function reloadInquiry(p, path, returnHref) {
  const target=base+path;
  assert.equal(p.url(),target,"从指定询价路径真实刷新");
  const before=await p.evaluate(()=>performance.timeOrigin);
  const pending=new Set();
  const track=req=>{if(new URL(req.url()).origin===base) pending.add(req);};
  const done=req=>pending.delete(req);
  p.on("request",track); p.on("requestfinished",done); p.on("requestfailed",done);
  let phase="document commit", status;
  try {
    // 不等无关尾部脚本的 DOMContentLoaded；必须是真正的新文档且返回功能已就绪。
    const response=await p.reload({waitUntil:"commit",timeout:20000});
    status=response?.status();
    assert(response && (response.ok() || status===304),`刷新主文档 HTTP ${status}`);
    phase="new inquiry form";
    await p.waitForFunction(old=>performance.timeOrigin!==old &&
      performance.getEntriesByType("navigation")[0]?.type==="reload" &&
      document.querySelector('.js-inquiry-form[data-direct-inquiry-ready="true"]'),before,{polling:80,timeout:15000});
    phase="return route";
    assert.equal(p.url(),target,"刷新后保留同语种的完整 URL 和章节");
    assert.equal(await p.locator(back).getAttribute("href"),returnHref,"刷新后保留原返回目标");
  } catch (cause) {
    const state=await p.locator("html").evaluate(()=>({ready:document.readyState,path:location.pathname+location.hash,
      type:performance.getEntriesByType("navigation")[0]?.type,formReady:!!document.querySelector('[data-direct-inquiry-ready="true"]'),
      returnHref:document.querySelector(".site-nav-mobile-return-home")?.getAttribute("href")}),null,{timeout:1500}).catch(()=>null);
    throw new Error(`询价刷新 ${JSON.stringify({phase,path,status,state,pending:[...pending].map(r=>new URL(r.url()).pathname).slice(0,8)})}`,{cause});
  } finally {
    p.off("request",track); p.off("requestfinished",done); p.off("requestfailed",done);
  }
}
async function backToNumbers(p, path, values) {
  const before=await p.evaluate(()=>({path:location.pathname+location.hash,place:history.state?.jabbarQuoteOriginV1,returnData:history.state?.jabbarQuoteNumbersV1?.values}));
  await p.locator(back).click(); await p.waitForURL(base+path);
  try { await p.waitForFunction(()=>document.querySelector(".calculator-results")?.dataset.resultState==="ready"); }
  catch(e) {throw new Error(JSON.stringify({before,after:await p.evaluate(()=>({ref:document.referrer,entry:history.state?.jabbarQuickDimensionsV1,actual:document.getElementById("length").value}))}),{cause:e});}
  assert.deepEqual(await p.locator(fields).evaluateAll(fs=>fs.map(f=>f.value)),values);
  assert.equal(await p.locator("#product").inputValue(),"");
  assert.equal(await p.locator("#note").inputValue(),"");
  assert.equal(new URL(p.url()).search,"");
}
async function contact(p) {
  const group=p.locator(".inquiry-reference-details");
  if (!await group.evaluate(d=>d.open)) await group.locator("summary").click();
  await p.locator('.inquiry-attachment-note a[href="#contact"]').click();
  await p.waitForURL("**/inquiry/#contact");
}
for (const [engine, width] of [[chromium,320],[webkit,390]]) {
  if(process.env.QUOTE_ENGINE && process.env.QUOTE_ENGINE!==engine.name())continue;
  const browser = await engine.launch();
  try {
    for (const [i, lang] of locales.entries()) {
      if(process.env.QUOTE_LOCALE && process.env.QUOTE_LOCALE!==lang)continue;
      const ctx = await browser.newContext({viewport:{width,height:740},hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
      await ctx.route("**/*", route => {
        const req=route.request();
        if (!["GET","HEAD"].includes(req.method()) || new URL(req.url()).origin!==base) return route.abort();
        if (new URL(req.url()).pathname==="/api/consent-region") return route.fulfill({json:{policy:"quiet-denied",gpc:true}});
        return route.continue();
      });
      const p=await ctx.newPage(); p.setDefaultTimeout(10000);
      try {
        const home=root(lang), inquiry=home+"inquiry/", next=locales[(i+1)%locales.length];
        // 外链／直接打开：包括查询参数和未知 fragment，都不能决定返回目标。
        await p.goto(base+inquiry+"?back=https://other.invalid/#unrecognized",{waitUntil:"domcontentloaded",referer:"https://other.invalid/"});
        assert.equal(await p.locator(back).getAttribute("href"),"../");
        await p.goto(base+home,{waitUntil:"domcontentloaded"});
        if (i%2===0) await p.locator('.phone-chapters a[href="#reviews"]').click();
        else await p.locator("#reviews").evaluate(el=>el.scrollIntoView({behavior:"instant"}));
        await p.waitForFunction(()=>document.querySelector('.phone-chapters a[href="#reviews"]').getAttribute("aria-current")==="location");
        await p.locator(i%3===0?".testimonial-quote-cta":".phone-quote").click();
        await p.waitForURL(base+inquiry);
        assert.equal(await p.locator(back).getAttribute("href"),"../#reviews");
        assert.equal(await p.locator(".site-nav-return-home").getAttribute("href"),"../");
        if (i%2===0) {
          await reloadInquiry(p,inquiry,"../#reviews");
          await p.locator(".site-nav-language > summary").click();
          await p.locator('.site-nav-language a[lang="'+(next==="zh"?"zh-CN":next)+'"]').click();
        } else await p.locator(".site-footer-language-select").selectOption(next);
        await p.waitForURL(base+root(next)+"inquiry/");
        await p.locator(back).click();await p.waitForURL(base+root(next)+"#reviews");
        await p.waitForFunction(()=>{const r=document.querySelector("#reviews").getBoundingClientRect();return r.top>=0 && r.top<innerHeight/2;});
        // 没有新交接时，同标签页重复直接访问不能继承旧的“返回评价”。
        await p.goto(base+inquiry,{waitUntil:"domcontentloaded"});
        assert.equal(await p.locator(back).getAttribute("href"),"../");
        await p.goto(base+home+"calculator/",{waitUntil:"domcontentloaded"});
        for (const [id,value] of [["length","60"],["width","40"],["height","30"],["qty","25"]]) await p.locator("#"+id).fill(value);
        await p.locator('#cbm-calculator button[type="submit"]').click();
        await p.locator(".calculator-results .calculator-inquiry-cta").click();
        await p.waitForURL(base+inquiry);
        assert.equal(await p.locator(back).getAttribute("href"),"../calculator/");
        await p.locator(back).click();await p.waitForURL(base+home+"calculator/");
        await p.waitForFunction(()=>document.getElementById("qty").value==="25" && document.getElementById("length").value==="60");
        await p.locator(".calculator-optional-summary").click();
        await p.locator("#product").fill("Return test product");
        await p.locator("#note").fill("Do not transfer this text on return");
        await p.locator("#weight").fill("2.5");
        await p.locator("#unit").selectOption("in");
        await p.locator("[data-unit-action=convert]").click();
        const values=await p.locator(fields).evaluateAll(fs=>fs.map(f=>f.value));
        await p.locator(cta).click(); await p.waitForURL(base+inquiry);
        await p.locator("[name=contact]").fill("qa@example.invalid");
        await contact(p);
        if(i%2) {
          await reloadInquiry(p,inquiry+"#contact","../calculator/");
          assert(await p.locator('[name="contact"]').evaluate(el=>el.value==="qa@example.invalid"),"刷新须保留已填写的联系方式");
        }
        await backToNumbers(p,home+"calculator/",values);
        assert.equal(await p.locator("#unit").inputValue(),"in");
        await p.locator(cta).click(); await p.waitForURL(base+inquiry);
        if(i%2===0) await contact(p);
        if(i%2) await p.locator(".site-footer-language-select").selectOption(next);
        else {
          await p.locator(".site-nav-language > summary").click();
          await p.locator('.site-nav-language a[lang="'+(next==="zh"?"zh-CN":next)+'"]').click();
        }
        await p.waitForURL(url=>url.origin===base && url.pathname===root(next)+"inquiry/");
        if(i%2===0) assert.equal(new URL(p.url()).hash,"#contact");
        await backToNumbers(p,root(next)+"calculator/",values);
        assert.equal(await p.locator("#unit").inputValue(),"in");
        // 原始精度随箱规一起回来；不能只存舍入后的英寸。
        await p.locator("#unit").selectOption("cm");
        await p.locator("[data-unit-action=convert]").click();
        assert.deepEqual(await p.locator("#length,#width,#height").evaluateAll(fs=>fs.map(f=>f.value)),["60","40","30"]);
        if(i===0) {
          const q=await ctx.newPage();
          await q.goto(base+home+"calculator/",{waitUntil:"domcontentloaded"});
          assert.equal(await q.locator("#length").inputValue(),"");
          for(const [id,v] of [["length","11"],["width","22"],["height","33"]])await q.locator("#"+id).fill(v);
          await q.locator('#cbm-calculator button[type="submit"]').click();
          const [child]=await Promise.all([ctx.waitForEvent("page"),q.locator(cta).click({modifiers:["ControlOrMeta"]})]);
          await child.waitForURL(base+inquiry);
          await child.locator("[data-direct-inquiry-ready]").waitFor();
          assert.equal(await child.locator(".inquiry-estimate").count(),0);
          await child.close();
          assert.equal(await q.evaluate(()=>sessionStorage.getItem("jabbarCalcResult")),null);
          // 更晚的监听器可取消一次普通点击；带 opener 新开的页与原页都不应收到这份未确认摘要。
          await q.evaluate(()=>window.addEventListener("click",e=>{
            e.preventDefault();window.open(e.target.closest("a").href,"_blank");
          },{once:true}));
          const [cancelled]=await Promise.all([q.waitForEvent("popup"),q.locator(cta).click()]);
          await cancelled.waitForURL(base+inquiry);await cancelled.locator("[data-direct-inquiry-ready]").waitFor();
          assert.equal(await cancelled.locator(".inquiry-estimate").count(),0);
          await cancelled.close();
          await q.waitForFunction(()=>!sessionStorage.getItem("jabbarCalcResult") && !sessionStorage.getItem("jabbarQuoteOriginV1"));
          await q.goto(base+inquiry,{waitUntil:"domcontentloaded"});
          await q.locator("[data-direct-inquiry-ready]").waitFor();
          assert.equal(await q.locator(".inquiry-estimate").count(),0);
          await q.close();
          // 本机/正式站均只改变临时浏览器的测试时钟。过期后不接受跨页的数字。
          await p.clock.install();
          for(const viaContact of [false,true]){
            await p.goto(base+home+"calculator/",{waitUntil:"domcontentloaded"});
            for(const [id,v] of [["length","11"],["width","22"],["height","33"]])await p.locator("#"+id).fill(v);
            await p.locator(cta).click(); await p.waitForURL(base+inquiry);
            if(viaContact)await contact(p);
            await p.clock.fastForward(1800001);
            await p.locator(back).click(); await p.waitForURL(base+home+"calculator/");
            await p.waitForFunction(()=>!document.getElementById("unit").disabled);
            assert.equal(await p.locator("#length").inputValue(),"");
          }
        }
        console.log(engine.name(),lang,"评价、直接返回、联系区与换语返回、箱规精度和隐私检查通过");
      } finally {await ctx.close();}
    }
  } finally {await browser.close();}
}
