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
    // 旧页提示已展开，后退时新页仍未展开；WebKit 会在 pageshow 后回填旧滚动位置。
    const delayed = b.browserType().name() === "webkit" && l === "zh" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname);
    if (delayed) await p.locator("#jabbar-analytics-consent").waitFor({state:"visible"});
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
      if (delayed && id === target && url === home+"#faq") {
        const card = p.locator("#"+target);
        await waitForStableTarget(card, "首访提示展开后的问答后退");
        await readAt(p,target);
        assert(await card.evaluate(el => {
          const title = el.querySelector("summary"), r = title.getBoundingClientRect();
          return r.top >= document.querySelector(".site-nav").getBoundingClientRect().bottom - 1 &&
            title.contains(document.elementFromPoint(r.left+r.width/2, r.top+r.height/2));
        }), "后退后问答标题被挡住");
      }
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
    // 同一页的两个章节会留下历史条目。跨屏后不能只核对地址或滚动像素。
    const cover = {width:318,height:850}, book = {width:788,height:835};
    await p.setViewportSize(cover);
    await p.goto(home); await ready(p);
    async function atHeading(id, highlight = false) {
      await p.waitForURL(home+"#"+id);
      await waitForStableTarget(p.locator("#"+id), "章节 "+id);
      const actual = await p.evaluate(id=>{
        const top = document.querySelector(".site-nav").getBoundingClientRect().bottom;
        const rect = document.querySelector("#"+id+" h2").getBoundingClientRect();
        return {visible:rect.top>=top-1 && rect.bottom<=innerHeight,
          reading:window.jabbarHomeReading(), gap:Math.round(rect.top-top),
          current:document.querySelector('.phone-chapters [aria-current="location"]')?.hash};
      },id);
      assert(actual.visible && actual.reading===id, id+" 标题错误 "+JSON.stringify(actual));
      if (highlight) assert.equal(actual.current, "#"+id);
    }
    for (const id of ["how-it-works","reviews"]) {
      await p.locator('.phone-chapters a[href="#'+id+'"]').tap();
      await atHeading(id, true);
    }
    await p.setViewportSize(book);
    await atHeading("reviews");
    await p.goBack();
    await atHeading("how-it-works");
    await p.setViewportSize(cover);
    await atHeading("how-it-works", true);
    await p.goForward();
    await atHeading("reviews", true);
    await p.setViewportSize(book);
    await atHeading("reviews");
    await p.setViewportSize(cover);
    await atHeading("reviews", true);
    // 经过手机断点后横栏还会继续收窄。高亮未变也必须仍能看到、点中当前标签。
    await p.setViewportSize(book);
    await atHeading("reviews");
    const rail = p.locator(".phone-chapters");
    for (const width of [767, 540, cover.width]) {
      await p.setViewportSize({...cover,width});
      await waitForStableTarget(rail, "折回后的章节栏");
      await atHeading("reviews", true);
      const result = await rail.evaluate(el => {
        const a = el.querySelector('[aria-current="location"]');
        const range = document.createRange();
        range.selectNodeContents(a);
        const text = range.getBoundingClientRect(), bounds = el.getBoundingClientRect();
        const r = a.getBoundingClientRect();
        return {left:text.left-bounds.left, right:bounds.right-text.right,
          hit:a.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))};
      });
      assert(result.left >= -1 && result.right >= -1 && result.hit,
        l+" "+width+"px 折回后评价标签被裁切或遮挡 "+JSON.stringify(result));
    }
    // 返回的是实际读过的地图时，必须能点中原来的城市，不能只检查地址。
    if (l === "zh" || l === "ar") {
      await p.goto(home+"#store-network");
      await p.locator('.locator-switch [data-view="cn"]').tap();
      const tag = p.locator('.locator-pin[data-store="qichun"] .locator-tag');
      await tag.tap();
      await p.locator(".locator-viewport").evaluate(el => el.scrollIntoView({block:"center", behavior:"instant"}));
      await waitForStableTarget(tag, "离开前的蕲春");
      // 折回后横栏可能仍停在评价页。通过真实翻页键找联系，避免点屏外链接时自动横滚。
      const contact = rail.locator('a[href="#contact"]');
      const nextPage = p.locator(l === "ar" ? ".chapter-shift-left" : ".chapter-shift-right");
      const inView = () => contact.evaluate(a => {
        const r = a.getBoundingClientRect(), b = a.parentElement.getBoundingClientRect();
        return r.left >= b.left - 1 && r.right <= b.right + 1 && r.width > 0 &&
          a.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
      });
      const mapY = await p.evaluate(() => scrollY);
      await waitForStableTarget(rail, "查看地图时的章节栏");
      for (let i = 0; i < 4 && !await inView(); i++) {
        assert.equal(await nextPage.getAttribute("aria-disabled"), "false", l+" 联系尚未露出却无法翻页");
        const before = await rail.evaluate(el => el.scrollLeft);
        await nextPage.tap();
        await waitForStableTarget(rail, "翻到联系");
        const after = await rail.evaluate(el => el.scrollLeft);
        assert(l === "ar" ? after < before : after > before, l+" 触摸箭头未向联系方向翻页");
        assert(Math.abs(await p.evaluate(() => scrollY) - mapY) <= 1, l+" 翻页不能移动地图");
      }
      assert(await inView(), l+" 联系必须完整显示且能命中");
      await contact.tap();
      await p.waitForURL(home+"#contact");
      await p.setViewportSize(book);
      await waitForStableTarget(p.locator("#contact"), "展开联系区");
      await p.goBack();
      await p.waitForURL(home+"#store-network");
      for (const size of [book, cover]) {
        await p.setViewportSize(size);
        await waitForStableTarget(tag, "返回地图的蕲春");
        assert.equal(await p.getAttribute('.locator-leaf[aria-pressed="true"]',"data-store"),"qichun");
        assert(await tag.evaluate(el => {
          const r=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
        }), "跨屏返回后蕲春标记不可见或被遮挡");
      }
    }
    // 手动离开流程后地址仍是旧章节。相邻两像素分别由图面与目录接手。
    if (["zh","en","ar"].includes(l)) {
      const small = {width:318,height:720};
      await p.setViewportSize(small);
      await p.route("**/api/consent-region", r => r.fulfill({json:{policy:"quiet-denied",gpc:false}}));
      await p.goto(home);
      await ready(p);
      await p.locator('.phone-chapters a[href="#how-it-works"]').tap();
      await atHeading("how-it-works", true);
      for (const offset of [null, 1, -1]) {
        const chapter = p.locator(offset === null ? ".sourcing-gallery" : "#store-network");
        await chapter.evaluate((el, offset) => {
          const top = document.querySelector(".site-nav").getBoundingClientRect().bottom;
          const r = (offset === null ? el : el.querySelector(".locator-viewport")).getBoundingClientRect();
          const dy = offset === null ? r.top+r.height/4-top-12 : r.top+r.height/2-top-8-offset;
          // 独立发出滚动意图，再把阅读点精确设在边界两侧，不受滚轮步长影响。
          window.dispatchEvent(new WheelEvent("wheel", {deltaY:dy}));
          window.scrollBy({top:dy,behavior:"instant"});
        },offset);
        for (const size of [small,book,small]) {
          await p.setViewportSize(size);
          await waitForStableTarget(chapter, "手动切换章节后折屏");
          const inside = await chapter.evaluate(el => {
            const top = document.querySelector(".site-nav").getBoundingClientRect().bottom;
            return el.contains(document.elementFromPoint(innerWidth/2, (top + innerHeight)/2));
          });
          assert(inside, l+" "+size.width+"px 阅读区中心离开"+(offset === null ? "采购现场" : "门店地图 "+offset));
          assert.equal(p.url(),home+"#how-it-works");
        }
      }
    }
    assert.deepEqual(errors,[]); assert.deepEqual(writes,[]);
    console.log("%s/%s：旋转、报价返回、双后退双前进、页首/页脚换语、跨屏章节后退前进、键盘与主动离开通过", b.browserType().name(), l);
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
