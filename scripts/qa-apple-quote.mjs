// 在同一标签页跨越报价页的 768px 断点；只访问站内资源，不运行真实验证或提交。
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const langs = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const home = lang => base + (lang === "zh" ? "/" : "/" + lang + "/");
const wide = { width: 834, height: 1194 };
const split = { width: 507, height: 1194 };
const back = "header .site-nav-mobile-return-home";
const menu = "header .site-nav-language";
const quote = "header a.site-nav-quote:visible";
const dimensions = ["49", "25", "41", "13"];

async function context(browser, touch, run) {
  const ctx = await browser.newContext({
    viewport: wide, isMobile: touch, hasTouch: touch, reducedMotion: "reduce", serviceWorkers: "block"
  });
  const errors = [];
  try {
    await ctx.route("**/*", route => {
      const req = route.request(), url = new URL(req.url());
      if (!["GET", "HEAD"].includes(req.method())) {
        errors.push(req.method());
        return route.abort();
      }
      if (url.origin !== base) return route.abort();
      if (url.pathname === "/api/consent-region") return route.fulfill({ json: { policy: "quiet-denied", gpc: true } });
      return route.continue();
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(10000);
    p.on("pageerror", e => errors.push(e.message));
    await run(p);
    assert.deepEqual(errors, [], "不得触发非只读请求或脚本错误");
  } finally {
    await ctx.close();
  }
}

async function sameLanguage(p, lang) {
  const old = await p.evaluate(() => [location.href, performance.timeOrigin]);
  await p.locator(menu + " summary").tap();
  const active = p.locator(menu + " a[aria-current=true]");
  assert.equal(await active.count(), 1, "语言菜单只能有一项当前语言");
  assert.equal(await active.getAttribute("lang"), lang === "zh" ? "zh-CN" : lang);
  await active.tap();
  await p.waitForFunction(() => !document.querySelector("header .site-nav-language").open);
  assert.deepEqual(await p.evaluate(() => [location.href, performance.timeOrigin]), old, "点当前语言不刷新、不丢参数");
}

async function splitQuote(p, lang, i) {
  const from = home(lang), next = langs[(i + 1) % langs.length], to = home(next);
  // iPad 宽屏从正在阅读的章节出发；桌面仍然有独立的“返回首页”。
  await p.goto(from + "#how-it-works");
  await p.waitForFunction(() => window.jabbarHomeReading?.() === "how-it-works");
  await p.locator(quote).tap();
  await p.waitForURL(from + "inquiry/");
  assert.equal(await p.locator("header .site-nav-return-home").getAttribute("href"), "../");
  await p.setViewportSize(split);
  assert.equal(await p.locator(back).getAttribute("href"), "../#how-it-works");
  await p.locator(back).tap();
  await p.waitForURL(from + "#how-it-works");

  // 非手机宽度保存短期数字；不附估算与附估算都应能经切语回到原箱规。
  await p.setViewportSize(wide);
  await p.goto(from + "calculator/");
  await p.waitForSelector("#unit:enabled");
  for (const [index,id] of ["length","width","height","qty"].entries()) await p.fill("#" + id, dimensions[index]);
  await p.waitForSelector('.calculator-results[data-result-state="ready"]');
  await sameLanguage(p, lang);
  await p.locator(quote).tap();
  await p.locator(i % 2 ? "dialog[open] [data-quote-plain]" : "dialog[open] [data-quote-attach]").tap();
  await p.waitForURL(from + "inquiry/");
  await p.setViewportSize(split);
  assert.equal(await p.locator(back).getAttribute("href"), "../calculator/");
  await p.locator(menu + " summary").tap();
  await p.locator(menu + ' a[lang="' + (next === "zh" ? "zh-CN" : next) + '"]').tap();
  await p.waitForURL(to + "inquiry/");
  await p.locator(back).tap();
  await p.waitForURL(to + "calculator/");
  await p.waitForSelector("#unit:enabled");
  assert.deepEqual(await p.locator("#length,#width,#height,#qty").evaluateAll(ns => ns.map(n => n.value)), dimensions);
}

async function inquiry(p, lang, i) {
  // 横屏宽度超过 767 时，不能重新挤出联系方式框。每种语言都在短屏实际布局中检查。
  await p.setViewportSize({ width: 812, height: 375 });
  await p.goto(home(lang) + "inquiry/" + (i % 2 ? "?utm_source=qa" : ""));
  await p.waitForSelector("[data-direct-inquiry-ready]");
  await p.evaluate(() => document.fonts.ready);
  assert(await p.evaluate(() => {
    const top = document.querySelector("header.site-nav").getBoundingClientRect().bottom;
    return ["product","contact"].every(name => {
      const input = document.querySelector(".inquiry-form").elements[name];
      const box = input.getBoundingClientRect();
      return box.top >= top && box.bottom <= innerHeight && parseFloat(getComputedStyle(input).fontSize) >= 16 &&
        input.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
    });
  }), "横屏首屏两个必填框均应可见、可点");
  await p.setViewportSize({ width: 393, height: 852 });
  await p.fill("[name=product]", "Desk A");
  await p.locator(".inquiry-product-add").tap();
  await p.fill("[data-item-field=product]", "Shelf B");
  await p.locator(".inquiry-item-remove").tap();
  await sameLanguage(p, lang);
  await p.locator(".inquiry-item-undo").tap();
  assert.equal(await p.inputValue("[data-item-field=product]"), "Shelf B", "同语操作后仍可撤销删除");
}

async function brand(p) {
  for (const lang of ["de","ru"]) {
    await p.goto(home(lang));
    for (const width of [768, 781, 792, 1280]) {
      await p.setViewportSize({ width, height: 850 });
      await p.evaluate(() => document.fonts.ready);
      assert(await p.evaluate(() => {
        const link = document.querySelector("header .site-nav-brand");
        const a = link.getBoundingClientRect(), img = link.querySelector("img").getBoundingClientRect();
        return img.width > 0 && img.left >= a.left - .25 && img.right <= a.right + .25 &&
          link.contains(document.elementFromPoint(img.x + img.width / 2, img.y + img.height / 2));
      }), lang + " 窄窗不得裁切品牌图案，图案中心仍返回首页：" + width);
    }
  }
}

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    await context(browser, false, brand);
    for (const [i, lang] of langs.entries()) {
      await context(browser, true, p => splitQuote(p, lang, i));
      await context(browser, true, p => inquiry(p, lang, i));
      console.log("%s %s 跨屏报价、切语、横屏首屏和撤销通过", engine.name(), lang);
    }
  } finally {
    await browser.close();
  }
}
