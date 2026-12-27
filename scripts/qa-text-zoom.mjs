// Exercise actual Firefox text-only zoom; viewport emulation and CSS zoom are not substitutes.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { firefox } from "playwright";
import { checkPhoneLanguagePanel } from "./qa-phone-language-controls.mjs";

const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
assert(["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname), "Local browser QA only");
const profile = await mkdtemp(join(tmpdir(), "jabbar-qa-text-zoom-"));
const locales = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const options = {viewport:{width:1024,height:768}, reducedMotion:"reduce", timeout:45000, firefoxUserPrefs:{"browser.zoom.full":false}};
const started = Date.now();
let stage = "starting";
function mark(label) {
  stage = label;
  console.log(`[text-zoom +${Math.round((Date.now()-started)/1000)}s] ${label}`);
}
// Playwright action deadlines don't cover all protocol promises (notably context.close and evaluate).
function bounded(label, ms, action) {
  mark(label);
  let timer;
  return Promise.race([
    Promise.resolve().then(action),
    new Promise((_,reject) => { timer=setTimeout(()=>reject(new Error(`${label}: exceeded ${ms}ms (last: ${stage})`)),ms); }),
  ]).finally(()=>clearTimeout(timer));
}
const watchdog = setTimeout(()=>{
  console.error(`Firefox text-only zoom: exceeded 6 minutes at ${stage}`);
  process.exit(1);
},360000);
watchdog.unref();
let ctx;
async function start() {
  ctx = await firefox.launchPersistentContext(profile, options);
  ctx.setDefaultTimeout(12000);
  ctx.setDefaultNavigationTimeout(20000);
  await ctx.route("**/*", route => {
    const r = route.request(), u = new URL(r.url());
    if (u.origin !== origin || !["GET","HEAD"].includes(r.method())) return route.abort();
    if (u.pathname === "/api/consent-region") return route.fulfill({json:{policy:"quiet-denied",gpc:true}});
    return route.continue();
  });
  // Persistent Firefox creates an initial tab. Use it instead of leaving a background tab
  // waiting for layout/animation frames while another tab owns the foreground.
  const page=ctx.pages()[0] ?? await ctx.newPage();
  await page.bringToFront();
  return page;
}
async function open(page,path,label) {
  mark(label+" navigation");
  await page.bringToFront();
  const response=await page.goto(origin+path,{waitUntil:"domcontentloaded"});
  assert.equal(response?.status(),200,label+": expected HTTP 200");
  mark(label+" visible text and fonts");
  await page.waitForFunction(()=>{
    const h=document.querySelector("h1");
    return document.visibilityState==="visible" && h?.getBoundingClientRect().width>0 && document.fonts.status==="loaded";
  },null,{polling:100,timeout:12000});
}
async function probe(page,label) {
  await open(page,"/en/",label);
  return page.locator("h1").evaluate(el => {
    const r = document.createRange(); r.setStart(el.firstChild,0); r.setEnd(el.firstChild,2);
    return [r.getBoundingClientRect().width, innerWidth, devicePixelRatio];
  });
}
try {
  const initial = await bounded("launch Firefox at 100%",55000,start);
  const before = await bounded("baseline calibration",40000,()=>probe(initial,"100%"));
  await bounded("close baseline Firefox",20000,()=>ctx.close()); ctx = null;
  mark("write native zoom preference in disposable profile");
  // Only the disposable profile created above is ever opened, after Firefox has closed it.
  const db = new DatabaseSync(join(profile, "content-prefs.sqlite"));
  try {
    db.exec(`INSERT INTO settings(name) SELECT 'browser.content.full-zoom' WHERE NOT EXISTS
      (SELECT 1 FROM settings WHERE name='browser.content.full-zoom');
      DELETE FROM prefs WHERE groupID IS NULL AND settingID IN (SELECT id FROM settings WHERE name='browser.content.full-zoom');
      INSERT INTO prefs(settingID,value,timestamp) SELECT id,2.0,0 FROM settings WHERE name='browser.content.full-zoom';`);
  } finally { db.close(); }
  const page = await bounded("relaunch Firefox at 200%",55000,start);
  const after = await bounded("200% calibration",40000,()=>probe(page,"200%"));
  assert(Math.abs(after[0]/before[0]-2)<0.03 && before[1]===after[1] && before[2]===after[2], `Native 200% text-only zoom not active: ${JSON.stringify({before,after})}`);
  // 复现横屏大字原本看不到的部分：内部可滚，背景不滚；退出后焦点归还入口。
  for (const [lang,width,height,type] of [["fr",568,320,"consent"],["de",320,568,"consent"],["de",667,375,"wechat"]]) {
    await bounded(`弹窗/200%/${lang}/${width}/${type}`,20000,async()=>{
      await page.setViewportSize({width,height});
      const consent=type==="consent";
      await page.goto(origin+"/"+lang+"/"+(consent?"website-privacy-policy.html":"#contact"),{waitUntil:"load"});
      const opener=page.locator(consent?"[data-analytics-consent-open]":".contact-wechat").first();
      await opener.click();
      const card=page.locator(consent?".jabbar-consent-card":"#wechat-modal .contact-modal-card");
      const bounds=await card.evaluate(el=>{
        const r=el.getBoundingClientRect();
        return {top:r.top,bottom:r.bottom,scroll:el.scrollTop,extent:el.scrollHeight-el.clientHeight,
          focused:el.contains(document.activeElement),y:scrollY};
      });
      assert(bounds.top>=0 && bounds.bottom<=height+1 && bounds.scroll<=1 && bounds.focused,JSON.stringify(bounds));
      assert(bounds.extent>0,"测试样本必须实际溢出");
      await page.keyboard.press("End");
      await page.waitForFunction(selector=>{const c=document.querySelector(selector);return c.scrollTop+c.clientHeight>=c.scrollHeight-2;},
        consent?".jabbar-consent-card":"#wechat-modal .contact-modal-card", {timeout:4000});
      assert.equal(await page.evaluate(()=>scrollY),bounds.y,"阅读弹窗时背景不可滚动");
      const last=card.locator(consent?".jabbar-consent-privacy":".contact-modal-hint");
      assert(await last.evaluate(el=>{const y=el.getBoundingClientRect();return y.top>=0 && y.bottom<=innerHeight+1;}),"末尾内容须能读全");
      await page.keyboard.press("Escape");
      assert(!(await card.isVisible()) && await opener.evaluate(el=>el===document.activeElement),"关闭并归还焦点");
      await opener.click();
      assert(await card.evaluate(el=>el.scrollTop<=1),"重新打开应从开头阅读");
      await page.keyboard.press("Escape");
    });
  }
  // 真正使用 200% 纯文本缩放：语言面板不能盖住增高后的页头，也不能让末项滚不到。
  for (const [width,height] of [[320,568],[390,844],[667,320]]) {
    await page.setViewportSize({width,height});
    for (const locale of width===667 ? ["de","ar"] : locales) {
      const prefix=locale==="zh"?"/":"/"+locale+"/";
      await bounded(`首页/200% 字号/${locale}/${width}`,18000,async()=>{
        await page.goto(origin+prefix,{waitUntil:"load"});
        await page.evaluate(()=>document.fonts.ready);
        await checkPhoneLanguagePanel(page,`${locale}/${width}/200%`);
      });
      await bounded(`询价页/200% 字号/${locale}/${width}`,18000,async()=>{
        await page.goto(origin+prefix+"inquiry/#contact",{waitUntil:"load"});
        await page.evaluate(()=>document.fonts.ready);
        const menu=page.locator(".site-nav-language"), summary=menu.locator("summary");
        const header=page.locator("header.site-nav");
        const assertContact=()=>page.waitForFunction(()=>{
          const target=document.querySelector("#contact").getBoundingClientRect();
          return target.top>=document.querySelector("header.site-nav").getBoundingClientRect().bottom-1
            && target.top<innerHeight && target.bottom>target.top;
        },null,{timeout:4000,polling:100});
        await assertContact();
        await summary.click();
        const bounds=await header.evaluate(el=>{
          const h=el.getBoundingClientRect(),p=el.querySelector(".language-options").getBoundingClientRect();
          const hits=[".site-nav-mobile-return-home",".site-nav-language summary"].every(s=>{
            const n=el.querySelector(s),r=n.getBoundingClientRect();
            return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          });
          return {bottom:p.bottom,visible:innerHeight,top:p.top,header:h.bottom,hits,overflow:document.documentElement.scrollWidth-innerWidth};
        });
        assert(bounds.hits && bounds.overflow<=1 && bounds.top>=bounds.header-1 && bounds.bottom<=bounds.visible+1,
          "语言面板不得覆盖控制或超出视口："+JSON.stringify(bounds));
        const options=menu.locator(".language-options a"); assert.equal(await options.count(),10);
        const last=options.last();
        await last.scrollIntoViewIfNeeded();
        assert(await last.evaluate(a=>{const r=a.getBoundingClientRect();return a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),"末项必须可点");
        await page.keyboard.press("Escape");
        assert(await summary.evaluate(el=>!el.parentElement.open && document.activeElement===el),"Esc 应关闭面板并返回语言按钮");
        await summary.click();
        const to=locale==="tr"?"en":"tr";
        await Promise.all([
          page.waitForURL(origin+"/"+to+"/inquiry/#contact"),
          menu.locator('a[lang="'+to+'"]').click()
        ]);
        await assertContact();
      });
    }
  }
  // 只检查列表内部的滚动距离无法发现被吸顶导航遮住的商品首行。
  for (const locale of locales) {
    await bounded("询价清单/200% 字号/"+locale,30000,async()=>{
      const sample=await ctx.newPage();
      try {
        await sample.bringToFront();
        await sample.setViewportSize({width:1024,height:768});
        const path=(locale==="zh"?"/":"/"+locale+"/")+"inquiry/";
        await sample.goto(origin+path,{waitUntil:"load"});
        const form=sample.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
        await form.locator("[name=product]").fill("QA");
        const add=form.locator(".inquiry-product-add"),rows=form.locator(".inquiry-product-row");
        const review=sample.locator(".inquiry-review");
        await add.click();
        if (!await review.evaluate(n=>n.open)) await review.locator(":scope > summary").click();
        for (const [key,value] of [["quantity","44"],["referenceUrl","not-a-valid-link"]]) {
          await rows.last().locator("[data-item-field="+key+"]").fill(value);
          await add.click();
        }
        assert.equal(await rows.count(),3,locale+" 单次操作应只新增一行");
        const product=rows.last().locator("[data-item-field=product]");
        const name="Boîte avec couvercle · ".repeat(5)+locale;
        await product.fill(name);
        await sample.evaluate(()=>document.fonts.ready);
        await sample.waitForFunction(()=>{
          const caption=document.querySelector(".inquiry-review li.is-editing > bdi");
          if(!caption)return false;
          const range=document.createRange();
          range.selectNodeContents(caption);
          const first=[...range.getClientRects()].find(r=>r.width>0&&r.height>0);
          return first && first.top>=document.querySelector("header.site-nav").getBoundingClientRect().bottom-1 &&
            caption.contains(document.elementFromPoint(first.x+first.width/2,first.y+first.height/2));
        },null,{timeout:5000});
        const edit=review.locator(".is-editing .inquiry-review-edit");
        await edit.scrollIntoViewIfNeeded();
        // 输入框本来就有焦点，单看焦点会把落空的点击也算成成功。
        await edit.evaluate(n=>n.addEventListener("click",()=>{ window.editHits=(window.editHits||0)+1; }));
        const button=await edit.boundingBox();
        assert(button?.width>0 && button.height>0,locale+" 未找到可见的编辑按钮");
        await sample.mouse.click(button.x+button.width/2,button.y+button.height/2);
        assert.equal(await sample.evaluate(()=>window.editHits),1,locale+" 长名称编辑按钮应收到且仅收到一次点击");
        assert(await product.evaluate(n=>n===document.activeElement),locale+" 长名称换行时单击编辑没有回到对应商品");
        assert.equal(await product.inputValue(),name);
      } finally {
        await sample.close();
      }
    });
  }
  await page.bringToFront();
  for (const [width,height] of [[375,667],[1024,768],[1366,768],[2560,1440]]) {
    await bounded(`viewport ${width}x${height}`,12000,()=>page.setViewportSize({width,height}));
    for (const locale of locales) {
      const label=locale+" "+width+"px";
      await bounded(label,60000,async()=>{
        const prefix = locale === "zh" ? "/" : "/"+locale+"/";
        await open(page,prefix,label);
        mark(label+" headline and navigation hit targets");
        const heading = await page.locator("h1").evaluate(el => {
          const r = document.createRange(); r.selectNodeContents(el);
          return [...r.getClientRects()].filter(b=>b.width).every(b=>b.left>=-1 && b.right<=innerWidth+1);
        });
        assert(heading, `${locale} ${width}: magnified headline outside viewport`);
        const panel = page.locator("header .site-nav-mobile-menu");
        const tool = page.locator("header .site-nav-tool-pill:visible").first();
        if (!await tool.count() && await panel.locator("summary").isVisible()) {
          await panel.locator("summary").click();
        }
        const link = page.locator('header a[href$="calculator/"]:visible').first();
        for (const item of [page.locator("header .site-nav-brand:visible").first(),link]) {
          await item.scrollIntoViewIfNeeded();
          assert(await item.evaluate(el => {
            const b=el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
          }), `${locale} ${width}: enlarged navigation controls overlap`);
        }
        mark(label+" follow calculator link");
        await Promise.all([
          page.waitForURL(origin+prefix+"calculator/",{waitUntil:"domcontentloaded",timeout:15000}),
          link.click({timeout:12000}),
        ]);
        assert.equal(new URL(page.url()).pathname,prefix+"calculator/",`${locale} ${width}: calculator navigation`);
      });
    }
  }
  console.log("Firefox native 200% text-only zoom: fixed viewport and DPR, 40 homepage paths, 22 homepage language/quote panels and 22 inquiry menu/anchor paths.");
} finally {
  try {
    if (ctx) await bounded("close Firefox",20000,()=>ctx.close());
    await bounded("remove disposable profile",10000,()=>rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:150}));
  } finally {
    clearTimeout(watchdog);
  }
}
