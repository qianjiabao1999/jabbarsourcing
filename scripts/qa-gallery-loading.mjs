import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const home = lang => base + (lang === "zh" ? "/" : "/" + lang + "/");
async function check(browser, width, lang, mode = "normal") {
  const ctx = await browser.newContext({viewport:{width,height:width===390?844:900},isMobile:width===390,
    hasTouch:width===390,serviceWorkers:"block",javaScriptEnabled:mode!=="nojs"});
  const requests = new Set();
  try {
    await ctx.route("**/*", route => {
      const req=route.request(), url=new URL(req.url());
      if(url.origin!==base || !["GET","HEAD"].includes(req.method())) return route.abort();
      if(mode==="offline-loader" && url.pathname.endsWith("/site-home-enhancements.js")) return route.abort();
      if(url.pathname.includes("/assets/gallery/")) requests.add(url.pathname);
      return route.continue();
    });
    const page=await ctx.newPage();
    await page.goto(home(lang),{waitUntil:"load"});
    const rail=page.locator(".sourcing-gallery .gallery-rail").first();
    if(mode==="normal") {
      await page.locator('[data-gallery-photos-managed="1"]').first().waitFor({state:"attached"});
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(()=>scrollY),0);
      assert((await rail.boundingBox()).y> (width===390?844:900)+220);
      // 瀑布之外的服务区可能使用单张相册照片；不属于两条图库轨道的请求。
      const other=await page.locator("img:not(.sourcing-gallery img)").evaluateAll(imgs=>imgs.filter(i=>i.currentSrc).map(i=>new URL(i.currentSrc).pathname));
      const unused=Array.from(requests).filter(path=>!other.includes(path));
      assert.deepEqual(unused,[],lang+"：未滚动不应下载图库");
    }
    await rail.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>{
      const rail=document.querySelector(".gallery-rail"), box=rail.getBoundingClientRect();
      return Array.from(rail.querySelectorAll("img")).some(img=>{
        const r=img.getBoundingClientRect();
        return img.complete && img.naturalWidth>0 && r.width>0 && r.bottom>0 && r.top<innerHeight && r.left<box.right && r.right>box.left;
      });
    },null,{timeout:12000});
    assert(requests.size>0);
    return mode==="normal"?1:0;
  } finally { await ctx.close(); }
}
const totals=await Promise.all([chromium,webkit].map(async engine=>{
  let count=0;const b=await engine.launch();
  try{for(const width of [390,1280]){
    for (const lang of locales) count+=await check(b,width,lang);
    if(width===390) for(const mode of ["nojs","offline-loader"]) await check(b,width,"en",mode);
    console.log("%s %dpx：十语首屏不抢载、滚到图库显示真实照片，通过",engine.name(),width);
  }}finally{await b.close();}return count;
}));
assert.equal(totals.reduce((a,b)=>a+b),40);
