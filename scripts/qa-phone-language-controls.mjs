import assert from "node:assert/strict";

// 同一套命中、整词换行检查在 WebKit、Chromium 和 Firefox 真 200% 字号下复用。
export async function checkPhoneLanguagePanel(page, label) {
  const menu = page.locator(".site-nav-language"), trigger = menu.locator("summary");
  await trigger.click();
  const bounds = await menu.evaluate(menu => {
    const quote = document.querySelector(".phone-quote"), q = quote.getBoundingClientRect();
    const h = document.querySelector("header.site-nav").getBoundingClientRect();
    const rail = document.querySelector(".phone-chapters").getBoundingClientRect();
    const p = menu.querySelector(".language-options").getBoundingClientRect();
    const range = document.createRange(), node = quote.firstChild;
    range.selectNodeContents(quote);
    const t = range.getBoundingClientRect();
    const entireWords = [...node.textContent.matchAll(/\S+/gu)].every(word => {
      range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
      return range.getClientRects().length === 1;
    });
    return {top:p.top, bottom:p.bottom, left:p.left, right:p.right, header:h.bottom,
      width:innerWidth,height:innerHeight, overflow:document.documentElement.scrollWidth-innerWidth,
      quoteHit:quote.contains(document.elementFromPoint(q.x+q.width/2,q.y+q.height/2)),
      onRight:q.left>=rail.right-1 && q.right<=innerWidth+1 && rail.width>=44,
      centered:Math.abs(t.left+t.right-q.left-q.right)<=2,
      words:!/^(de|ru)$/.test(document.documentElement.lang) || (entireWords && q.right-t.right>=11 && getComputedStyle(quote,"::after").content!=="none")};
  });
  assert(bounds.top>=bounds.header-1 && bounds.bottom<=bounds.height+1 && bounds.left>=0 && bounds.right<=bounds.width+1 && bounds.overflow<=1 && bounds.bottom>bounds.top,
    `${label}: 语言面板应完整位于页头下方的可用视口 ${JSON.stringify(bounds)}`);
  assert(bounds.quoteHit && bounds.onRight && bounds.centered && bounds.words,
    `${label}: 报价可点、右侧居中、长词完整，章节栏仍可滑 ${JSON.stringify(bounds)}`);
  const links = menu.locator(".language-options a");
  assert.equal(await links.count(),10,label);
  for (const option of await links.all()) {
    await option.scrollIntoViewIfNeeded();
    assert(await option.evaluate(el=>{
      const b=el.getBoundingClientRect(), p=el.parentElement.getBoundingClientRect();
      return b.top>=p.top-1 && b.bottom<=p.bottom+1 && el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
    }), `${label}: 每一项语言均可滚到并点中`);
  }
  await page.keyboard.press("Escape");
  assert(await trigger.evaluate(el=>!el.parentElement.open && document.activeElement===el),`${label}: 关闭后焦点回到语言按钮`);
}

export async function checkReadingLanguage(page, base, home, locale, nextHome, next, label) {
  const menu = page.locator(".site-nav-language"), trigger=menu.locator("summary");
  const reviews = page.locator("#reviews");
  // 新文档的 URL 已到达，不代表浏览器已完成原生锚点定位；只观察实际画面，不代替站点滚动。
  const visibleStage=async stage=>{
    const pos=await page.evaluate(stage=>new Promise(resolve=>{
      let previous,quiet=0,frame=0,last;
      const done=ok=>{clearTimeout(timer);cancelAnimationFrame(frame);resolve({...last,ok});};
      const timer=setTimeout(()=>done(false),8000);
      const tick=()=>{
        const rect=document.querySelector(stage==="reviews"?"#reviews h2":"main h1").getBoundingClientRect();
        const bar=document.querySelector("header.site-nav").getBoundingClientRect().bottom;
        last={y:scrollY,top:rect.top,bottom:rect.bottom,bar,viewport:innerHeight,hash:location.hash};
        const onScreen=rect.top>=bar-1 && rect.bottom<=innerHeight && (stage==="reviews"?scrollY>1:scrollY<=1);
        quiet=onScreen && previous && Math.abs(previous.y-scrollY)<1 && Math.abs(previous.top-rect.top)<1?quiet+1:0;
        previous=last;
        if(quiet>=3)done(true);else frame=requestAnimationFrame(tick);
      };
      frame=requestAnimationFrame(tick);
    }),stage);
    assert(pos.ok,`${label}: 换语前需实际读到 ${stage} ${JSON.stringify(pos)}`);
    return pos;
  };
  const readReviews = async () => {
    await reviews.evaluate(el=>scrollTo({top:scrollY+el.getBoundingClientRect().top-20,behavior:"instant"}));
    await page.waitForFunction(()=>document.querySelector('.phone-chapters [aria-current="location"]')?.hash==="#reviews");
  };
  const switchTo = async (lang, dest) => {
    await trigger.click();
    const option=menu.locator(`a[lang="${lang==="zh"?"zh-CN":lang}"]`);
    assert.equal(await option.getAttribute("href"),dest,label+": 可复制、键盘或触屏激活的语言链接均对应阅读位置");
    await Promise.all([page.waitForURL(base+dest),option.click()]);
  };
  await readReviews(); // 无锚点，直接手动滚到客户评价。
  await switchTo(next,nextHome+"#reviews");
  const landed=await visibleStage("reviews");
  if(["fr","ar","de","ru"].includes(locale)){
    await page.mouse.move(190,420);
    await page.mouse.wheel(0,-Math.ceil(landed.y+landed.viewport));
  } else await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
  await visibleStage("home");
  await switchTo(locale,home); // 旧 #reviews，读者已经回到首屏。
  await page.locator('.phone-chapters a[href="#services"]').click();
  await page.waitForURL(base+home+"#services");
  await readReviews(); // 有旧 #services，阅读的已经是评价。
  await trigger.click();
  const y=await page.evaluate(()=>scrollY);
  await menu.locator("a[aria-current]").click();
  assert(await trigger.evaluate(el=>!el.parentElement.open && document.activeElement===el),label+": 重选当前语种只收起菜单");
  assert.equal(page.url(),base+home+"#services",label);
  assert(Math.abs(await page.evaluate(()=>scrollY)-y)<=1,label+": 重选同语不移动阅读位置");
  await switchTo(next,nextHome+"#reviews");
  const footer = page.locator(".site-footer-language-select");
  await footer.scrollIntoViewIfNeeded(); // 确实到了页尾，此时来源应为联系区域，而非旧评价锚点。
  await Promise.all([page.waitForURL(base+home+"#contact"),footer.selectOption(locale)]);
  await page.goto(base+home, {waitUntil:"load"});
}
