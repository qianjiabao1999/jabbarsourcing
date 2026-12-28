import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const ONLY_RACE_QA = process.env.ONLY_RACE_QA === "1";
const ONLY_HOME_FOCUS_QA = process.env.ONLY_HOME_FOCUS_QA === "1";
assert(!(ONLY_RACE_QA && ONLY_HOME_FOCUS_QA), "只能选择一种浏览器专项");
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const homePath = (locale) => locale === "zh" ? "/" : `/${locale}/`;

async function contextFor(browser, width, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, ...options });
  await context.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true }));
  // 本地验证不加载第三方统计，也不提交表单。
  await context.route(/https:\/\/(?:www\.googletagmanager\.com|www\.google-analytics\.com|www\.clarity\.ms|c\.clarity\.ms|challenges\.cloudflare\.com)\//, route => route.abort());
  await context.route("**/*", route => route.request().method() === "POST" ? route.abort() : route.fallback());
  return context;
}

async function waitForScrollSettled(page, scope) {
  // 仅观察真实滚动，不发起或取消滚动；动画或布局持续不稳定必须明确失败。
  const state = await page.evaluate(() => new Promise(resolve => {
    const started = performance.now();
    let lastY = scrollY;
    let stableSince = started;
    let frame;
    const finish = settled => {
      clearTimeout(timeout);
      cancelAnimationFrame(frame);
      resolve({ settled, y: scrollY, elapsed: performance.now() - started });
    };
    const timeout = setTimeout(() => finish(false), 8000);
    const sample = now => {
      if (Math.abs(scrollY - lastY) > 0.25) {
        lastY = scrollY;
        stableSince = now;
      }
      if (now - stableSince >= 180) finish(true);
      else frame = requestAnimationFrame(sample);
    };
    frame = requestAnimationFrame(sample);
  }));
  assert(state.settled, `${scope}: 滚动在 8 秒内未稳定 ${JSON.stringify(state)}`);
}

async function sectionPosition(page, id) {
  return page.evaluate(id => {
    const section = document.getElementById(id);
    const label = [...section.querySelectorAll(".section-code,h1,h2")].find(element => element.getBoundingClientRect().height > 0)
      || section.querySelector("a,button") || section;
    const box = label.getBoundingClientRect();
    return { headerBottom: document.querySelector(".site-nav").getBoundingClientRect().bottom, top: box.top, bottom: box.bottom, viewport: innerHeight };
  }, id);
}

async function checkLanguageFocusAfterResize(page, engine, scope, viewport) {
  const menu = page.locator(".site-nav-language");
  const trigger = menu.locator("summary");
  const options = menu.locator(".language-options a");
  await trigger.click();
  await options.nth(-2).focus();
  // WebKit 的普通 Tab 可能跳过链接并关闭菜单，Option+Tab 可显式访问链接。
  await page.keyboard.press(engine === "WebKit" ? "Alt+Tab" : "Tab");
  // 不让 Playwright 替页面滚动选项；直接验证原键盘焦点和命中位置。
  const visible = () => options.last().evaluate(a => {
    const item = a.getBoundingClientRect(), list = a.parentElement.getBoundingClientRect();
    return a === document.activeElement && item.top >= list.top + 2 && item.bottom <= Math.min(list.bottom, innerHeight) - 2
      && a.contains(document.elementFromPoint(item.left + item.width / 2, item.top + item.height / 2));
  });
  assert(await visible(), scope + ": 缩窗前最后一种语言应有键盘焦点");
  const width = page.viewportSize().width, y = await page.evaluate(() => scrollY);
  await page.setViewportSize(viewport);
  await waitForScrollSettled(page, scope + "/language-resize");
  assert(await visible(), scope + ": 可用高度缩短后，当前语言选项仍应完整可见且可点");
  if (viewport.width === width) assert(Math.abs(await page.evaluate(() => scrollY) - y) <= 1, scope + ": 只滚动语言列表");
  await page.keyboard.press("Escape");
  assert(await trigger.evaluate(el => !el.parentElement.open && document.activeElement === el), scope + ": Esc 还原语言焦点");
}

