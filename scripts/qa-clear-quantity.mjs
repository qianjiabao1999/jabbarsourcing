#!/usr/bin/env node
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

// 对正式站也只读：只放行本站页面和静态资源，无一条写请求可以发出。
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const pathFor = lang => (lang === "zh" ? "" : "/" + lang) + "/inquiry/";
const list = Array.from({length:8}, (_, i) => "SKU-" + (i + 1) + " / " + (i + 2) * 100 + " pcs").join("; ");
assert(list.length > 120);
const read = page => page.evaluate(() => Object.fromEntries(Array.from(document.querySelector(".js-inquiry-form").elements)
  .filter(el => ["product", "contact", "company", "note", "quantity"].includes(el.name)).map(el => [el.name, el.value])));
const empty = {product:"",contact:"",company:"",note:"",quantity:""};

async function check(browser, name, index, width) {
  const lang = locales[index], next = locales[(index + 1) % locales.length];
  const mobile = width < 768;
  const context = await browser.newContext({viewport:{width,height:mobile ? 844 : 900},isMobile:mobile,hasTouch:mobile,reducedMotion:"reduce",serviceWorkers:"block"});
  try {
    const writes = [], errors = [];
    await context.route("**/*", route => {
      const req = route.request();
      if (!["GET", "HEAD"].includes(req.method())) { writes.push(req.method()); return route.abort(); }
      return new URL(req.url()).origin === origin ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(origin + pathFor(lang));
    const form = page.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
    await form.waitFor();
    const field = k => form.locator('[name="' + k + '"]');
    const summary = form.locator(".inquiry-additional-summary");
    await field("product").fill("Previous test item");
    await field("contact").fill("qa@example.invalid");
    await summary.click();
    await field("company").fill("Previous test company");
    await field("note").fill("Previous test notes");
    const quantity = field("quantity");
    await quantity.focus();
    // 走浏览器文字插入路径，而非直接赋值，能实际捕捉 maxlength 裁切。
    await page.keyboard.insertText(list);
    assert.equal(await quantity.inputValue(), list);
    assert.equal(await quantity.getAttribute("aria-invalid"), "true");
    assert.equal(await quantity.evaluate(el => el.checkValidity()), false);
    assert((await form.locator("#inquiry-quantity-error").innerText()).trim());
    assert((await form.locator("#inquiry-quantity-hint").innerText()).trim());
    await summary.click();
    await page.waitForFunction(() => document.querySelector(".inquiry-additional-summary small").textContent.includes("⚠"));
    await page.reload();
    await form.waitFor();
    assert.equal(await quantity.inputValue(), list);
    assert.equal(await quantity.getAttribute("aria-invalid"), "true");
    assert.equal(await form.locator(".inquiry-additional-details").evaluate(e => e.open), false);
    assert((await summary.innerText()).includes("⚠"));
    await summary.click();
    await quantity.fill("500");
    assert(await quantity.evaluate(el => el.checkValidity()));
    assert.equal(await quantity.getAttribute("aria-invalid"), null);
    await page.locator(".site-nav-language summary").click();
    await page.locator('.site-nav-language a[href="' + pathFor(next) + '"]').click();
    await page.waitForURL(origin + pathFor(next));
    await form.waitFor();
    assert.equal(await field("contact").inputValue(), "qa@example.invalid");
    await form.locator(".inquiry-draft-clear").click();
    await form.locator(".inquiry-clear-confirm").click();
    assert.deepEqual(await read(page), empty);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("jabbarInquiryDraftV1")), null);
    await page.goBack({waitUntil:"load"});
    await form.waitFor();
    await page.waitForFunction(() => [...document.querySelector(".js-inquiry-form").elements]
      .filter(el => ["product","contact","company","note","quantity"].includes(el.name)).every(el => !el.value));
    await field("product").fill("New test item");
    await page.reload();
    await form.waitFor();
    assert.deepEqual(await read(page), {...empty,product:"New test item"});
    // 另一种次序：清空后先录入新询价再返回；只可恢复新记录，不能把原来的字段合并进来。
    await field("contact").fill("superseded@example.invalid");
    await page.locator(".site-nav-language summary").click();
    await page.locator('.site-nav-language a[href="' + pathFor(next) + '"]').click();
    await page.waitForURL(origin + pathFor(next));
    await form.locator(".inquiry-draft-clear").click();
    await form.locator(".inquiry-clear-confirm").click();
    await field("product").fill("Replacement item");
    await page.goBack({waitUntil:"load"});
    await form.waitFor();
    await page.waitForFunction(() => {
      const fields = document.querySelector(".js-inquiry-form").elements;
      return fields.product.value === "Replacement item" && fields.contact.value === "";
    });
    assert.deepEqual(await read(page), {...empty,product:"Replacement item"});
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
    console.log(name + " " + width + "px " + lang + "→" + next + "：数量不截断、折叠报错、清空后历史返回及新草稿通过");
  } finally { await context.close(); }
}

await Promise.all([[chromium,"Chromium"],[webkit,"WebKit"]].map(async ([engine, name]) => {
  const browser = await engine.launch();
  try {
    for (const width of [390, 1280]) {
      for (let i = 0; i < locales.length; i++) await check(browser, name, i, width);
    }
  } finally { await browser.close(); }
}));
