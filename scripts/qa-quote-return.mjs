// 可对本地或正式站只读验证；禁止第三方访问和所有非只读请求。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const root = lang => lang === "zh" ? "/" : "/" + lang + "/";
const back = ".site-nav-mobile-return-home";
for (const [engine, width] of [[chromium,320],[webkit,390]]) {
  const browser = await engine.launch();
  try {
    for (const [i, lang] of locales.entries()) {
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
        if(i%2===0) await p.reload({waitUntil:"domcontentloaded"});
        if (i%2===0) {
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
        console.log(engine.name(),lang,"评价返回、换语、直接外部进入、计算器返回通过");
      } finally {await ctx.close();}
    }
  } finally {await browser.close();}
}