async function mobileQuoteFocusChecks(browser, engine, locale, width) {
  const context = await contextFor(browser, width, {
    viewport: { width, height: width === 320 ? 568 : 844 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce"
  });
  const page = await context.newPage();
  const scope = `${engine}/${locale}/${width}/keyboard-quote`;
  const lastHeaderLink = page.locator("header.site-nav .phone-quote");
  const quote = page.locator(".inquiry-entry-card-cta");
  try {
    await page.goto(BASE_URL + homePath(locale), { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts.ready);
    // 栏目超宽时，键盘也必须能依次浏览五项，并最终落在常显的报价按钮。
    const stripLinks = await page.locator("header .phone-desk-strip a").all();
    assert.equal(stripLinks.length, 6, scope + ": 可键盘访问的手机导航入口");
    await stripLinks[0].focus();
    for (let i=1;i<stripLinks.length;i++) {
      await page.keyboard.press("Tab");
      if (engine==="WebKit" && !await stripLinks[i].evaluate(a=>a===document.activeElement)) {
        await stripLinks[i-1].focus();
        await page.keyboard.press("Alt+Tab");
      }
      assert(await stripLinks[i].evaluate(a=>a===document.activeElement), scope + ": 栏目键盘顺序 " + i);
    }
    const position = () => quote.evaluate(link => {
      const rect = link.getBoundingClientRect();
      const header = document.querySelector("header.site-nav").getBoundingClientRect();
      const hit = document.elementFromPoint((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
      return { focused: document.activeElement === link, focusVisible: link.matches(":focus-visible"),
        top: rect.top, bottom: rect.bottom, headerBottom: header.bottom, viewport: innerHeight, hit: link.contains(hit) };
    });
    const prepareFocus = async () => {
      await lastHeaderLink.focus();
      // 先模拟页面已滚动，后续只由真实的键盘焦点驱动滚动。
      await quote.evaluate(link => window.scrollBy({ top: link.getBoundingClientRect().top - 60, behavior: "instant" }));
      await waitForScrollSettled(page, `${scope}/before-tab`);
      const before = await position();
      assert(before.top > 0 && before.top < before.headerBottom && before.bottom < before.viewport,
        `${scope}: 复现前报价卡在视口内，但顶部须位于吸顶导航后方 ${JSON.stringify(before)}`);
      assert(await lastHeaderLink.evaluate(link => document.activeElement === link), `${scope}: 从导航报价入口开始键盘导航`);
    };
    await prepareFocus();
    await page.keyboard.press("Tab");
    if (engine === "WebKit" && !(await position()).focused) {
      // Safari 的系统键盘设置可能要求 Option+Tab 才会聚焦链接。
      await prepareFocus();
      await page.keyboard.press("Alt+Tab");
    }
    await waitForScrollSettled(page, `${scope}/after-tab`);
    const after = await position();
    assert(after.focused && after.focusVisible, `${scope}: 必须用键盘聚焦正文报价卡 ${JSON.stringify(after)}`);
    assert(after.top >= after.headerBottom + 8 && after.bottom <= after.viewport && after.hit,
      `${scope}: 聚焦的报价卡必须完整移到吸顶导航下方 ${JSON.stringify(after)}`);
    if (width === 390) await checkLanguageFocusAfterResize(page, engine, scope, {width:844,height:390});
  } finally { await context.close(); }
}

async function assertMobileNavigation(page, scope, width, isInquiry = false, returnHref = "../") {
  await page.evaluate(() => document.fonts.ready);
  const layout = await page.locator("header.site-nav").evaluate((header, inquiry) => {
    const boxAndText = element => {
      const bounds = element.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(element);
      const text = range.getBoundingClientRect();
      return { width: bounds.width, height: bounds.height, left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom,
        textLeft: text.left, textRight: text.right, textTop: text.top, textBottom: text.bottom, href: element.getAttribute("href") };
    };
    const selectors = inquiry ? [".site-nav-mobile-return-home", ".site-nav-language > summary"]
      : [".site-nav-brand", ".site-nav-tool-pill", ".site-nav-language > summary"];
    const controls = selectors.map(selector => boxAndText(header.querySelector(selector)));
    const capsule = header.querySelector(inquiry ? ".site-nav-links" : ".phone-desk-strip");
    const links = [...capsule.querySelectorAll("a")].map(boxAndText);
    const visible = selector => [...header.querySelectorAll(selector)].some(element => element.getBoundingClientRect().width > 0);
    const brand = header.querySelector(".site-nav-brand > span");
    return { controls, links, capsuleTop: capsule.getBoundingClientRect().top,
      title: inquiry && boxAndText(header.querySelector(".inquiry-phone-title")), toolVisible: visible(".site-nav-tool-pill"),
      headerHeight: header.getBoundingClientRect().height,
      wordmark: brand.getBoundingClientRect().width > 0 && brand.textContent.trim() === "Jabbar Sourcing",
      hasLegacyMenu: visible(".site-nav-mobile-menu,.site-nav-quote-action,.site-nav-return-home"),
      legacyGridVisible: visible(".site-nav-links"), rail: inquiry ? null : boxAndText(capsule.querySelector(".phone-chapters")) };
  }, isInquiry);
  assert(!layout.hasLegacyMenu, `${scope}: 旧手机菜单、独立报价和外置返回入口必须隐藏`);
  const destinations = isInquiry
    ? ["../#services", "../#how-it-works", "../#reviews", "#contact", "../#social-accounts", returnHref]
    : ["#services", "#how-it-works", "#reviews", "#contact", "#social-accounts", "inquiry/"];
  assert.deepEqual(layout.links.map(link => link.href), destinations, `${scope}: 六个导航入口的实际地址与顺序`);
  if (isInquiry) {
    assert(!layout.wordmark && !layout.toolVisible, `${scope}: 不显示旧询价导航和工具`);
    assert.deepEqual(layout.links.filter(link => link.width > 0).map(link => link.href), [returnHref], `${scope}: 仅返回来源入口可见`);
    assert(layout.headerHeight <= 82, `${scope}: 询价页头应为一行`);
    const {title} = layout;
    assert(title.height > 0 && Math.abs((title.left+title.right)/2-width/2)<=1
      && title.textLeft >= title.left-1 && title.textRight <= title.right+1, `${scope}: 本语种报价标题应在屏幕正中且不裁切`);
    const [left,right] = [...layout.controls].sort((a,b) => a.left-b.left);
    assert(left.right<=title.left+1 && right.left>=title.right-1
      && layout.controls.every(c=>c.top<=title.bottom && c.bottom>=title.top), `${scope}: 返回、标题、语言同列一行且不遮挡`);
  } else {
    assert(layout.wordmark, `${scope}: 桌面品牌字标仍完整可见`);
    assert(!layout.legacyGridVisible, `${scope}: 首页不显示旧六宫格`);
    assert(layout.links.slice(0,-1).every(a => a.top >= layout.rail.top-1 && a.bottom <= layout.rail.bottom+1 && a.height >= 44 && a.width >= 44), `${scope}: 五个章节位于同一条可横滑的触控栏`);
    const quote = page.locator(".phone-desk-strip .phone-quote");
    const buttonBox = await quote.boundingBox();
    assert(buttonBox.x >= layout.rail.right-1, `${scope}: 包括阿语在内，报价必须位于横滑栏物理右侧`);
    const labelBox = await quote.evaluate(a => {
      const text=document.createRange(); text.selectNodeContents(a);
      const bounds=text.getBoundingClientRect(),button=a.getBoundingClientRect();
      return Math.abs((bounds.left+bounds.right-button.left-button.right)/2);
    });
    assert(labelBox<=1, `${scope}: 报价文案须居中，不被箭头挤偏（偏差 ${labelBox}px）`);
    for (const chapter of await page.locator(".phone-chapters a").all()) {
      await chapter.scrollIntoViewIfNeeded();
      assert(await chapter.evaluate(a => {
        const r=a.getBoundingClientRect(), band=a.parentElement.getBoundingClientRect();
        const left=Math.max(r.left,band.left),right=Math.min(r.right,band.right);
        const range=document.createRange(); range.selectNodeContents(a);
        const text=range.getBoundingClientRect();
        return text.left>=r.left-1 && text.right<=r.right+1 && text.top>=r.top-1 && text.bottom<=r.bottom+1 &&
          right-left>=Math.min(r.width,band.width)-2 && a.contains(document.elementFromPoint((left+right)/2,(r.top+r.bottom)/2));
      }), `${scope}: 每个章节均可滑到并命中`);
      const s = await quote.boundingBox();
      assert(Math.abs(s.x-buttonBox.x)<1 && Math.abs(s.y-buttonBox.y)<1 && s.width>=44 && s.height>=44, `${scope}: 横滑章节时免费报价不随动`);
    }
  }
  for (const control of [...layout.controls, ...(isInquiry ? [] : layout.links.slice(-1))]) {
    assert(control.width >= 44 && control.height >= 44 && control.left >= -1 && control.right <= width + 1, `${scope}: 完整显示 44px 触控入口 ${JSON.stringify(control)}`);
    assert(control.textLeft >= control.left - 1 && control.textRight <= control.right + 1 && control.textTop >= control.top - 1 && control.textBottom <= control.bottom + 1, `${scope}: 导航入口文字不能裁切 ${JSON.stringify(control)}`);
  }
  const topRow = [...layout.controls].sort((first, second) => first.left - second.left);
  if (!isInquiry) assert(topRow.every((control, index) => control.bottom <= layout.capsuleTop + 1 && (!index || control.left >= topRow[index - 1].right - 0.5)), `${scope}: 第一行三个入口不得重叠 ${JSON.stringify(layout)}`);
  assert(layout.headerHeight <= 172, `${scope}: 吸顶导航不得出现多余第三行 ${JSON.stringify(layout)}`);
  return layout;
}

async function homeChecks(browser, engine, locale, width) {
  const context = await contextFor(browser, width);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const scope = `${engine}/${locale}/${width}`;
  try {
    await page.goto(BASE_URL + homePath(locale), { waitUntil: "domcontentloaded" });
    await page.locator(".faq-quick-tag").first().waitFor({ state: "attached" });
    const photo = page.locator(".hero-site-photo img");
    const services=await page.locator(".sourcing-categories").evaluate(list=>{
      const link=document.querySelector(".sourcing-fee-note a");
      return list.children.length===6&&[...list.children].every(item=>
        getComputedStyle(item).color!==getComputedStyle(link).color&&item.scrollWidth<=item.clientWidth+1)&&
        getComputedStyle(link).textDecorationLine.includes("underline");
    });
    assert(services,scope+": 品类说明不溢出且与收费入口有视觉区分");
    if (width <= 390) {
      await assertMobileNavigation(page, scope, width);
      await page.evaluate(()=>document.fonts.ready);
      const notes=await page.locator(".stamp-note").evaluateAll(list=>list.map(n=>{
        const r=n.getBoundingClientRect(),line=parseFloat(getComputedStyle(n).lineHeight);
        return n.querySelector(".stamp-brief").getClientRects().length>0&&
          !n.querySelector(".stamp-full").getClientRects().length&&r.height<=line*3+1&&n.scrollWidth<=n.clientWidth+1;
      }));
      assert.deepEqual(notes,[true,true,true],scope+": 手机标章保留简短且完整的三条说明");
      if (locale === "ar" && width === 320) {
        const social = page.locator('.phone-chapters a[href="#social-accounts"]');
        // 模拟备用字形增高，横向栏不能溢出或遮挡同排报价。
        await social.evaluate(link => link.style.setProperty("min-height", "47px", "important"));
        try {
          const reflow = await assertMobileNavigation(page, scope + "/font-reflow", width);
          assert(reflow.rail.height >= 47 && reflow.links[4].height >= 47, scope + ": 横滑栏容纳增高的栏目标签");
        } finally {
          await social.evaluate(link => link.style.removeProperty("min-height"));
        }
      }
      const hero = await page.evaluate(() => {
        const root = document.querySelector(".home-hero-compact");
        const button = root.querySelector(".inquiry-entry-button");
        const card = root.querySelector(".inquiry-entry-card-cta");
        const copy = root.querySelector(".inquiry-entry-copy");
        const buttonRect = button.getBoundingClientRect();
        const labelStyle = getComputedStyle(button);
        const bounds = root.getBoundingClientRect();
        return {
          headingAlignment: getComputedStyle(root.querySelector("h1")).textAlign,
          textAlignment: getComputedStyle(root.querySelector(".hero-social")).textAlign,
          logos: [...root.querySelectorAll(".hero-brand-partnership .site-logo-lockup")].map(logo => {
            const box = logo.getBoundingClientRect();
            return [box.width, box.height];
          }),
          copyHeight: copy.getBoundingClientRect().height,
          cardHref: card.getAttribute("href"),
          cardBackground: getComputedStyle(card).backgroundImage,
          buttonBackground: labelStyle.backgroundImage,
          buttonRadius: parseFloat(labelStyle.borderStartStartRadius),
          buttonFont: parseFloat(labelStyle.fontSize),
          buttonRect: buttonRect.toJSON(),
          rootCenter: (bounds.left + bounds.right) / 2,
          viewport: innerHeight,
          stamps: [...root.querySelectorAll(".stamp-row .stamp-item")].map(item => {
            const stamp = item.querySelector(".stamp").getBoundingClientRect();
            return { width: stamp.width, height: stamp.height, left: stamp.left, right: stamp.right, text: item.querySelector(".stamp").textContent.trim(), note: item.querySelector(".stamp-note").getBoundingClientRect().height };
          }),
          amounts: [...root.querySelectorAll(".hero-order-minimums dd")].map(item => item.textContent.replace(/[^0-9]/g, ""))
        };
      });
      assert.equal(hero.headingAlignment, "center", `${scope}: 首屏标题沿用桌面居中样式`);
      assert.equal(hero.textAlignment, "center", `${scope}: 首屏说明沿用桌面居中样式`);
      assert.deepEqual(hero.logos, [[84, 84], [84, 84]], `${scope}: 双品牌保持等大且适合窄屏`);
      assert(hero.copyHeight > 0 && /gradient/.test(hero.cardBackground), `${scope}: 原报价卡和说明可见`);
      assert.equal(hero.cardHref, "inquiry/", `${scope}: 报价卡仍通往对应语言询盘`);
      assert(/linear-gradient/.test(hero.buttonBackground) && hero.buttonRadius >= hero.buttonRect.height / 2, `${scope}: 原渐变胶囊按钮保留`);
      assert(hero.buttonRect.height >= 48 && hero.buttonFont >= 16 && hero.buttonRect.bottom <= hero.viewport, `${scope}: 首屏报价按钮保持完整可点 ${JSON.stringify(hero.buttonRect)}`);
      assert(Math.abs((hero.buttonRect.left + hero.buttonRect.right) / 2 - hero.rootCenter) <= 1, `${scope}: 报价按钮在首屏中轴上`);
      assert.deepEqual(hero.stamps.map(stamp => stamp.text), ["QC PASSED ✓", "REPLY < 24H", "TRIAL $1,000"], `${scope}: 三个原有标章顺序`);
      assert(hero.stamps.every(stamp => stamp.width > 0 && stamp.height > 0 && stamp.left >= -1 && stamp.right <= width + 1 && stamp.note > 0), `${scope}: 三个标章及说明必须可见且不溢出`);
      assert.equal(await photo.count(), 0, `${scope}: 首页不请求已经隐藏的手机首图`);
      assert(!(await page.locator(".hero-order-minimums").isVisible()), `${scope}: 手机专用价目不混入桌面版式`);
      assert.deepEqual(hero.amounts, ["1000", "3000", "10000"], `${scope}: 三档现有采购金额`);
    } else {
      assert.equal(await photo.count(), 0, `${scope}: 废弃首图不能进入桌面版式`);
      assert(!(await page.locator(".hero-order-minimums").isVisible()), `${scope}: 桌面原报价布局保留`);
    }
    const year = page.locator(".company-metric-card").first().locator(".company-metric-visual");
    const expectedYear = await page.locator(".company-metric-card").first().locator("strong .sr-only").textContent();
    assert.match(expectedYear, /2008/, `${scope}: 成立年份源值`);
    assert.equal(await year.textContent(), expectedYear, `${scope}: 成立年份在入场前不能变成零`);
    await page.locator(".company-metrics").scrollIntoViewIfNeeded();
    for (let sample = 0; sample < 4; sample += 1) {
      await page.waitForTimeout(100);
      assert.equal(await year.textContent(), expectedYear, `${scope}: 成立年份不得递增`);
    }
    await page.waitForTimeout(900);
    const metrics = await page.locator(".company-metric-card strong").evaluateAll(elements => elements.map(element => {
      const visual = element.querySelector(".company-metric-visual");
      const number = element.querySelector(".company-metric-number");
      const card = element.closest(".company-metric-card").getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(visual);
      const text = range.getBoundingClientRect();
      return { font: getComputedStyle(element).fontSize, visualFont: getComputedStyle(visual).fontSize, numberFont: getComputedStyle(number).fontSize, labelFont: getComputedStyle(element.parentElement.querySelector(":scope > span")).fontSize, weight: getComputedStyle(element).fontWeight, visualWeight: getComputedStyle(visual).fontWeight, left: text.left, right: text.right, cardLeft: card.left, cardRight: card.right };
    }));
    assert.equal(metrics.length, 5, `${scope}: 五项数字及读屏包装保持`);
    for (const metric of metrics) {
      assert.equal(metric.visualFont, metric.font, `${scope}: 数字包装字号继承`);
      assert.equal(metric.numberFont, metric.font, `${scope}: 数字字号继承`);
      assert.equal(metric.visualWeight, metric.weight, `${scope}: 数字字重继承`);
      assert(Number.parseFloat(metric.numberFont) > Number.parseFloat(metric.labelFont), `${scope}: 数字应比说明文字醒目`);
      assert(metric.left >= metric.cardLeft - 1 && metric.right <= metric.cardRight + 1, `${scope}: 数字不能溢出卡片`);
    }

    await page.locator("#faq").scrollIntoViewIfNeeded();
    const tags = await page.locator(".faq-quick-tags").evaluate(group => {
      const bounds = group.getBoundingClientRect();
      return { width: group.clientWidth, scrollWidth: group.scrollWidth, left: bounds.left, right: bounds.right, buttons: [...group.children].map(button => {
        const rect = button.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(button);
        const text = range.getBoundingClientRect();
        return { label: button.textContent, left: rect.left, right: rect.right, top: rect.top, height: rect.height, textLeft: text.left, textRight: text.right };
      }) };
    });
    assert.equal(tags.buttons.length, 9, `${scope}: 九个主题全部保留`);
    assert(tags.scrollWidth <= tags.width + 1, `${scope}: FAQ 不应隐藏横向主题`);
    assert(new Set(tags.buttons.map(button => Math.round(button.top))).size > 1, `${scope}: FAQ 应自然换行`);
    for (const button of tags.buttons) {
      assert(button.height >= 44, `${scope}/${button.label}: 触控高度`);
      assert(button.left >= tags.left - 1 && button.right <= tags.right + 1, `${scope}/${button.label}: 按钮不越出容器`);
      assert(button.textLeft >= button.left - 1 && button.textRight <= button.right + 1, `${scope}/${button.label}: 文字不越出按钮`);
    }
    assert.equal(await page.locator(".faq-item:not([hidden])").count(), 0, `${scope}: 默认仍由买家选择主题`);
    await page.locator(".faq-quick-tag").nth(8).click();
    await page.waitForFunction(() => document.querySelectorAll(".faq-quick-tag")[8]?.getAttribute("aria-expanded") === "true");
    assert.equal(await page.locator(".faq-item:not([hidden])[open]").count(), 1, `${scope}: 选中主题显示一条答案`);
    assert.equal(await page.locator(".faq-quick-tag").nth(8).getAttribute("aria-expanded"), "true", `${scope}: 主题无障碍状态`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${scope}: 无整页横向溢出`);
    assert.deepEqual(errors, [], `${scope}: 浏览器错误`);
    if (["zh", "en", "ar"].includes(locale)) {
      // 保留章节的语言切换须真正可读，不能只验证 URL 有 hash。
      for (const id of ["team", "services", "how-it-works", "reviews", "faq", "social-accounts", "contact"]) {
        await page.evaluate(id => {
          const section = document.getElementById(id);
          document.documentElement.style.scrollBehavior = "auto";
          location.hash = id;
          section.scrollIntoView({ block: "start", behavior: "instant" });
        }, id);
        await waitForScrollSettled(page, `${scope}/#${id}`);
        const heading = await sectionPosition(page, id);
        assert(heading.top >= heading.headerBottom + 15 && heading.bottom <= heading.viewport, `${scope}/#${id}: 章节编号或标题必须可见且不被导航遮挡 ${JSON.stringify(heading)}`);
      }
    }
    if (width <= 390) {
      await page.locator('.phone-chapters a[href="#reviews"]').click();
      await page.waitForFunction(() => document.querySelector('.phone-chapters a[href="#reviews"]').getAttribute("aria-current") === "location");
      await waitForScrollSettled(page, `${scope}/read-reviews`);
      const review = page.locator("#reviews");
      const view = () => review.evaluate(el=>{
        const header=document.querySelector("header.site-nav").getBoundingClientRect();
        const title=el.querySelector("h2").getBoundingClientRect();
        return {gap:el.getBoundingClientRect().top-header.bottom, titleVisible:title.top>=header.bottom && title.bottom<=innerHeight};
      });
      const landed=await view();
      assert(landed.titleVisible,`${scope}: 点击报价前必须已读到评价标题 ${JSON.stringify(landed)}`);
      if (width===390) {
        // 仍在读评价：轻微上滚，使章首位于高亮探测线（栏底 + 18px）下方。
        await page.mouse.move(width/2,450);
        await page.mouse.wheel(0,Math.round(landed.gap-32));
        await page.waitForFunction(()=>{
          const gap=document.getElementById("reviews").getBoundingClientRect().top-document.querySelector("header.site-nav").getBoundingClientRect().bottom;
          return gap>20 && gap<48;
        },null,{timeout:5000});
        await waitForScrollSettled(page, `${scope}/read-reviews-gap`);
        const after=await view();
        assert(after.titleVisible && after.gap>20 && after.gap<48,`${scope}: 从章节留白处真实进入询价 ${JSON.stringify(after)}`);
      }
      await Promise.all([
        page.waitForURL(BASE_URL + homePath(locale) + "inquiry/", {waitUntil:"load"}),
        page.locator(".phone-desk-strip .phone-quote").click()
      ]);
      await assertMobileNavigation(page, `${scope}/inquiry`, width, true, "../#reviews");
      const fields = await page.locator(".inquiry-form [required]").evaluateAll(elements => elements.map(element => element.name));
      assert.deepEqual(fields, ["product", "contact"], `${scope}: 询盘原必填项及顺序`);
      const details = page.locator(".inquiry-additional-details");
      assert.equal(await details.evaluate(element => element.open), false, `${scope}: 额外字段应默认折叠`);
      await details.locator("summary").click();
      assert.equal(await details.evaluate(element => element.open), true, `${scope}: 额外字段可展开`);
      assert.equal(await details.locator(".inquiry-additional-fields").evaluate(element => getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length), 1, `${scope}: 窄屏额外字段保持单列`);
      assert.equal(await page.locator(".inquiry-form .js-inquiry-direct").isDisabled(), true, `${scope}: 不得绕过询盘验证`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${scope}: 展开询盘仍无横向溢出`);
      await Promise.all([
        page.waitForURL(BASE_URL + homePath(locale) + "#reviews"),
        page.locator(".site-nav-links .site-nav-mobile-return-home").click()
      ]);
      assert.deepEqual(errors, [], `${scope}: 真实报价和返回路径无浏览器错误`);
    } else {
      await page.goto(BASE_URL + homePath(locale) + "inquiry/", { waitUntil: "domcontentloaded" });
      assert(await page.locator(".site-nav-return-home").isVisible(), `${scope}: 桌面继续使用原返回链接`);
      assert(!(await page.locator(".site-nav-mobile-return-home").isVisible()), `${scope}: 手机重复入口在桌面隐藏`);
    }
  } finally {
    await context.close();
  }
}

async function languageChecks(browser, engine, width) {
  const context = await contextFor(browser, width);
  const page = await context.newPage();
  // 独立直达必须是新文档；只在会复用当前文档的路径中，用空白页隔开两个场景。
  async function fresh(from, check) {
    const dest = BASE_URL + from;
    if (page.url().split("#")[0] === dest.split("#")[0]) await page.goto("about:blank");
    await page.goto(dest, { waitUntil: "domcontentloaded" });
    await check(page);
  }
  async function follow(page, action, to, label) {
    const dest = new URL(BASE_URL + to);
    await Promise.all([
      page.waitForURL(url => url.origin === dest.origin && url.pathname === dest.pathname), action()
    ]);
    assert.equal(page.url(), dest.href, `${engine}/${width}: ${label}（须保留正确章节且不带查询参数）`);
  }
  try {
    for (const example of [
      { from: "/en/?test_sensitive=sample#services", lang: "fr", to: "/fr/#services" },
      { from: "/ar/#reviews", lang: "en", to: "/en/#reviews" },
      { from: "/en/#not-a-section", lang: "ar", to: "/ar/" },
      { from: "/en/calculator/", lang: "ar", to: "/ar/calculator/" },
      { from: "/en/inquiry/", lang: "fr", to: "/fr/inquiry/" },
      { from: "/inquiry/?unrelated=sample#contact", lang: "en", to: "/en/inquiry/#contact" },
      { from: "/en/inquiry/#inquiry", lang: "ar", to: "/ar/inquiry/#inquiry" },
      { from: "/ar/inquiry/#unknown", lang: "tr", to: "/tr/inquiry/" }
    ]) await fresh(example.from, async page => {
      await page.waitForFunction(() => document.querySelector(".site-nav-language > summary")?.hasAttribute("aria-expanded"));
      if (example.from === "/en/#not-a-section") assert.equal(await page.evaluate(()=>scrollY),0,"未知锚点直达应从首屏开始");
      await page.locator(".site-nav-language > summary").click();
      await follow(page, () => page.locator(`.site-nav-language a[lang="${example.lang}"]`).click(), example.to, "页首换语 " + example.from);
      if (example.to.endsWith("inquiry/#contact")) {
        await waitForScrollSettled(page, engine + "/inquiry-language-contact");
        const visible = await page.locator("#contact").evaluate(el => {
          const section = el.getBoundingClientRect(), header = document.querySelector("header.site-nav").getBoundingClientRect();
          return section.top >= header.bottom-1 && section.top < innerHeight && section.bottom > header.bottom;
        });
        assert(visible, `${engine}/${width}: 切换语言后联系区仍应可见`);
      }
    });
    for (const example of [
      { from: "/en/#faq", locale: "zh", to: "/#faq" },
      { from: "/ar/#contact", locale: "de", to: "/de/#contact" },
      { from: "/en/calculator/", locale: "fr", to: "/fr/calculator/" },
      { from: "/en/inquiry/", locale: "de", to: "/de/inquiry/" },
      { from: "/ar/inquiry/#contact", locale: "zh", to: "/inquiry/#contact" }
    ]) await fresh(example.from, async page => {
      await follow(page, () => page.locator(".site-footer-language-select").selectOption(example.locale), example.to, "页脚换语 " + example.from);
    });
    await fresh("/en/", async page => {
      await page.locator(".faq-quick-tag").first().waitFor({ state: "attached" });
      await page.evaluate(() => { window.location.hash = "social-accounts"; });
      await page.waitForFunction(() => document.querySelector('.site-nav-language a[lang="fr"]')?.getAttribute("href") === "/fr/#social-accounts");
      await page.evaluate(() => { window.location.hash = "not-a-section"; });
      await page.waitForFunction(() => document.querySelector('.site-nav-language a[lang="fr"]')?.getAttribute("href") === "/fr/");
    });
    await fresh("/en/#reviews", async page => {
      // 与上方的“未知锚点直达首屏”区分：同一文档已换到未知 hash，随后用户实际阅读评价。
      await page.waitForLoadState("load");
      await page.evaluate(()=>document.fonts.ready);
      // load 与字体就绪不代表浏览器已完成 #reviews 的平滑滚动。
      // 先让真实的初始锚点落在导航下并停稳，避免把尚未结束的动画算作买家的滚轮输入。
      await page.waitForFunction(()=>{
        const section=document.getElementById("reviews"), top=section.getBoundingClientRect().top;
        const header=document.querySelector("header.site-nav").getBoundingClientRect().bottom;
        const title=section.querySelector("h2").getBoundingClientRect();
        return scrollY>0 && top>=header-4 && top<=header+60 && title.top>=header && title.bottom<=innerHeight;
      },null,{timeout:8000});
      await waitForScrollSettled(page, `${engine}/${width}/initial-reviews-arrival`);
      const timeOrigin=await page.evaluate(()=>performance.timeOrigin);
      await page.evaluate(()=>new Promise(resolve=>{
        window.addEventListener("hashchange",()=>resolve(),{once:true});
        location.hash="not-a-section";
      }));
      assert.equal(await page.evaluate(()=>performance.timeOrigin),timeOrigin,"改 hash 不应新建文档");
      assert.equal(new URL(page.url()).hash,"#not-a-section");
      const review=page.locator("#reviews");
      const beforeWheel=await page.evaluate(()=>scrollY);
      await page.mouse.move(width/2,440);
      await page.mouse.wheel(0,180);
      await page.waitForFunction(before=>{
        const r=document.getElementById("reviews").getBoundingClientRect(),line=document.querySelector("header.site-nav").getBoundingClientRect().bottom+18;
        return scrollY>before+5 && r.top<=line && r.bottom>line;
      },beforeWheel,{timeout:5000});
      await waitForScrollSettled(page, `${engine}/${width}/reading-before-language`);
      const position=await review.evaluate(el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,line:document.querySelector("header.site-nav").getBoundingClientRect().bottom+18,y:scrollY};});
      assert(position.top<=position.line && position.bottom>position.line,`${engine}/${width}: 换语前确实在评价正文 ${JSON.stringify(position)}`);
      await page.locator(".site-nav-language > summary").click();
      await follow(page, () => page.locator('.site-nav-language a[lang="ar"]').click(), width<=767?"/ar/#reviews":"/ar/", "同文档未知锚点换语");
    });
    if (width === 1440) await fresh("/#faq-item-8", async page => {
      const scope = `${engine}/${width}/desktop-faq`;
      await page.waitForFunction(() => {
        const answer = document.querySelector("#faq-item-8[open]:not([hidden])");
        const rect = answer?.getBoundingClientRect();
        return rect && rect.bottom > document.querySelector(".site-nav").getBoundingClientRect().bottom && rect.top < innerHeight;
      });
      await waitForScrollSettled(page, scope);
      await page.locator(".site-nav-language > summary").click();
      await follow(page, () => page.locator('.site-nav-language a[lang="en"]').click(), "/en/#faq-item-8", "保留正在阅读的问答编号");
      await page.locator("#faq-item-8[open]:not([hidden])").waitFor({state:"visible"});
    });
    if (width === 1440) await fresh("/en/?test_sensitive=sample", async page => {
      const scope = `${engine}/${width}/desktop-language`;
      await page.waitForLoadState("load");
      await page.evaluate(() => document.fonts.ready);
      await page.locator('.site-nav-links a[href="#how-it-works"]').click();
      await page.waitForFunction(() => {
        const heading = document.querySelector("#how-it-works h2").getBoundingClientRect();
        return location.hash === "#how-it-works" && heading.top >= document.querySelector(".site-nav").getBoundingClientRect().bottom && heading.bottom <= innerHeight;
      });
      await waitForScrollSettled(page, scope + "/flow");
      const delta = await page.evaluate(() => {
        const reviews = document.querySelector("#reviews").getBoundingClientRect();
        return Math.round(reviews.top - document.querySelector(".site-nav").getBoundingClientRect().bottom + 130);
      });
      await page.mouse.move(width / 2, 440);
      await page.mouse.wheel(0, delta);
      await page.waitForFunction(() => {
        const y = document.querySelector(".site-nav").getBoundingClientRect().bottom;
        return document.querySelector("#how-it-works").getBoundingClientRect().bottom < y &&
          document.elementFromPoint(innerWidth / 2, y + 70)?.closest("#reviews");
      });
      await waitForScrollSettled(page, scope + "/reviews");
      assert.equal(new URL(page.url()).hash, "#how-it-works", scope + ": 滚读评价仍留有旧章节");
      await page.locator(".site-nav-language > summary").click();
      const option = page.locator('.site-nav-language a[lang="ar"]');
      assert.equal(await option.getAttribute("href"), "/ar/#reviews", scope + ": 桌面换语应取实读章节，不复制旧位置与参数");
      await follow(page, () => option.click(), "/ar/#reviews", "桌面滚读评价后换语");
      await waitForScrollSettled(page, scope + "/arrival");
      const title = await sectionPosition(page, "reviews");
      assert(title.top >= title.headerBottom && title.bottom <= title.viewport, scope + ": 换语后实际看到评价");
      await checkLanguageFocusAfterResize(page, engine, scope, {width,height:388});
    });
  } finally {
    await context.close();
  }
}

async function firstAnchorChecks(browser, engine, locale, width) {
  // 每条路径都从新页面开始，不能先滚过画廊或主动scrollIntoView修正位置。
  for (const entry of ["hash", "link"]) {
    const context = await contextFor(browser, width);
    const page = await context.newPage();
    const scope = `${engine}/${locale}/${width}/${entry}`;
    try {
      await page.goto(BASE_URL + homePath(locale), { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      if (entry === "hash") await page.evaluate(() => { location.hash = "how-it-works"; });
      else await page.locator(width <= 767 ? '.phone-chapters a[href="#how-it-works"]' : '.site-nav-links a[href="#how-it-works"]').click();
      await page.waitForFunction(() => {
        const box = document.querySelector("#how-it-works h2").getBoundingClientRect();
        return box.top >= document.querySelector(".site-nav").getBoundingClientRect().bottom + 15 && box.bottom <= innerHeight;
      }, undefined, { timeout: 10000 });
      await page.waitForTimeout(700);
      await waitForScrollSettled(page, scope);
      const position = await page.evaluate(() => {
        const code = document.querySelector("#how-it-works .section-code").getBoundingClientRect();
        return { top: code.top, bottom: code.bottom, header: document.querySelector(".site-nav").getBoundingClientRect().bottom, height: innerHeight };
      });
      assert(position.top >= position.header + 15 && position.bottom <= position.height, `${scope}: 首次自然章节跳转不能被画廊回缩带偏 ${JSON.stringify(position)}`);
    } finally { await context.close(); }
  }
}

async function faqNavigationRaceChecks(browser, engine, locale, width) {
  for (const initialHash of ["", "#team"]) {
    // 每条竞争路径使用新页面；普通动画保留，成立年份测试不受影响。
    const context = await contextFor(browser, width);
    const page = await context.newPage();
    const scope = `${engine}/${locale}/${width}/FAQ→team/${initialHash ? "same-hash" : "new-hash"}`;
    const posts = [];
    page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
    await context.route("https://inquiry-api.jabbarsourcing.com/**", route => route.abort());
    try {
      await page.goto(BASE_URL + homePath(locale) + initialHash, { waitUntil: "networkidle" });
      await page.locator(".faq-quick-tag").nth(8).waitFor({ state: "attached" });
      await page.evaluate(() => document.fonts.ready);
      await page.locator("#faq").scrollIntoViewIfNeeded();
      await waitForScrollSettled(page, `${scope}/before-click`);
      const held = await page.evaluate(() => {
        const original = window.requestAnimationFrame;
        const callbacks = [];
        // 只控制同步 click 中排队的 FAQ 回调；立即恢复浏览器的原 rAF。
        window.requestAnimationFrame = callback => { callbacks.push(callback); return -callbacks.length; };
        try { document.querySelectorAll(".faq-quick-tag")[8].click(); }
        finally { window.requestAnimationFrame = original; }
        window.__releaseFaqScroll = () => {
          callbacks.forEach(callback => callback(performance.now()));
          delete window.__releaseFaqScroll;
        };
        return { count: callbacks.length, restored: window.requestAnimationFrame === original };
      });
      assert.equal(held.count, 1, `${scope}: 必须恰好捕获真实 FAQ 滚动回调`);
      assert(held.restored, `${scope}: 同步点击后必须立即恢复原 rAF`);
      await page.waitForFunction(() => document.querySelectorAll(".faq-quick-tag")[8].getAttribute("aria-expanded") === "true");
      assert.equal(await page.locator(".faq-item:not([hidden])[open]").count(), 1, `${scope}: 真实第九项答案保持打开`);
      assert.equal(await page.locator("#faq-item-9").evaluate(element => element.open && !element.hidden), true, `${scope}: 答案没有被测试替换`);
      await page.evaluate(() => {
        document.documentElement.style.scrollBehavior = "auto";
        location.hash = "team";
        document.getElementById("team").scrollIntoView({ block: "start", behavior: "instant" });
        window.__releaseFaqScroll();
      });
      await waitForScrollSettled(page, scope);
      const heading = await sectionPosition(page, "team");
      assert(heading.top >= heading.headerBottom + 15 && heading.bottom <= heading.viewport, `${scope}: 迟到的 FAQ 回调不能覆盖新的章节导航 ${JSON.stringify(heading)}`);
      assert.equal(await page.evaluate(() => location.hash), "#team", `${scope}: 新章节 hash 必须保留`);
      assert.deepEqual(posts, [], `${scope}: 不得发送任何 POST`);
      console.log(`${scope}: 章节保持可见，零 POST`);
    } finally { await context.close(); }
  }
}

for (const [engine, browserType] of [["Chromium", chromium], ["WebKit", webkit]]) {
  const browser = await browserType.launch();
  try {
    if (!ONLY_RACE_QA) {
      for (const locale of ["en", "ar"]) for (const width of [320, 390]) await mobileQuoteFocusChecks(browser, engine, locale, width);
    }
    if (!ONLY_RACE_QA && !ONLY_HOME_FOCUS_QA) {
      const selectedLocales = engine === "Chromium" ? locales : ["zh", "en", "ar"];
      for (const locale of selectedLocales) for (const width of [320, 390, 1440]) await homeChecks(browser, engine, locale, width);
      for (const width of [390, 1440]) await languageChecks(browser, engine, width);
      for (const locale of ["zh", "en", "ar"]) for (const width of [320, 390, 1440]) await firstAnchorChecks(browser, engine, locale, width);
    }
    if (!ONLY_HOME_FOCUS_QA) {
      for (const locale of ["zh", "en", "ar"]) for (const width of [390, 1440]) await faqNavigationRaceChecks(browser, engine, locale, width);
    }
  } finally {
    await browser.close();
  }
}
console.log(ONLY_HOME_FOCUS_QA
  ? "手机报价卡键盘焦点检查通过：8 个语言/尺寸/引擎组合。"
  : ONLY_RACE_QA
  ? "FAQ 导航竞争专项通过：12 个语言/尺寸/引擎组合，24 条新 hash/同 hash 路径，零 POST。"
  : "布局回归通过：39 个首页组合、126 个章节留白检查、26 个窄屏真实报价与返回路径、13 个桌面返回入口检查、36 条首次自然锚点路径、8 个手机报价卡键盘焦点检查；保留 FAQ 九项、数字继承、静态年份和 4 组语言路由检查；另有 12 个组合/24 条 FAQ 导航竞争路径，零 POST。");
