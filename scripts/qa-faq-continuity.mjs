// 十语逐一走公开买家路径，正式站同样只放行本站 GET/HEAD。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { waitForStableTarget } from "./qa-stable-target.mjs";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const languages = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const root = lang => lang === "zh" ? "/" : "/" + lang + "/";
const portrait = {width:390,height:844}, landscape = {width:844,height:390};
async function ready(p) {
  await p.locator(".faq-quick-tag").last().waitFor({state:"attached"});
  await p.evaluate(() => document.fonts.ready);
}
async function readAt(p, id) {
  await p.waitForFunction(id => {
    const el = document.getElementById(id), rect = el?.getBoundingClientRect();
    if (!rect || !scrollY || rect.top < document.querySelector(".site-nav").getBoundingClientRect().bottom - 2 || rect.top >= innerHeight - 16) return false;
    return id === "faq" || el.open && !el.hidden && document.querySelector('[aria-controls="' + id + '"]')?.getAttribute("aria-expanded") === "true";
  },id);
}
async function readReviewsAtRest(p) {
  // 等待断点变化和吸顶栏高度更新完成，避免用横屏的旧边距发起竖屏滚动。
  await waitForStableTarget(p.locator("#reviews"), "切换方向后的评价区");
  // 旋转后的多次重排可能经过评价；阅读判定为 reviews 不等于标题已经在导航下停稳。
  await p.locator("#reviews").evaluate(section => section.scrollIntoView({behavior:"instant"}));
  await p.locator("#reviews").evaluate(section => new Promise((resolve,reject) => {
    const header = document.querySelector("header.site-nav"), start = performance.now();
    let settled, y, gap;
    function sample(now) {
      const position = scrollY, offset = section.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
      const aligned = offset >= 10 && offset <= 19 && window.jabbarHomeReading() === "reviews";
      if (!aligned) settled = undefined;
      else if (settled === undefined || Math.abs(position-y) > 0.5 || Math.abs(offset-gap) > 0.5) {
        settled = now; y = position; gap = offset;
      }
      if (settled !== undefined && now-settled >= 140) return resolve();
      if (now-start >= 5000) return reject(new Error("评价未停稳在导航下方："+JSON.stringify({position,offset,reading:window.jabbarHomeReading()})));
      requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  }));
}
async function test(b, l) {
  const next = languages[(languages.indexOf(l) + 1) % languages.length];
  const c = await b.newContext({viewport:portrait,isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
  const writes=[], errors=[];
  try {
    await c.route("**/*",r=>{
      if (!["GET","HEAD"].includes(r.request().method())) { writes.push(r.request().method()); return r.abort(); }
      if (new URL(r.request().url()).pathname.includes("/store-map/maplibre-gl-")) return r.abort();
      return new URL(r.request().url()).origin === base ? r.continue() : r.abort();
    });
    const p=await c.newPage(); p.setDefaultTimeout(10000); p.on("pageerror",e=>errors.push(String(e)));
    const quote=p.locator(".phone-quote"), back=p.locator(".site-nav-mobile-return-home");
    const menu=p.locator(".site-nav-language"), lang=menu.locator('a[lang="'+(next==="zh"?"zh-CN":next)+'"]');
    const home=base+root(l), target="faq-item-8";
    await p.goto(home+"#faq"); await ready(p); await readAt(p,"faq");
    await p.setViewportSize(landscape); await readAt(p,"faq");
    await quote.tap(); await p.waitForURL(home+"inquiry/"); assert.equal(await back.getAttribute("href"),"../#faq");
    await back.tap(); await p.waitForURL(home+"#faq"); await ready(p); await readAt(p,"faq");
    await p.setViewportSize(portrait); await readAt(p,"faq");
    await p.locator('[aria-controls="'+target+'"]').tap(); await readAt(p,target);
    await quote.tap(); await p.waitForURL(home+"inquiry/"); assert.equal(await back.getAttribute("href"),"../#"+target);
    await p.goBack(); await ready(p); await readAt(p,target);
    await quote.tap(); await p.waitForURL(home+"inquiry/");
    await back.tap(); await p.waitForURL(home+"#"+target); await ready(p); await readAt(p,target);
    await menu.locator("summary").tap(); assert.equal(await lang.getAttribute("href"),root(next)+"#"+target);
    await lang.tap(); await p.waitForURL(base+root(next)+"#"+target); await ready(p); await readAt(p,target);
    await p.setViewportSize(landscape); await readAt(p,target);
    // 主动关闭后不应因旧地址中的主题被重新展开；主动滚到评价则按评价返回。
    await p.locator("#"+target+" summary").tap();
    assert.equal(await p.locator("#"+target).evaluate(el=>el.open),false);
    await readReviewsAtRest(p);
    await p.setViewportSize(portrait); await p.evaluate(()=>document.fonts.ready);
    assert.equal(await p.locator("#"+target).evaluate(el=>el.open),false);
    await readReviewsAtRest(p);
    await quote.tap(); await p.waitForURL(base+root(next)+"inquiry/"); assert.equal(await back.getAttribute("href"),"../#reviews");

    // WebKit 深层遍历会丢 history.state；同一地址里两次选择不能以 URL 当成同一记录。
    const visitMap = async (store, id) => {
      if (l !== "zh" && l !== "ar") return;
      await p.locator(".locator-viewport").evaluate(n=>n.scrollIntoView({block:"center",behavior:"instant"}));
      if (store==="qichun") await p.locator("[data-view=cn]").tap();
      await p.locator('.locator-pin[data-store="'+store+'"] .locator-tag').tap();
      await p.locator("#"+id).evaluate(n=>n.scrollIntoView({block:"start",behavior:"instant"}));
      await readAt(p,id);
    };
    await p.goto(home+"#faq"); await ready(p); await readAt(p,"faq");
    await visitMap("qichun","faq");
    await p.locator('[aria-controls="'+target+'"]').tap(); await readAt(p,target);
    await menu.locator("summary").tap(); await lang.tap(); await p.waitForURL(base+root(next)+"#"+target);
    await ready(p); await readAt(p,target);
    const second="faq-item-2", nextHome=base+root(next);
    await visitMap("tbilisi",target);
    await p.locator('[aria-controls="'+second+'"]').tap(); await readAt(p,second);
    await quote.tap(); await p.waitForURL(nextHome+"inquiry/"); assert.equal(await back.getAttribute("href"),"../#"+second);
    for (const [operation,url,id] of [["goBack",nextHome+"#"+target,second],["goBack",home+"#faq",target],
      ["goForward",nextHome+"#"+target,second],["goForward",nextHome+"inquiry/",""]]) {
      await p[operation](); await p.waitForURL(url);
      if (id) { await ready(p); await readAt(p,id); }
      else assert.equal(await back.getAttribute("href"),"../#"+second);
    }

    // 模拟深链定位期间尚在服务区的中间帧，没有用户滚动时应保留明确的 FAQ 目标。
    const footer = p.locator(".site-footer-language-select");
    await p.goto(home+"#faq"); await ready(p); await readAt(p,"faq");
    await p.locator("#services").evaluate(el=>el.scrollIntoView({behavior:"instant"}));
    await p.waitForFunction(()=>window.jabbarHomeReading()==="services");
    await footer.selectOption(next); await p.waitForURL(nextHome+"#faq");

    // 用户已主动滚动则采用实际阅读章节。Tab 进入原生下拉框的自动滚屏不得覆盖该章节。
    await ready(p); await readAt(p,"faq"); await footer.focus(); await p.keyboard.press("Shift+Tab");
    await p.keyboard.press("PageDown");
    await p.locator("#reviews").evaluate(el=>el.scrollIntoView({behavior:"instant"}));
    await p.waitForFunction(()=>window.jabbarHomeReading()==="reviews");
    await p.keyboard.press("Tab"); assert(await footer.evaluate(el=>document.activeElement===el));
    await footer.selectOption(l); await p.waitForURL(home+"#reviews");
    // 此次真正进入已可见的页脚选语言，不能继续使用地址里的旧 #reviews。
    await ready(p); await footer.scrollIntoViewIfNeeded();
    await footer.selectOption(next); await p.waitForURL(nextHome+"#contact");
    assert.deepEqual(errors,[]); assert.deepEqual(writes,[]);
    console.log("%s/%s：旋转、报价返回、双后退双前进、页首/页脚换语、键盘与主动离开通过", b.browserType().name(), l);
  } catch (err) {
    const page=c.pages()[0];
    const state=await page?.evaluate(()=>({url:location.pathname+location.hash,view:[innerWidth,innerHeight],reading:window.jabbarHomeReading?.(),rects:[".site-nav","#faq","#faq-item-8","#reviews"].map(s=>[s,document.querySelector(s)?.getBoundingClientRect().top]),open:document.querySelector(".faq-item[open]")?.id})).catch(()=>null);
    throw new Error(b.browserType().name()+"/"+l+" "+JSON.stringify(state),{cause:err});
  } finally { await c.close(); }
}
for (const engine of [chromium,webkit]) {
  if (process.env.FAQ_ENGINE && process.env.FAQ_ENGINE!==engine.name()) continue;
  const browser=await engine.launch();
  try { for(const l of languages) if(!process.env.FAQ_LOCALE || process.env.FAQ_LOCALE===l) await test(browser,l); }
  finally { await browser.close(); }
}
