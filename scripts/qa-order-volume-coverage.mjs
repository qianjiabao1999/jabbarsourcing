// 真正导入本地生成的工作簿，再从结果页进入询价；禁止向正式站发出写请求。
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright";
const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
const path = (lang, kind) => base + (lang === "zh" ? "" : "/" + lang) + "/" + kind + "/";
const rows = [
  [["Box A", 100, 1200, null]],
  [["Box A", 100, 110, 0.5], ["Box B", 300, 124, null]],
  [["Box A", 65, 1200, 65]]
];
const cases = rows.map((r, n) => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["商品名称","数量","总重量（kg）","总体积（m³）"], ...r]), "Order");
  return { name: "order-" + n + ".xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(XLSX.write(book, { type: "base64", bookType: "xlsx" }), "base64") };
});
async function verify(browser, width, lang, next, n) {
  const ctx = await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce"});
  try {
    const writes = [], errors = [];
    await ctx.route("**/*", route => {
      const req = route.request();
      if (!["GET","HEAD"].includes(req.method())) { writes.push(req.method()); return route.abort(); }
      return new URL(req.url()).origin === base ? route.continue() : route.abort();
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(15000);
    p.on("pageerror", e => errors.push(e.message));
    await p.goto(path(lang,"calculator"),{waitUntil:"domcontentloaded"});
    await p.locator('[data-calculator-mode="excel"]').click();
    const load = p.locator("[data-order-load]"); if (await load.count()) await load.click();
    await p.locator("[data-order-file]").setInputFiles(cases[n]);
    await p.waitForFunction(name => window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.fileName === name &&
      document.querySelector("[data-order-analyzer]").getAttribute("aria-busy") !== "true", cases[n].name);
    if (await p.locator("[data-order-export]").isDisabled()) {
      const apply = p.locator("[data-order-apply]");
      if (!await apply.isVisible()) await p.locator("details:has([data-order-apply]) > summary").click();
      await apply.click();
      await p.waitForFunction(() => window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.overrides?.mappingConfirmed === true &&
        document.querySelector("[data-order-analyzer]").getAttribute("aria-busy") !== "true");
    }
    const metrics = await p.evaluate(() => window.JABBAR_ORDER_ANALYZER_QA.lastResult.result.metrics);
    assert.equal(metrics.knownVolume,[null,0.5,65][n]); assert.equal(metrics.volume, n === 2 ? 65 : null);
    assert.equal(metrics.volumeRows, n === 0 ? 0 : 1); assert.equal(metrics.quantity,[100,400,65][n]);
    const bars = p.locator(".order-analyzer__container [data-container-load]");
    assert.equal(await bars.count(), n === 2 ? 2 : 0);
    if (n === 2) {
      assert.equal(Number(await bars.first().getAttribute("data-container-load")),100);
      assert(Math.abs(Number(await bars.last().getAttribute("data-container-load")) - 0.25 / 68 * 100) < 0.001);
      assert.equal(await bars.last().locator(".cbm-container-percentage").innerText(), "<1%", "少量余货不能显示为空柜");
    }
    const displayed = await p.locator(".order-analyzer__container").innerText();
    assert(displayed.trim());
    if (width <= 560) {
      const lines = await p.locator(".order-analyzer__container-summary").evaluate(el => Array.from(el.children)
        .filter(n => n.getBoundingClientRect().height > 0).map(n => {
          const rect = n.getBoundingClientRect();
          return {top:rect.top,bottom:rect.bottom,width:rect.width,available:el.clientWidth};
        }));
      assert(lines.length >= 3, "手机装柜结论应包括结论、覆盖行数和实际装载提示");
      lines.forEach((line, i) => {
        assert(line.width >= line.available - 2);
        if (i) assert(line.top >= lines[i-1].bottom - 1, "手机上的装柜说明不得互挤为多列");
      });
    }
    await p.locator("[data-order-inquiry]").click(); await p.waitForURL(path(lang, "inquiry"));
    async function checkReport(l) {
      const report = p.locator(".inquiry-estimate-text"); await report.waitFor({state:"attached"});
      const v = await report.textContent(); assert(v.includes(cases[n].name));
      const status = await p.evaluate(({l,n}) => window.JabbarOrderVolume.assess(l, n === 1 ? 2 : 1, n === 0 ? 0 : 1, [null,0.5,65][n]), {l,n});
      assert(v.includes(status.coverage), l + "：询价中缺少体积覆盖行数");
      if (n < 2) {
        assert(v.includes(status.unavailable) && v.includes(status.known), l + "：不完整的订单不能估柜");
        assert(!/40\s*(?:hq|英尺)|LCL/i.test(v));
        if (l === lang) assert(displayed.includes(status.unavailable));
      } else {
        const locale = await p.locator("html").getAttribute("lang");
        assert(v.includes((68.25).toLocaleString(locale)) && v.includes(status.bufferLabel));
        assert(v.includes((65).toLocaleString(locale)), l + "：净体积不能被预留体积替代");
        assert(v.includes("<1%"), l + "：询价摘要必须保留第二柜的真实装载情况");
      }
    }
    await checkReport(lang);
    await p.locator(".site-nav-language summary").click();
    await p.locator('.site-nav-language a[href="' + new URL(path(next,"inquiry")).pathname + '"]').click();
    await p.waitForURL(path(next, "inquiry")); await checkReport(next);
    assert.deepEqual(writes, []); assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
}
await Promise.all([[chromium,1280],[webkit,390]].map(async ([engine,width]) => {
  const b = await engine.launch();
  try {
    for (const [i, lang] of locales.entries()) {
      for (let n=0; n<cases.length; n++) await verify(b,width,lang,locales[(i+1)%locales.length],n);
      console.log("%s %dpx %s：缺失、部分、完整三种工作簿及换语通过",engine.name(),width,lang);
    }
  } finally { await b.close(); }
}));
