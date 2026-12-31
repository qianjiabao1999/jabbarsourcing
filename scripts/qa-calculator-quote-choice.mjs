// 使用合成表格；可访问本地或正式域名，只允许同源读取。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const path = lang => lang==="zh"?"/":"/"+lang+"/";
// 体积工具和首页使用不同的导航；两种阅读方向与菜单展开时都要能点到右侧报价。
async function checkQuotePosition(page, link, scope) {
  const actual = await link.evaluate(async a => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rect = a.getBoundingClientRect(), range = document.createRange();
    range.selectNodeContents(a);
    const text = range.getBoundingClientRect();
    const x = (rect.left + rect.right) / 2, y = (rect.top + rect.bottom) / 2;
    const controls = [...a.parentElement.querySelectorAll(":scope > a,:scope > details > summary")]
      .map(el => el.getBoundingClientRect()).filter(r => r.width && r.height);
    return {
      inset: innerWidth - rect.right, height: rect.height, hit: a.contains(document.elementFromPoint(x,y)),
      offset: Math.abs(x - (text.left + text.right) / 2),
      overlap: controls.some((r,i) => controls.slice(i+1).some(b =>
        Math.min(b.right,r.right) - Math.max(b.left,r.left) > 1 &&
        Math.min(b.bottom,r.bottom) - Math.max(b.top,r.top) > 1))
    };
  });
  assert(actual.inset >= -1 && actual.inset <= 32 && actual.height >= 48 &&
    actual.offset <= 1 && actual.hit && !actual.overlap, scope + "：报价靠右居中、无遮挡 " + JSON.stringify(actual));
}
const file = {name:"QA-cups.csv",mimeType:"text/csv",buffer:Buffer.from("商品名称,数量,总体积(m³),总重(kg),金额(USD)\r\nQA Cup,10,0.5,12,9\r\n")};
for(const engine of [chromium,webkit]){
  const browser = await engine.launch();
  try { for(const [i,lang] of locales.entries()){
    const c=await browser.newContext({viewport:{width:engine===webkit?390:320,height:812},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
    try{
      const writes=[];
      await c.route("**/*",r=>{
        const q=r.request();
        if(!["GET","HEAD"].includes(q.method())){writes.push(q.method());return r.abort();}
        return new URL(q.url()).origin===base?r.continue():r.abort();
      });
      const p=await c.newPage(), home=base+path(lang), calc=home+"calculator/", inquiry=home+"inquiry/";
      const go=async()=>{await p.goto(calc,{waitUntil:"domcontentloaded"});await p.waitForFunction(()=>!document.getElementById("unit").disabled);};
      const nav=p.locator("header.site-nav .site-nav-quote:visible"), box=p.locator(".calculator-quote-choice");
      const open=async()=>{await nav.focus();await nav.press("Enter");await box.waitFor();await p.waitForFunction(()=>!!document.querySelector("[data-quote-attach]:focus"));};
      await go();
      const originalSize = p.viewportSize();
      for (const viewport of [originalSize,{width:768,height:360}]) {
        await p.setViewportSize(viewport);
        const scope = engine.name() + "/" + lang + "/" + viewport.width;
        await checkQuotePosition(p,nav,scope);
        for (const selector of [".site-nav-language",".site-nav-mobile-menu"]) {
          const summary = p.locator(selector + " summary");
          await summary.tap();
          await p.locator(selector + "[open] nav").waitFor();
          await checkQuotePosition(p,nav,scope + selector);
          await summary.tap();
          await p.locator(selector + " nav").waitFor({state:"hidden"});
        }
      }
      await p.setViewportSize(originalSize);
      await nav.click();await p.waitForURL(inquiry);assert.equal(await p.locator(".inquiry-estimate").count(),0);
      await p.locator("[data-direct-inquiry-ready]").waitFor();
      await p.locator('[name=contact]').fill("buyer@example.invalid");
      const manual=async()=>{
        await go();
        for(const [name,val] of [["length","60"],["width","40"],["height","30"],["qty","750"]])await p.locator("#"+name).fill(val);
        await p.locator(".calculator-optional-summary").click();
        await p.locator("#product").fill("QA cup");await p.locator("#weight").fill("80");
      };
      await manual();
      const note=await p.locator("[data-volume-scope]").innerText();
      assert(note.trim().length>0);
      await open();await p.keyboard.press("Escape");await box.waitFor({state:"hidden"});
      assert(await nav.evaluate(a=>a===document.activeElement),"取消后焦点回原入口");
      assert.equal(await p.evaluate(()=>sessionStorage.getItem("jabbarCalcResult")),null);
      if(i===0){
        const [other]=await Promise.all([c.waitForEvent("page"),nav.click({modifiers:["ControlOrMeta"]})]);
        await other.waitForURL(inquiry);await other.locator("[data-direct-inquiry-ready]").waitFor();
        assert.equal(await other.locator(".inquiry-estimate").count(),0);await other.close();
        await box.waitFor({state:"hidden"});
        // 禁用原生弹窗 API，验证旧浏览器仍能看见、操作和退出选择框。
        await p.evaluate(()=>Object.defineProperty(document.querySelector(".calculator-quote-choice"),"showModal",{value:undefined,configurable:true}));
        await open();assert(await box.evaluate(el=>el.hasAttribute("data-fallback")));
        assert(await box.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth+1;}));
        await p.keyboard.press("Shift+Tab");assert(await box.locator("[data-quote-cancel]").evaluate(el=>el===document.activeElement));
        await p.keyboard.press("Tab");assert(await box.locator("[data-quote-attach]").evaluate(el=>el===document.activeElement));
        await p.keyboard.press("Escape");await box.waitFor({state:"hidden"});
        assert(await nav.evaluate(el=>el===document.activeElement && !el.closest('[aria-hidden="true"]')));
        await p.evaluate(()=>delete document.querySelector(".calculator-quote-choice").showModal);
      }
      await open();await box.locator("[data-quote-plain]").click();await p.waitForURL(inquiry);await p.locator("[data-direct-inquiry-ready]").waitFor();
      assert.equal(await p.locator(".inquiry-estimate").count(),0);
      assert.equal(await p.locator('[name=contact]').inputValue(),"buyer@example.invalid","不附本次估算不得清除自己原有的询价草稿");
      await manual();await open();await p.keyboard.press("Enter");await p.waitForURL(inquiry);
      const report=p.locator(".inquiry-estimate-text");await report.waitFor({state:"attached"});
      assert((await report.textContent()).includes(note));assert.equal(await p.locator('[name=product]').inputValue(),"QA cup");
      assert.equal(await p.evaluate(()=>sessionStorage.getItem("jabbarCalcResult")),null);
      // 明确清除这次测试手算草稿，避免把它误认作第二次交接。
      await p.locator(".inquiry-draft-clear").click();await p.locator(".inquiry-clear-confirm").click();
      await go();await p.locator('[data-calculator-mode="excel"]').click();
      await p.locator("[data-order-load]").click();
      await p.locator("[data-order-file]").setInputFiles(file);
      await p.waitForFunction(()=>document.querySelector("[data-order-export]:enabled") && !document.querySelector("[data-order-results]").hidden);
      const excelScope = p.locator(".order-analyzer__container").getByText(note, {exact:true});
      assert.equal(await excelScope.count(), 1, "结果应保留一份完整的本语种承重提示");
      assert(await excelScope.isVisible());
      await open();await box.locator("[data-quote-attach]").click();await p.waitForURL(inquiry);await report.waitFor({state:"attached"});
      assert((await report.textContent()).includes(file.name));assert((await report.textContent()).includes(note));
      const next=locales[(i+1)%10];await p.locator(".site-nav-language summary").click();
      await p.locator('.site-nav-language a[href="'+path(next)+'inquiry/"]').click();await p.waitForURL(base+path(next)+"inquiry/");await report.waitFor({state:"attached"});
      const target=await p.locator("script[data-volume-scope]").getAttribute("data-volume-scope");
      assert(target && target!==note && (await report.textContent()).includes(target));assert(!(await report.textContent()).includes(note));
      if(i===0){
        // 已打开的旧版计算器没有 scope 节点；新版懒加载 Excel 解析器仍可解析并生成完整交接。
        await go();await p.locator("[data-volume-scope]").evaluate(el=>el.remove());
        await p.locator('[data-calculator-mode="excel"]').click();await p.locator("[data-order-load]").click();
        await p.locator("[data-order-file]").setInputFiles(file);
        await p.waitForFunction(()=>document.querySelector("[data-order-export]:enabled") && !document.querySelector("[data-order-results]").hidden);
        const link=p.locator("[data-order-inquiry]");await link.waitFor();
        assert.equal(await excelScope.count(),0, "旧页未提供承重提示时不能凭空生成");
        const coverage = await p.evaluate(() => window.JabbarOrderVolume.assess("zh",1,1,0.5).coverage);
        assert(await p.locator(".order-analyzer__container").getByText(coverage,{exact:true}).isVisible());
        await link.evaluate(el=>el.addEventListener("click",e=>{
          el.dataset.qaSummary=JSON.parse(sessionStorage.getItem("jabbarCalcResult"))?.message || "";
          e.preventDefault();
        },{once:true}));
        await link.click();
        const raw=await link.getAttribute("data-qa-summary");
        assert(raw && raw.includes(file.name) && !raw.endsWith(" · ") && !raw.includes("undefined"));
      }
      // 先手算再选表：当前页工具按钮不能导致重载，换语后也不能把旧手算带去询价。
      await p.evaluate(()=>sessionStorage.clear());
      await manual();
      await p.locator(".site-nav-tool-pill").click();
      assert.equal(await p.locator("#qty").inputValue(),"750");
      assert.equal(await p.locator("#product").inputValue(),"QA cup");
      await open();
      const preview = box.locator("#quote-contents");
      assert((await preview.innerText()).includes(await p.locator("[data-total-cbm]").innerText()));
      await p.keyboard.press("Escape");
      await p.locator('[data-calculator-mode="excel"]').click();
      if(await p.locator("[data-order-load]").count())await p.locator("[data-order-load]").click();
      await p.locator("[data-order-file]").setInputFiles(file);
      await p.locator("[data-order-inquiry][href]").waitFor();
      await open();
      assert((await preview.innerText()).includes("USD") && !(await preview.innerText()).includes("750"));
      await p.keyboard.press("Escape");
      await p.locator(".site-nav-language summary").click();
      await p.locator('.site-nav-language a[href="'+path(next)+'calculator/"]').click();
      await p.waitForURL(base+path(next)+"calculator/");
      await p.locator("[data-excel-reselect]").waitFor();
      assert.equal(await p.locator('[data-calculator-mode="excel"]').getAttribute("aria-selected"),"true");
      assert(await p.evaluate(()=>!JSON.stringify(sessionStorage).includes("QA-cups.csv")));
      await nav.click();
      await p.waitForURL(base+path(next)+"inquiry/");
      await p.locator("[data-direct-inquiry-ready]").waitFor();
      assert.equal(await p.locator(".inquiry-estimate-text").count(),0);
      // 即使询价页被重建，站内返回也要保留 Excel 入口，但不能交回文件。
      await p.reload({waitUntil:"domcontentloaded"});
      await p.locator("[data-direct-inquiry-ready]").waitFor();
      const source=await p.evaluate(()=>history.state?.jabbarQuoteNumbersV1);
      assert.deepEqual(Object.keys(source).sort(),["at","excel"]);
      assert.equal(source.excel,true);
      await p.locator(".site-nav-mobile-return-home").click();
      await p.waitForURL(base+path(next)+"calculator/");
      const again=p.locator("[data-excel-reselect] button");
      await again.waitFor();
      await p.waitForFunction(()=>{
        const button=document.querySelector("[data-excel-reselect] button");
        const r=button.getBoundingClientRect(), head=document.querySelector("header.site-nav").getBoundingClientRect();
        return r.top>=head.bottom-1 && r.bottom<=innerHeight+1 &&
          button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      });
      assert.equal(await p.locator('[data-calculator-mode="excel"]').getAttribute("aria-selected"),"true");
      const [chooser]=await Promise.all([p.waitForEvent("filechooser"),again.tap()]);
      await chooser.setFiles(file);
      await p.locator("[data-order-inquiry][href]").waitFor();
      assert.equal(await again.count(),0);
      assert.deepEqual(writes,[]);console.log("%s %s：无结果直达、键盘选择、手算、选表与换语隔离通过",engine.name(),lang);
    }finally{await c.close();}
  }}finally{await browser.close();}
}
