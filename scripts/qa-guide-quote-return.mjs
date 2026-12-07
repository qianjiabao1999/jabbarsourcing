import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const copy = {
  zh:["产品","联系","稍后"], en:["need","reach you","later"], es:["producto","contactarte","más adelante"],
  ar:["المنتج","التواصل","لاحقًا"], fr:["produit","coordonnées","plus tard"], pt:["produto","contacto","depois"],
  ru:["товар","связаться","позже"], de:["Produkt","Kontaktdaten","später"], it:["prodotto","contattarti","in seguito"], tr:["ürünü","iletişim","daha sonra"]
};
const guides = ["quality-inspection","consolidation-shipping","yiwu-sourcing-guide"];
async function check(browser, width, locale, i) {
  const ctx = await browser.newContext({viewport:{width,height:844},hasTouch:width<500,
    isMobile:width<500,reducedMotion:"reduce",serviceWorkers:"block"});
  const writes=[], errors=[];
  await ctx.route("**/*", r => {
    const req=r.request(), url=new URL(req.url());
    if (!["GET","HEAD"].includes(req.method())) {writes.push(req.method());return r.abort();}
    return url.origin === base ? r.continue() : r.abort();
  });
  try {
    const p=await ctx.newPage();
    p.on("pageerror",err=>errors.push(err.message));
    p.setDefaultTimeout(10000);
    const root=locale==="zh" ? "/" : "/" + locale + "/", quote=root+"inquiry/";
    await p.goto(base+root, {waitUntil:"domcontentloaded"});
    const desc=await p.locator(".home-hero-compact .inquiry-entry-copy").innerText();
    assert(copy[locale].every(word=>desc.includes(word)), locale+"：提示与必填字段不符");
    const back=p.locator(width<500 ? ".site-nav-mobile-return-home" : ".site-nav-return-home");
    await p.goto(base+quote+"?back=/en/quality-inspection.html", {referer:"https://other.invalid/",waitUntil:"domcontentloaded"});
    assert.equal(await back.getAttribute("href"),"../");
    const required=await p.locator(".js-inquiry-form input[required],.js-inquiry-form textarea[required]").evaluateAll(a=>a.map(el=>el.name).sort());
    assert.deepEqual(required,["contact","product"]);
    const path="/en/"+guides[i%3]+".html";
    await p.goto(base+path, {waitUntil:"load"});
    const select=p.locator(".site-footer-language-select"), home=p.locator(".guide-language-home"), stay=p.locator(".guide-language-stay");
    assert(await p.locator("#guide-language-note").isVisible());
    assert.equal(await select.getAttribute("aria-describedby"),"guide-language-note");
    await select.selectOption(locale);
    assert.equal(new URL(p.url()).pathname,path,"选择目的语言本身不能离开未翻译的文章");
    assert.equal(await home.getAttribute("href"),root);
    assert.equal(await home.getAttribute("lang"),locale==="zh"?"zh-CN":locale);
    assert.equal(await home.getAttribute("dir"),locale==="ar"?"rtl":"ltr");
    if(locale!=="en"){
      await stay.click();
      assert.equal(await select.inputValue(),"en");
      assert.equal(new URL(p.url()).pathname,path);
      assert(await select.evaluate(el=>el===document.activeElement));
      await select.selectOption(locale);
    }
    await Promise.all([p.waitForURL(base+root),home.click()]);
    await p.goto(base+path,{waitUntil:"load"});
    const cta=p.locator('article a[href="/en/inquiry/"]').last();
    await cta.scrollIntoViewIfNeeded();
    // 自动滚入视口和实际激活链接可能隔着图片排版变化；以买家真正离开时的屏幕为基准。
    let y;
    await p.exposeFunction("captureGuideReading", value => { y=value; });
    await cta.evaluate(a=>a.addEventListener("click",()=>window.captureGuideReading(scrollY),{capture:true,once:true}));
    await cta.click();
    await p.waitForURL(base+"/en/inquiry/");
    assert(y>250);
    await p.waitForFunction(path=>document.querySelector(".site-nav-mobile-return-home").pathname===path,path);
    if (locale!=="en") {
      if (i%2) await p.locator(".site-footer-language-select").selectOption(locale);
      else {
        await p.locator(".site-nav-language summary").click();
        await p.locator('.site-nav-language a[href="'+quote+'"]').click();
      }
      await p.waitForURL(url=>url.pathname===quote);
    }
    if (i%3===0) await p.reload({waitUntil:"domcontentloaded"});
    assert(await back.isVisible());
    assert.equal(await back.evaluate(a=>a.pathname),path, locale+"：换语或刷新丢失指南来源");
    await back.click();
    await p.waitForURL(url=>url.pathname===path);
    await p.waitForFunction(old=>Math.abs(scrollY-old)<150,y).catch(async () => {
      throw new Error([browser.browserType().name(),width,locale,path,"预期返回",y,"实际",await p.evaluate(()=>scrollY),p.url()].join(" "));
    });
    if (locale==="en") {
      await p.goForward({waitUntil:"domcontentloaded"});
      await p.waitForURL(base+quote);
      assert.equal(await back.evaluate(a=>a.pathname),path);
      await back.click();
      await p.waitForURL(url=>url.pathname===path);
      await p.waitForFunction(old=>Math.abs(scrollY-old)<150,y);
      const section=await cta.evaluate(a=>a.closest("section[id]").id);
      await cta.click();
      await p.waitForURL(base+quote);
      await p.setViewportSize(width<500 ? {width:844,height:390} : {width:600,height:844});
      await p.locator(".site-nav-mobile-return-home:visible,.site-nav-return-home:visible").click();
      await p.waitForURL(url=>url.pathname===path && url.hash==="#"+section);
      await p.waitForFunction(id=>{const r=document.getElementById(id).getBoundingClientRect();return r.top<innerHeight && r.bottom>0;},section);
    }
    assert.deepEqual(errors,[]); assert.deepEqual(writes,[]);
  } finally {await ctx.close();}
}
await Promise.all([chromium,webkit].map(async engine=>{
  const browser=await engine.launch();
  try {
    for (const width of [390,1280]) {
      for(const [i,locale] of Object.keys(copy).entries()) await check(browser,width,locale,i);
      console.log("%s %dpx：十语必填提示、指南原位返回、换语、直访回退通过",engine.name(),width);
    }
  } finally {await browser.close();}
}));
