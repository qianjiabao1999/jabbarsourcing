// 仅本地：模拟窄外屏、无缝内屏、非等宽铰链与上下悬停，不提交表单。
// 直接使用浏览器的视口分段能力，避免仅改变窗口宽度而漏检物理中缝。
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createRequire } from "node:module";
const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const workbook = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(
  workbook,
  XLSX.utils.aoa_to_sheet([
    ["商品名称", "数量", "总重量（kg）", "总体积（m³）"],
    ["Box A", 65, 1200, 65],
    ...Array.from({length:9},(_,i)=>["Box "+(i+2),i+1,25,0.1]),
  ]),
  "Order",
);
const order = {
  name: "qa-fold.xlsx",
  mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  buffer: Buffer.from(XLSX.write(workbook, { type: "base64", bookType: "xlsx" }), "base64"),
};

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
assert(["127.0.0.1", "localhost", "[::1]"].includes(new URL(base).hostname));
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const cover = [318, 850],
  open = [706, 829],
  wide = [848, 782],
  book = [788, 835, "vertical", 28, 361],
  table = [770, 926, "horizontal", 22, 452];
const settle = (p) =>
  p.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
async function exercise(browser, lang) {
  const path = base + (lang === "zh" ? "/" : "/" + lang + "/");
  const context = await browser.newContext({
    viewport: { width: cover[0], height: cover[1] },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [];
  context.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
  context.setDefaultTimeout(12000);
  await context.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (["data:", "blob:", "about:"].includes(url.protocol)) return route.continue();
    if (req.method() !== "GET" || req.postData()) {
      errors.push("意外写请求");
      return route.abort();
    }
    if (url.origin !== base || url.pathname.includes("maplibre-gl-")) return route.abort();
    if (url.pathname === "/api/consent-region")
      return route.fulfill({ json: { policy: "quiet-denied", gpc: true } });
    return route.continue();
  });
  const page = await context.newPage(),
    session = await context.newCDPSession(page);
  async function pose([width, height, orientation, maskLength, offset]) {
    await session.send("Emulation.setDeviceMetricsOverride", {
      mobile: true,
      width,
      height,
      deviceScaleFactor: 1,
      screenWidth: width,
      screenHeight: height,
      ...(orientation
        ? { displayFeature: { orientation, maskLength, offset }, devicePosture: { type: "folded" } }
        : {}),
    });
    await settle(page);
    const dimensions = await page.evaluate(() => [
      innerWidth,
      document.documentElement.scrollWidth,
      matchMedia("(horizontal-viewport-segments:2)").matches,
      matchMedia("(vertical-viewport-segments:2)").matches,
    ]);
    assert.deepEqual(
      dimensions,
      [width, width, orientation === "vertical", orientation === "horizontal"],
      lang + " 视口 " + width,
    );
  }
  async function separated(selectors) {
    const bad = await page.evaluate((list) => {
      const [side, other] = window.viewport.segments;
      return list.filter((s) => {
        const n = document.querySelector(s),
          r = n?.getBoundingClientRect();
        return (
          !r?.width ||
          r.left < -0.5 ||
          r.right > innerWidth + 0.5 ||
          (other.x > 0
            ? r.left < other.left - 0.5 && r.right > side.right + 0.5
            : r.top < other.top - 0.5 && r.bottom > side.bottom + 0.5)
        );
      });
    }, selectors);
    assert.deepEqual(bad, [], lang + " 控件应完整显示在单个屏幕内");
  }
  const mapTouchable = (stores) => page.waitForFunction((n) => {
    const top = document.querySelector("header.site-nav").getBoundingClientRect().bottom;
    const bottom = window.viewport.segments[0].bottom;
    const targets = document.querySelectorAll(".locator-spot,.locator-tag,.locator-reset,.locator-zoom button");
    return targets.length === n * 2 + 3 && [...targets].every(target => {
      const r = target.getBoundingClientRect();
      return r.width > 0 && r.top >= top - 1 && r.bottom <= bottom + 1 &&
        target.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
  }, stores, {timeout: 3000});
  const visibleField = (selector) => page.waitForFunction((key) => {
    const n = document.querySelector(key);
    if (!n || n !== document.activeElement) return false;
    const r = n.getBoundingClientRect(), nav = document.querySelector("header.site-nav");
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return r.top >= Math.max(0,nav?.getBoundingClientRect().bottom || 0) - 1 && r.bottom <= innerHeight + 1 &&
      (hit === n || n.matches("button") && n.contains(hit)) &&
      (!window.viewport?.segments?.length || window.viewport.segments.some(p =>
        r.top >= p.top-1 && r.bottom <= p.bottom+1 && r.left >= p.left-1 && r.right <= p.right+1));
  }, selector);
  async function quoteRight() {
    const align = await page.evaluate(() => {
      const q = [...document.querySelectorAll(".phone-quote,.site-nav-quote-action")].find((n) => n.offsetWidth);
      if (!q) return null;
      const b = q.getBoundingClientRect(),
        range = document.createRange();
      range.selectNodeContents(q);
      const text = range.getBoundingClientRect();
      return [innerWidth - b.right, Math.abs(b.left + b.width / 2 - text.left - text.width / 2), b.height];
    });
    assert(
      align && align[0] >= 0 && align[0] <= 24 && align[1] < 2 && align[2] >= 48,
      lang + " 报价应靠右且文字居中 " + JSON.stringify(align),
    );
  }
  try {
    await page.goto(path);
    // 真正从首屏点进地图。先切换地图或居中滚动会掩盖首次点击的定位故障。
    await pose([720, 720, "horizontal", 16, 335]);
    await page.reload();
    await settle(page);
    await separated([".hero-brand-partnership", ".home-hero-compact h1", ".inquiry-entry-button", ".hero-store-links"]);
    await page.tap('.hero-store-links a[href="#store-network"]');
    await mapTouchable(4);
    await pose(cover);
    await page.goto(path);
    await quoteRight();
    const quick = page.locator(".hero-store-links a");
    assert.deepEqual(await quick.evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href"))),["store-planner/","#store-network"]);
    assert(await quick.evaluateAll(nodes=>nodes.every(n=>n.textContent.trim()&&n.offsetHeight>=44&&n.scrollWidth<=n.clientWidth+1)),lang+" 首屏入口溢出");
    for(const w of [961,1024]){
      await pose([w,768]);
      await quoteRight();
      assert(await page.locator(".site-nav-mobile-menu summary").evaluate(el=>
        !!el.getAttribute("aria-label") && getComputedStyle(el,"::before").content==="none" &&
        el.offsetWidth===44 && el.offsetHeight===44 && [...el.children].every(s=>s.offsetWidth>0)
      ),lang+" 触控展开时菜单必须使用图标并保留名称");
    }
    await pose(open);
    await quoteRight();
    await pose(wide);
    await quoteRight();
    await pose(book);
    await quoteRight();
    await separated([
      ".site-nav-tool-pill",
      ".site-nav-quote-action",
      ".site-nav-language",
      ".site-nav-mobile-menu",
      ".hero-brand-partnership",
      ".inquiry-entry-button",
      ".hero-store-links",
      ".locator-viewport",
      ".locator-tree",
      ".locator-switch",
      "#locator-title",
    ]);
    await page.tap(".site-nav-language summary");
    await separated([".language-options"]);
    await page.keyboard.press("Escape");
    await page.tap('[data-view="cn"]');
    await page.tap('.locator-pin[data-store="qichun"] .locator-tag');
    await page.locator(".locator-viewport").evaluate(el => el.scrollIntoView({ block:"center", behavior:"instant" }));
    await settle(page);
    for (const size of [cover, book, cover, table]) {
      await pose(size);
      await page.waitForFunction(() => {
        const r = document.querySelector(".locator-viewport").getBoundingClientRect();
        const head = document.querySelector("header.site-nav").getBoundingClientRect().bottom;
        const bottom = window.viewport?.segments?.[1]?.top ? viewport.segments[0].bottom : innerHeight;
        return r.top >= head - 1 && r.bottom <= bottom + 1;
      }, null, { timeout: 3000 });
    }
    assert.equal(await page.getAttribute('.locator-leaf[aria-pressed="true"]', "data-store"), "qichun");
    // 短上屏下保证国内十二个点齐全，南侧的吉安和顺昌不能被署名、折缝或重试条裁掉。
    await pose([720, 720, "horizontal", 16, 335]);
    await page.locator(".locator-loading button").waitFor();
    await page.waitForFunction(() => {
      const [upper, lower] = window.viewport.segments;
      const pins = document.querySelectorAll(".locator-pin:not([hidden])");
      return pins.length === 12 && document.querySelector(".locator-loading button").getBoundingClientRect().top >= lower.top &&
        ["jian", "shunchang", "linyi", "dongying", "urumqi", "luoyang"].every(id => {
          const spot = document.querySelector('.locator-pin[data-store="' + id + '"] .locator-spot');
          const r = spot.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
          return r.width > 0 && y < upper.bottom && spot.contains(document.elementFromPoint(x, y));
        });
    }, null, {timeout: 3000});
    await page.tap('.locator-pin[data-store="shunchang"] .locator-tag');
    assert.equal(await page.getAttribute('.locator-leaf[aria-pressed="true"]', "data-store"), "shunchang");
    // 上屏只剩 300px，清空选择后从海外切回国内。不能依靠已选门店的滚动修正来露出标签。
    await page.tap(".locator-reset");
    await pose([720, 720, "horizontal", 16, 300]);
    await page.tap('[data-view="world"]');
    await mapTouchable(4);
    await page.tap('[data-view="cn"]');
    await mapTouchable(12);
    await page.tap('.locator-pin[data-store="linyi"] .locator-tag');
    assert.equal(await page.getAttribute('.locator-leaf[aria-pressed="true"]', "data-store"), "linyi");
    await pose(table);
    await page.tap('[data-view="world"]');
    await settle(page);
    await separated([".locator-viewport", ".locator-switch"]);

    // 比对真实章节与吸顶栏间距。地址可能还保留上一次点击的章节。
    await pose(cover);
    const processLink = page.locator('.phone-chapters a[href="#how-it-works"]');
    await processLink.focus();
    await processLink.press("Enter");
    const chapterAtTop = id => page.waitForFunction(name => {
      const gap = document.getElementById(name).getBoundingClientRect().top -
        document.querySelector("header.site-nav").getBoundingClientRect().bottom;
      return gap >= -1 && gap <= 24 && window.jabbarHomeReading() === name;
    }, id, {timeout:4000});
    await chapterAtTop("how-it-works");
    for (const size of [book, book.slice(0, 2), book, cover]) {
      await pose(size);
      await chapterAtTop("how-it-works");
    }
    // 在布局还在校正时滚到评价，不能拉回流程；再展开也应是评价。
    await page.mouse.move(140, 405);
    const distance = await page.evaluate(() => document.getElementById("reviews").getBoundingClientRect().top -
      document.querySelector("header.site-nav").getBoundingClientRect().bottom - 12);
    await page.mouse.wheel(0, Math.round(distance));
    await chapterAtTop("reviews");
    await page.waitForTimeout(430);
    await chapterAtTop("reviews");
    assert.equal(new URL(page.url()).hash, "#how-it-works");
    await pose(book);
    await chapterAtTop("reviews");
    await pose(cover);
    await chapterAtTop("reviews");
    await quoteRight();

    // 页脚常常无法顶到导航下方。向上读一段后，不能又被吸回页底。
    const contactLink = page.locator('.phone-chapters a[href="#contact"]');
    await contactLink.focus();
    await contactLink.press("Enter");
    const atFooter = gap => page.waitForFunction(n =>
      Math.abs(document.documentElement.scrollHeight - innerHeight - scrollY - n) <= 2 &&
      window.jabbarHomeReading() === "contact", gap, {timeout:4000});
    await atFooter(0);
    await page.mouse.wheel(0, -70);
    await atFooter(70);
    for (const size of [book, table, cover]) {
      await pose(size);
      await atFooter(70);
    }
    await page.waitForTimeout(430);
    await atFooter(70);

    await page.goto(path + "calculator/");
    await pose(book);
    await separated([".calculator-panel", ".calculator-results", "#length", "#qty"]);
    for (const [id, n] of Object.entries({ length: "50", width: "40", height: "20", qty: "25" }))
      await page.fill("#" + id, n);
    await page.click("#cbm-calculator [type=submit]");
    const total = await page.textContent("[data-total-cbm]");
    assert.match(total, /m³/);
    await pose(cover);
    await pose(open);
    assert.equal(await page.inputValue("#qty"), "25");
    assert.equal(await page.textContent("[data-total-cbm]"), total);
    // 模拟小屏横放时键盘缩小布局视口；聚焦字段不能被吸顶栏夹在屏外。
    await pose([568,320]);
    await page.locator("#qty").evaluate(n => {
      n.scrollIntoView({block:"center",behavior:"instant"});
      n.focus({preventScroll:true});
    });
    await pose([568,154]);
    await visibleField("#qty");
    assert.equal(await page.inputValue("#qty"),"25");
    await page.locator("#qty").blur();
    assert.equal(await page.locator("header.site-nav[data-input-room]").count(),0);
    await pose(book);
    await page.click('[data-calculator-mode="excel"]');
    await separated(['[data-calculator-mode="quick"]', '[data-calculator-mode="excel"]']);
    const loadOrder = page.locator("[data-order-load]");
    if (await loadOrder.count()) await loadOrder.click();
    await page.locator("[data-order-file]").setInputFiles(order);
    await page.waitForFunction(
      (name) =>
        window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.fileName === name &&
        document.querySelector("[data-order-analyzer]").getAttribute("aria-busy") !== "true",
      order.name,
    );
    if (await page.locator("[data-order-export]").isDisabled()) {
      if (!(await page.isVisible("[data-order-apply]")))
        await page.click("details:has([data-order-apply]) > summary");
      await page.click("[data-order-apply]");
    }
    await page.click("[data-order-items]");
    const boxes = page.locator(".order-item-line input");
    assert.equal(await boxes.count(),10);
    const lastBox = ".order-item-line:last-child input";
    await boxes.last().check();
    await boxes.last().focus();
    for (const size of [cover,book,table,wide,cover]) {
      await pose(size);
      await visibleField(lastBox);
      assert(await boxes.last().isChecked(), lang+" 换屏时第十款应保留勾选");
    }
    await page.locator(".order-item-line input:checked").evaluateAll(nodes => nodes.forEach(n=>n.click()));
    await page.locator(".order-item-line input").first().check();
    await pose(cover);
    await pose(book);
    await separated([
      ".order-analyzer__overview",
      ".order-analyzer__container",
      ".order-item-picker",
      "[data-order-import]",
    ]);
    await page.click("[data-order-import]");
    await page.waitForURL(path + "inquiry/");
    await page.waitForSelector('[data-direct-inquiry-ready="true"]');
    assert.equal(await page.inputValue('input[name="product"]'), "Box A");
    const quantity = 'input[name="quantity"]';
    assert.equal(await page.inputValue(quantity), "65");
    await pose([568,320]);
    await page.locator(quantity).evaluate(n => {
      n.scrollIntoView({block:"center",behavior:"instant"});
      n.focus({preventScroll:true});
    });
    await pose([568,154]);
    await visibleField(quantity);
    // 手动滚动后地址栏高度变化，不得把页面强行拉回仍有焦点的输入框。
    const manualY = await page.evaluate(() => {
      window.dispatchEvent(new Event("touchmove"));
      window.scrollBy({top:-85,behavior:"instant"});
      const y = scrollY;
      visualViewport.dispatchEvent(new Event("resize"));
      return y;
    });
    await settle(page);
    await settle(page);
    assert(Math.abs(await page.evaluate(() => scrollY) - manualY) <= 1, lang+" 询价应保留手动滚动");
    assert(await page.locator(quantity).evaluate(n=>n===document.activeElement));
    await page.locator(quantity).blur();
    await pose(cover);
    const product = 'input[name="product"]',
      contact = 'input[name="contact"]';
    await page.fill(product, "QA");
    await page.fill(contact, "qa@example.invalid");
    await pose(book);
    await separated([product, contact, ".inquiry-panel .inquiry-copy", ".inquiry-direct-panel"]);
    await pose(table);
    // 将输入框放在铰链位置后切入焦点，检查自动避让和懒加载。
    await page.waitForFunction(() =>
      performance.getEntriesByType("resource").some((r) => r.name.includes("/fold-focus.js?")),
    );
    await page.locator(".inquiry-additional-details").evaluate((n) => (n.open = true));
    await settle(page);
    const crosses = await page
      .locator(".inquiry-additional-fields textarea")
      .first()
      .evaluate((n) => {
        const y = window.viewport.segments[0].bottom;
        window.scrollBy({ top: n.getBoundingClientRect().top - y + 10, behavior: "instant" });
        const r = n.getBoundingClientRect();
        n.focus({ preventScroll: true });
        return r.top < y && r.bottom > y;
      });
    assert(crosses, lang + " 避让前输入框需位于折痕");
    await settle(page);
    await separated([".inquiry-additional-fields textarea"]);
    const note = "textarea[name=note]";
    await page.fill(note, "Sample ".repeat(32));
    for (const size of [[318, 756], [883, 644], cover]) {
      await pose(size);
      await visibleField(note);
      assert.equal(await page.inputValue(note), "Sample ".repeat(32), lang + " 换屏后备注内容丢失");
    }
    for (const selector of [".site-nav-mobile-return-home", ".site-nav-language > summary"]) {
      assert(await page.locator(selector).evaluate((n) => {
        const line = document.createRange();
        line.selectNodeContents(n);
        return line.getClientRects().length === 1 && n.scrollWidth <= n.clientWidth + 1;
      }), lang + " 外屏导航断词 " + selector);
    }
    await pose(cover);
    assert.equal(await page.inputValue(product), "QA");
    assert.equal(await page.inputValue(contact), "qa@example.invalid");
    await page.click(".inquiry-product-add");
    await page.fill("[data-item-field=product]","Second fixture");
    await page.click(".inquiry-item-remove");
    const undo = ".inquiry-item-undo";
    for (const size of [book,table,wide,cover]) {
      await pose(size);
      await visibleField(undo);
      assert(await page.locator(undo+" .undo-countdown").innerText());
    }
    await page.keyboard.press("Enter");
    assert.equal(await page.inputValue("[data-item-field=product]"),"Second fixture");
    // 重置仅限本用例的本机标签页，避免把合成联系人与下一份报价合并。
    await page.evaluate(() => sessionStorage.clear());
    await page.goto(path + "store-planner/");
    await page.waitForFunction(
      () => !document.querySelector("main").inert && document.querySelector("#loading").hidden,
    );
    await pose([880, 390]);
    if (lang === "de") {
      assert(await page.locator(".intro h1").evaluate((el) =>
        el.clientHeight <= parseFloat(getComputedStyle(el).lineHeight) + 1), "德语横屏标题被拆分");
    }
    await pose(book);
    await separated(["#stage", ".workspace aside", "#quote-plan", "#views", "#draft-open"]);
    for (const [kind, value] of [["aisle", "1.218"], ["gap", "0.32"]]) {
      const control = page.locator("#locate-" + kind);
      assert((await control.textContent()).includes(value), lang + " 缺少测量对象对应的距离");
      await control.click();
      await page.locator("#flat").waitFor();
      assert((await page.textContent("#notes")).includes(value), lang + " 图上定位的距离不一致");
      assert.equal(await control.getAttribute("aria-current"),"location");
      assert.equal(await page.locator(".gap-link[aria-current]").count(),1);
      assert((await page.getAttribute("#flat","aria-label")).includes(value),lang+" 距离定位的读屏提示错误");
    }
    await page.click("#views [data-view=orbit]");
    await page.click("#calibrate");
    await separated(["#edit .blueprint", "#edit .edit-side", "#edit #apply", "#edit #undo"]);
    await page.click("#edit [data-close]");
    await page.click("#expand");
    await separated(["#stage", "#views", "#expand"]);
    await page.click("#expand");
    await page.click("#views [data-view=plan]");
    await page.click("#plan-bar [data-stock-map]");
    await separated([
      "#number-map",
      ".number-panel",
      "#number-filter",
      "#number-in",
      "#number-find",
      ".number-downloads .main",
      ".number-downloads .bare",
    ]);
    assert(
      await page.locator("#number-map").evaluate((n) => n.clientWidth > 220 && n.clientHeight > 150),
      lang + " 编号图可绘制区域过小",
    );
    await page.fill("#number-find", "2");
    await page.press("#number-find", "Enter");
    await page.locator("#number-layers button").first().click();
    const item = await page.inputValue("#number-filter");
    assert(item);
    if (!(await page.isVisible("#number-distribution"))) await page.click("#number-toggle");
    for (const size of [table, cover, open, book]) {
      await pose(size);
      assert.equal(await page.inputValue("#number-find"), "2");
      assert.equal(await page.inputValue("#number-filter"), item);
      assert(await page.isVisible("#number-distribution"));
      if (size === table || size === book)
        await separated([
          "#number-distribution",
          "#number-find",
          "#number-toggle",
          "#number-quote",
          ".number-downloads .main",
        ]);
    }
    await page.click("#number-edit");
    await page.click("#move-rack");
    const position = await page.textContent("#position-values");
    for (const size of [book, table]) {
      await pose(size);
      await separated([
        "#position-map",
        "#position-plus",
        "#position-cat",
        "#position-model",
        "#place-rack",
        "#rotate-rack",
      ]);
      assert(
        await page.locator("#position-map").evaluate((n) => n.clientWidth > 200 && n.clientHeight > 130),
        lang + " 货架定位图太窄",
      );
      assert.equal(await page.textContent("#position-values"), position);
    }
    await page.click("#position [data-close]");
    if (await page.isVisible("#shelf[open]")) await page.click("#shelf [data-close]");
    if (await page.isVisible("#stock-map[open]")) await page.click("#stock-map [data-close]");
    await pose(table);
    await separated(["#stage"]);
    await page.click("#quote-plan");
    await separated(["#quote-review .list-scroll", "#quote-cart", "#quote-next"]);
    if (!(await page.isVisible("#pick-options"))) await page.click("#quote-picks > summary");
    await page.check("[data-pick-product=flask]");
    const line = "[data-pick-qty=flask]";
    await page.fill(line, "47");
    for (const size of [cover, wide, book]) {
      await pose(size);
      assert.equal(await page.inputValue(line), "47", lang + " 折叠丢失选品数量");
      assert(await page.isChecked("[data-pick-product=flask]"));
    }
    await separated(["#quote-cart", "#quote-review .list-scroll", "#quote-review [data-close]", "#quote-next"]);
    assert.equal(await page.textContent("#cart-total"), "47");
    await page.locator("[data-cart-quantity=flask]").evaluate((n) => {
      n.focus();
      n.setSelectionRange(2, 2);
    });
    await pose(cover);
    await visibleField(line);
    await page.keyboard.type("5");
    assert.equal(await page.inputValue(line), "475", lang + " 合屏后未接续光标");
    await pose(book);
    await visibleField(line);
    await page.keyboard.press("Backspace");
    assert.equal(await page.textContent("#cart-total"), "47", lang + " 展开后清单合计未同步");
    await pose([390, 844]);
    const fields = page.locator(".pick-fields").filter({ has: page.locator(line) });
    await fields.locator("details > summary").click();
    const search = fields.locator("input[type=search]");
    await search.evaluate(el => { el.scrollIntoView({block:"center",behavior:"instant"}); el.focus(); });
    await pose([320, 605]);
    assert(await search.evaluate(el => {
      const r=el.getBoundingClientRect(), box=el.closest(".list-scroll").getBoundingClientRect();
      return document.activeElement===el && r.y>=box.y-1 && r.bottom<=box.bottom+1;
    }), lang + " 柜号搜索框应完整可见");
    await page.focus("#include-goods");
    await pose([320, 490]);
    assert(await page.locator("#include-goods").evaluate(el=>el===document.activeElement),lang+" 短屏报价范围失焦");
    await pose(book);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => !document.querySelector("main").inert && document.querySelector("#loading").hidden);
    await page.click("#quote-plan");
    assert(await page.isChecked("[data-pick-product=flask]"), lang + " 默认示例刷新后丢失选品");
    assert.equal(await page.inputValue(line), "47", lang + " 默认示例刷新后丢失数量");
    const [form] = await Promise.all([context.waitForEvent("page"), page.click("#quote-next")]);
    await form.locator("#inquiry-plan-card").waitFor();
    assert.equal(form.url(), path + "inquiry/");
    assert.equal(await form.locator("[data-item-field=quantity]").first().inputValue(), "47");
    // 表单的复核区与方案卡跨栏移动后必须能直接用键盘继续，不能靠重新点按才恢复。
    await form.setViewportSize({width:390,height:844});
    await settle(form);
    await form.locator("#inquiry-plan-card .plan-toggle").first().focus();
    await form.keyboard.press("Tab");
    const edit=form.locator("#inquiry-plan-edit");
    assert(await edit.evaluate(el=>el===document.activeElement),lang+" 方案回改 Tab 顺序");
    await form.setViewportSize({width:1114,height:845});
    await settle(form);
    assert(await edit.evaluate(el=>el===document.activeElement),lang+" 展开丢失方案回改焦点");
    const review=form.locator(".inquiry-review");
    if(!await review.evaluate(el=>el.open))await review.locator(":scope > summary").click();
    const jump=review.locator(".inquiry-review-edit").last();
    await jump.focus();
    await form.setViewportSize({width:788,height:835});
    await settle(form);
    assert(await jump.evaluate(el=>el===document.activeElement),lang+" 合屏丢失商品编辑焦点");
    await form.keyboard.press("Enter");
    assert(await form.locator("[data-item-field=product]").first().evaluate(el=>el===document.activeElement));
    // 带铰链的报价弹窗有独立视口。展开只移动复核节点，编辑行、光标和数量均留在原表单。
    const quoteScreen=await context.newCDPSession(form);
    const foldQuote=async ([width,height,orientation,maskLength,offset])=>{
      await quoteScreen.send("Emulation.setDeviceMetricsOverride",{
        mobile:true,width,height,screenWidth:width,screenHeight:height,deviceScaleFactor:1,
        ...(orientation ? {displayFeature:{orientation,maskLength,offset},devicePosture:{type:"folded"}} : {}),
      });
      await settle(form);
    };
    await form.click(".inquiry-product-add");
    const reviewProduct=form.locator("[data-item-field=product]").last();
    await reviewProduct.fill("QA");
    await foldQuote(book);
    assert.equal(await form.locator(".inquiry-copy > #inquiry-plan-card").count(),1,lang+" 左右双页应并排方案");
    assert.equal(await form.locator(".inquiry-copy > .inquiry-review-dock").count(),1,lang+" 左右双页应并排清单");
    assert(await reviewProduct.evaluate(el=>el===document.activeElement&&el.selectionStart===2),lang+" 展开后光标应保留");
    await reviewProduct.fill("Product ".repeat(12).trim());
    await settle(form);
    assert(await review.locator("li.is-editing").evaluate(row=>{
      const r=row.getBoundingClientRect(),b=row.parentElement.getBoundingClientRect();
      return r.top>=b.top-1&&r.bottom<=b.bottom+1&&r.bottom<=innerHeight+1;
    }),lang+" 当前商品编辑入口应留在左侧清单内");
    const toSend=form.locator(".inquiry-review-rail > .inquiry-review-jump");
    for(const pose of [table,[1280,1050,"horizontal",22,514],[1210,530,"horizontal",22,254]]){
      await foldQuote(pose);
      await toSend.click();
      await form.locator(".inquiry-form > .inquiry-review-jump").click();
      await settle(form);
      assert(await toSend.evaluate(el=>{
        const r=el.getBoundingClientRect(),[upper,lower]=window.viewport.segments;
        return r.height>=44&&r.top>=0&&r.bottom<=innerHeight&&(r.bottom<=upper.bottom||r.top>=lower.top);
      }),lang+" "+pose[0]+"px 前往提交区不能跨越折缝");
    }
    // 焦点还在并不能证明按钮可见：长商品名换行后，编辑入口可能被清单自身裁掉。
    await reviewProduct.fill("Long product · ".repeat(20).trim());
    await form.locator("[data-item-field=referenceUrl]").last().fill("https://example.invalid/"+"x".repeat(420));
    await jump.scrollIntoViewIfNeeded();
    await jump.focus();
    async function checkReviewFocus(control,size) {
      await foldQuote(size);
      await form.waitForFunction(()=>{
        const button=document.activeElement;
        if (!button?.matches(".inquiry-review-edit,.inquiry-review-url > summary")) return false;
        const r=button.getBoundingClientRect(), list=button.closest("ol").getBoundingClientRect();
        const [a,b]=window.viewport?.segments||[];
        return r.height>0 && r.top>=list.top-1 && r.bottom<=list.bottom+1 &&
          r.top>=document.querySelector("header.site-nav").getBoundingClientRect().bottom-1 && r.bottom<=innerHeight+1 &&
          (!b?.top || r.bottom<=a.bottom || r.top>=b.top) &&
          button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
      },null,{timeout:4000});
      assert(await control.evaluate(n=>n===document.activeElement),lang+" "+size[0]+"px 切屏后应仍能操作原商品");
    }
    for (const size of [[1440,900],[320,720],book,table,[1280,1050,"horizontal",22,514]]) {
      await checkReviewFocus(jump,size);
    }
    await form.keyboard.press("Enter");
    assert(await reviewProduct.evaluate(n=>n===document.activeElement),lang+" 确认编辑应返回原商品");
    const linkTitle=review.locator(".inquiry-review-url > summary").last();
    await linkTitle.scrollIntoViewIfNeeded();
    await linkTitle.focus();
    await checkReviewFocus(linkTitle,[1440,900]);
    await checkReviewFocus(linkTitle,[320,720]);
    await form.keyboard.press("Enter");
    assert(await linkTitle.evaluate(n=>n.parentElement.open),lang+" 切屏后应仍可展开商品链接");
    assert.equal(await form.locator("[data-item-field=quantity]").first().inputValue(),"47");
    assert.deepEqual(errors, []);
    console.log(
      "折叠屏通过：%s 外屏、展开、双页、悬停、地图、读章与主动滚动、估算、Excel 导入、草稿、柜位和报价。",
      lang,
    );
  } finally {
    await context.close();
  }
}
const browser = await chromium.launch();
try {
  for (const lang of locales) await exercise(browser, lang);
} finally {
  await browser.close();
}
