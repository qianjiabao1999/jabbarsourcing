import assert from "node:assert/strict";
import {chromium, webkit} from "playwright";
import {waitForStableTarget} from "./qa-stable-target.mjs";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
assert(["127.0.0.1","localhost","[::1]"].includes(new URL(base).hostname));
const langs = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const home = lang=>base+(lang==="zh"?"/":"/"+lang+"/");
const settle = p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
async function checkPages(p, lang) {
  const rail=p.locator(".phone-chapters");
  const current=async()=>{
    await settle(p);
    return rail.evaluate(row=>{
      const bounds=row.getBoundingClientRect();
      const range=document.createRange(), visible=[];
      for(const [i,a] of Array.from(row.children).entries()){
        const r=a.getBoundingClientRect();
        range.selectNodeContents(a);
        const text=range.getBoundingClientRect();
        if(text.right<=bounds.left+1.5 || text.left>=bounds.right-1.5) continue;
        if(r.left<bounds.left-1 || r.right>bounds.right+1 ||
          text.left<bounds.left-1 || text.right>bounds.right+1 ||
          !a.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) return [];
        visible.push(i);
      }
      return visible;
    });
  };
  const first=await current();
  // 新增的超窄外屏中，系统阿语字体可能更宽。能放下两项就不能只显示一项。
  const pairFits=p.viewportSize().width>=320 || await rail.evaluate(row=>{
    const range=document.createRange();
    const width=Array.from(row.children).slice(0,2).reduce((sum,a)=>{
      range.selectNodeContents(a);
      return sum+Math.max(44,Math.ceil(range.getBoundingClientRect().width)+4);
    },0);
    return width<=row.getBoundingClientRect().width;
  });
  assert(first.includes(0),lang+"：首项必须完整可点");
  if(pairFits)assert(first.includes(1),lang+"：窄屏首组须完整显示前两个栏目");
  // 宽度含小数，向前向后逐页累加像素会把末端栏目切掉。
  for(const forward of [true,false]){
    const button=p.locator(".chapter-shift-"+(forward!==(lang==="ar")?"right":"left"));
    const seen=new Set(await current());
    for(let i=0;i<5 && await button.getAttribute("aria-disabled")==="false";i++){
      await button.tap();
      const visible=await current();
      assert(visible.length,lang+"：翻页后栏目被截断");
      for(const n of visible)seen.add(n);
    }
    assert.equal(seen.size,5,lang+"：须能双向翻到所有栏目");
  }
  assert.deepEqual(await current(),first,lang+"：返回第一组后不能累积偏移");
}
async function check(b,lang,mode,baseline) {
  const noJS=mode.startsWith("nojs"), desktop=mode==="nojs", writes=[], errors=[];
  const ctx=await b.newContext({viewport:desktop?{width:1280,height:800}:{width:320,height:568},
    isMobile:!desktop,hasTouch:!desktop,javaScriptEnabled:!noJS,reducedMotion:"reduce",serviceWorkers:"block"});
  let blocked=0, failCoverage=mode==="failure", coverageRequests=0, placement;
  try {
    await ctx.route("**/*",route=>{
      const request=route.request(),url=new URL(request.url());
      if (!["GET","HEAD"].includes(request.method())) {writes.push(request.method());return route.abort();}
      if (url.searchParams.has("product") || url.searchParams.has("note")) {writes.push("url");return route.abort();}
      if (mode==="failure" && url.pathname==="/assets/order-subtotals.js"){
        coverageRequests++;
        if(failCoverage)return route.abort();
      }
      if(mode==="failure" && url.pathname==="/assets/inquiry-form.js"){blocked++;return route.abort();}
      return url.origin===base?route.continue():route.abort();
    });
    const p=await ctx.newPage();
    p.setDefaultTimeout(8000);p.on("pageerror",e=>errors.push(e.message));
    if(mode==="normal"){
      await p.goto(home(lang),{waitUntil:"load"});
      assert(!await p.locator(".shipment-ticker").isVisible());
      const links=p.locator(".phone-chapters a");
      assert.equal(await links.count(),5);
      await p.evaluate(()=>document.fonts.ready);
      if(lang==="ar"){
        // 320px 以下导航边距会收窄；左键必须避开 WebKit 的原生浮动滚动条。
        for(const width of [280,300,318,319,320]){
          await p.setViewportSize({width,height:568});
          await waitForStableTarget(p.locator(".phone-chapters"),"阿语外屏 "+width);
          const left=await p.locator(".chapter-shift-left").boundingBox();
          assert(left && left.x>=17 && left.width>=24,"阿语 "+width+"px 左键进入根滚动条触控区");
          await checkPages(p,lang);
        }
      }else if(lang!=="zh")await checkPages(p,lang);
      // WebKit 在部分系统默认跳过链接，Chromium 必须真实按键前进与后退。
      const keyboard=b.browserType()===chromium;
      for(const [step,i] of [0,1,2,3,4,3,2,1,0].entries()){
        if(step===0 || !keyboard)await links.nth(i).focus();
        else await p.keyboard.press(step>4?"Shift+Tab":"Tab");
        await settle(p);
        const ok=await links.nth(i).evaluate(a=>{
          const r=a.getBoundingClientRect(),bounds=a.parentElement.getBoundingClientRect();
          return document.activeElement===a && getComputedStyle(a.parentElement).maskImage==="none" &&
            a.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)) &&
            (r.width>bounds.width || r.left>=bounds.left-1 && r.right<=bounds.right+1);
        });
        assert(ok,lang+"：手机导航的第 "+(i+1)+" 个焦点必须在可见区域");
      }
      await p.setViewportSize({width:844,height:390});
      await settle(p);
      const rails=p.locator(".sourcing-gallery .gallery-rail");
      assert.equal(await rails.count(),2);
      for(const [index,rail] of (await rails.all()).entries()){
        const scope=b.browserType().name()+" "+lang+" 图库 "+(index+1);
        await rail.scrollIntoViewIfNeeded();
        await rail.focus();
        await waitForStableTarget(rail,scope+"：横屏与聚焦");
        assert(await rail.evaluate(el=>document.activeElement===el),scope+"：图库未获得焦点");
        assert(await rail.evaluate(el=>el.scrollWidth>el.clientWidth &&
          ["auto","scroll"].includes(getComputedStyle(el).overflowX) &&
          getComputedStyle(el.firstElementChild).animationName==="none"),lang+"：减少动态效果时仍能手动滚动图库");
        if(keyboard) {
          await p.keyboard.press("ArrowRight");
          await p.waitForFunction(()=>document.activeElement.scrollLeft>0);
          // 首次位移只代表开始滚动。等键盘步进结束，再单独验证最末一张。
          await waitForStableTarget(rail,scope+"：方向键");
          assert(await rail.evaluate(el=>el.scrollLeft>0),scope+"：方向键滚动回退");
        }
        await rail.evaluate(el=>el.scrollTo({left:el.scrollWidth,behavior:"instant"}));
        await waitForStableTarget(rail,scope+"：末图");
        const bounds=await rail.evaluate(el=>({left:el.scrollLeft, max:el.scrollWidth-el.clientWidth}));
        assert(bounds.left>=bounds.max-2,scope+"：未滚动到末尾 "+JSON.stringify(bounds));
        await rail.locator("figure:visible").last().locator("img").last().waitFor({state:"visible"});
        await p.waitForFunction(()=>{
          const el=document.activeElement,box=el.getBoundingClientRect();
          return el.scrollLeft+el.clientWidth>=el.scrollWidth-2 && [...el.querySelectorAll("img")].some(img=>{
            const r=img.getBoundingClientRect();
            return img.naturalWidth>0 && r.right>box.right-48 && r.left<box.right;
          });
        });
      }
      await p.setViewportSize({width:320,height:568});
    }
    await p.goto(home(lang)+"inquiry/",{waitUntil:"load"});
    const help=p.locator(".inquiry-load-help"),submit=p.locator(".js-inquiry-direct");
    if(mode==="normal"){
      assert(await help.isHidden() && await submit.isVisible(),lang+"：脚本加载后还原正常提交区");
    }else{
      if(mode==="failure")assert(blocked>0);
      const wa=help.locator("a");
      assert(await wa.isVisible() && await submit.isDisabled() && !await submit.isVisible(),lang+"：不展示不可提交的等待按钮");
      assert.equal(await wa.getAttribute("href"),"https://wa.me/8618658925544");
      assert.equal(await wa.getAttribute("target"),"_blank");
      assert((await wa.getAttribute("rel")).includes("noopener"));
      assert((await help.innerText()).trim().length>20);
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    if(!desktop){
      placement=await p.evaluate(async()=>{
        await document.fonts.ready;
        const top=sel=>document.querySelector(sel).getBoundingClientRect().top;
        return [top("[name=product]"),top("[name=contact]"),top(".inquiry-trust-points")];
      });
      assert(placement[0]<placement[1] && placement[1]<placement[2],lang+"：服务说明应排在必填项之后");
      if(mode!=="normal")assert(placement.slice(0,2).every((y,i)=>Math.abs(baseline[i]-y)<=2),lang+"：脚本加载前后表单不可跳动");
    }
    const calculator=home(lang)+"calculator/";
    await p.goto(calculator,{waitUntil:"load"});
    const manual=p.locator("#cbm-calculator"),calculate=manual.locator('button[type="submit"]');
    const calcHelp=manual.locator(".calculator-load-help");
    if(noJS){
      assert(await calcHelp.isVisible() && await calculate.isDisabled());
      assert(await p.locator(".calculator-results").isHidden());
      assert.equal(await calcHelp.locator("a").evaluate(a=>a.href),home(lang)+"inquiry/");
      assert(await manual.locator("input,textarea,select").evaluateAll(fields=>fields.every(f=>f.matches(":disabled"))));
      await manual.evaluate(form=>{
        form.querySelector("#product").value="Sample";
        form.querySelector("#note").value="Local test";
        form.querySelector("button[type=submit]").click();
      });
      await p.keyboard.press("Enter");
      assert.equal(p.url(),calculator);
    }else{
      assert(await calcHelp.isHidden() && await calculate.isEnabled());
      if(mode==="failure"){
        // 询价页和计算器均已请求过静态脚本，仅计 Excel 面板随后触发的加载。
        const beforeExcel=coverageRequests;
        await p.locator('[data-calculator-mode="excel"]').click();
        const loader=p.locator("[data-order-load]");
        // 指针移入已触发预加载；失败时旧按钮会在 click 前被替换。
        // 用键盘发起第一次真实激活，保留后面的鼠标悬停和单击重试。
        if(await loader.count())await loader.press("Enter");
        await p.locator('[data-order-analyzer] [role="alert"]').waitFor();
        assert.equal(coverageRequests-beforeExcel,1,lang+"：首次加载失败应只发起一次依赖请求");
        failCoverage=false;
        const retry=p.locator('[data-order-analyzer] .order-analyzer__apply:not([data-order-apply])');
        await retry.hover();
        await settle(p);
        assert.equal(coverageRequests-beforeExcel,1,lang+"：仅悬停不能误触重试");
        await retry.click();
        await p.locator("[data-order-file]").waitFor({state:"attached"});
        assert.equal(coverageRequests-beforeExcel,2,lang+"：点击一次重试应完成加载且不重复请求");
      }
    }
    assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    return placement;
  }finally{await ctx.close();}
}
for(const engine of [chromium,webkit]){
  const b=await engine.launch();
  try {
    for(const lang of langs){
      const placement=await check(b,lang,"normal");
      for(const mode of ["failure","nojs","nojs-phone"])await check(b,lang,mode,placement);
      console.log("%s %s：手机焦点、横屏图库和询价加载异常通过",engine.name(),lang);
    }
  }finally{await b.close();}
}
