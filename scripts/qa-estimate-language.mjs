// 同一条估算换语后，应与直接在目标语计算的报告完全一致。正式域名可只读复查。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales=["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const pathOf=l=>l==="zh"?"/":"/"+l+"/";
const product="QA · 蓝色杯",note="Pack A · 产品: original\nNotes: do not translate";
for (const [engine,width] of [[chromium,320],[webkit,390]]) {
  const browser=await engine.launch();
  try { for(const [i,lang] of locales.entries()){
    const target=locales[(i+1)%10],c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block"});
    try {
      const writes=[];
      await c.route("**/*",r=>{const q=r.request();if(!["GET","HEAD"].includes(q.method())){writes.push(q.method());return r.abort();}
        return new URL(q.url()).origin===base?r.continue():r.abort();});
      const p=await c.newPage(), expectedPage=await c.newPage();
      async function calc(page, l) {
        await page.goto(base+pathOf(l)+"calculator/",{waitUntil:"domcontentloaded"});
        await page.waitForFunction(()=>!document.querySelector("#unit").disabled);
        await page.locator(".calculator-optional-summary").click();
        const scenario=[["60","40","30","25",""],["100","100","100","65","0"],["100","100","100","70","2.25"],["1","2","0.1","1","0.0001"]][i%4];
        for(const [j,id] of ["length","width","height","qty","weight"].entries()) await page.locator("#"+id).fill(scenario[j]);
        await page.locator("#product").fill(product);await page.locator("#note").fill(note);
        await page.evaluate(()=>window.addEventListener("jabbar:calc-result",e=>{window.__qaReport=e.detail.message;},{once:true}));
        await page.locator("#cbm-calculator button[type=submit]").click();
        return page.evaluate(()=>window.__qaReport);
      }
      const original=await calc(p,lang),expected=await calc(expectedPage,target);
      await expectedPage.close();
      await p.locator(".calculator-inquiry-cta:visible").click();await p.waitForURL(base+pathOf(lang)+"inquiry/");
      let report=p.locator(".inquiry-estimate-text");
      await report.waitFor({state:"attached"});
      assert.equal(await report.textContent(),original);
      const nameField=p.locator('[name="product"]'), choice=p.locator(".inquiry-estimate-choice");
      await nameField.fill(product+" X");await choice.waitFor();
      await nameField.fill(product);
      await choice.waitFor({state:"detached"});await report.waitFor({state:"attached"});
      assert.equal(await report.textContent(),original);
      await p.reload({waitUntil:"domcontentloaded"});
      await report.waitFor({state:"attached"});assert.equal(await choice.count(),0);
      assert.equal(await report.textContent(),original);
      const conflict = i % 4 === 0;
      if(conflict) {
        await p.locator('[name="product"]').fill("Different product");
        await p.locator(".inquiry-estimate-choice").waitFor();
      }
      await p.locator(".site-nav-language summary").click();
      await p.locator('.site-nav-language a[href="'+pathOf(target)+'inquiry/"]').click();await p.waitForURL(base+pathOf(target)+"inquiry/");
      if(conflict) {
        assert.equal(await p.locator('[name="product"]').inputValue(),"Different product");
        await p.locator(".inquiry-estimate-use").click();
      }
      await report.waitFor({state:"attached"});assert.equal(await report.textContent(),expected);
      assert.equal(await p.locator('[name="product"]').inputValue(),product);
      await p.reload({waitUntil:"domcontentloaded"});await report.waitFor({state:"attached"});assert.equal(await report.textContent(),expected);
      assert.deepEqual(writes,[]);console.log(engine.name(),lang+"→"+target,"摘要、数值和用户文本一致");
    } finally {await c.close();}
  }} finally {await browser.close();}
}
