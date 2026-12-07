import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, webkit } from "playwright";

// 模拟“邮件已受理但买家没有收到回执”；生产域名也只放行同源 GET/HEAD。
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const path = lang => origin + (lang === "zh" ? "" : "/" + lang) + "/inquiry/";
const key = "jabbarInquiryRetryV1", product = "Échantillon 🧰", contact = "retry@example.invalid";
const lost = "lost";

async function verify(browser, width, lang, index) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, isMobile: width < 600,
    hasTouch: width < 600, serviceWorkers: "block", reducedMotion: "reduce" });
  const writes = [], sent = [], errors = [], orders = new Map();
  let next = lost, simulateOldPage = index === 0;
  try {
    await context.route("**/*", async r => {
      if (!["GET", "HEAD"].includes(r.request().method())) { writes.push(r.request().method()); return r.abort(); }
      if (new URL(r.request().url()).origin !== origin) return r.abort();
      if (simulateOldPage && r.request().method() === "GET" && r.request().resourceType() === "document" && r.request().url() === path(lang)) {
        simulateOldPage = false;
        const response = await r.fetch({ maxRedirects: 0 }), html = await response.text();
        assert(html.includes('data-privacy-version="2026-12-02"'));
        return r.fulfill({ response, body: html.replace('data-privacy-version="2026-12-02"', 'data-privacy-version="2026-07-22"') });
      }
      return r.continue();
    });
    await context.exposeBinding("retryTestPost", (_, payload) => {
      sent.push(payload);
      // 后端看见相同幂等键时，业务内容（含归因、估算、语言）必须一样，只有验证码可更新。
      const { submissionId, turnstileToken, ...business } = payload;
      const previous = orders.get(submissionId);
      if (previous) assert.deepEqual(business, previous.business);
      const id = previous?.id || randomUUID();
      if (next !== "refused") orders.set(submissionId, { business, id });
      return { mode: next, status: next === "accepted" ? 202 : previous ? 200 : 201, id };
    });
    await context.addInitScript(() => {
      let callback;
      const later = window.setTimeout.bind(window);
      window.setTimeout = (fn, delay, ...args) => {
        // Fixed 30-minute retry expiry; do not change browser rendering or normal click timing.
        if (typeof fn === "function" && delay > 1790000 && delay <= 1800000) {
          (window.retryExpiryTimers ||= []).push(() => fn(...args));
        }
        return later(fn, delay, ...args);
      };
      const issue = () => setTimeout(() => callback("test-" + crypto.randomUUID()), 0);
      window.turnstile = { render(_, opts) { callback = opts.callback; issue(); return "local"; }, reset: issue };
      const native = window.fetch;
      window.fetch = async function(input, options) {
        if (options?.method === "POST" && new URL(input, location.href).href === "https://inquiry-api.jabbarsourcing.com/inquiry") {
          const result = await window.retryTestPost(JSON.parse(options.body));
          if (result.mode === "lost") throw new TypeError("Simulated offline response");
          if (result.mode === "refused") return new Response(JSON.stringify({ ok:false, error:"turnstile_service_unavailable" }), { status:503, headers:{"Content-Type":"application/json"} });
          if (result.mode === "gateway") return new Response("Unavailable", { status:503 });
          return new Response(JSON.stringify({ ok: true, requestId: result.id }), { status: result.status, headers: { "Content-Type": "application/json" } });
        }
        return native.apply(this, arguments);
      };
    });
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(12000);
    const form = page.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
    const read = () => page.evaluate(k => JSON.parse(sessionStorage.getItem(k)), key);
    async function fill() {
      await form.locator("[name=product]").fill(product);
      await form.locator("[name=contact]").fill(contact);
    }
    async function send(mode = lost, inline = false) {
      next = mode;
      const count = sent.length;
      await form.locator(inline ? "[data-retry-submission]" : ".js-inquiry-direct").click();
      await page.waitForFunction(failed => !!document.querySelector(failed ? ".inquiry-status.is-error" : ".inquiry-status.is-success") &&
        !document.querySelector(".js-inquiry-direct").disabled, [lost, "refused", "gateway"].includes(mode)).catch(async error => {
        // 只在失败后采样，保留原点击时序；不输出输入值、回执编号或模拟请求内容。
        const state = await page.evaluate(() => {
          const button = document.querySelector(".js-inquiry-direct");
          const status = document.querySelector(".inquiry-status");
          const active = document.activeElement;
          const knownFields = ["product", "contact", "quantity", "category", "budget", "market", "company", "referenceUrl", "note"];
          return {
            disabled: button?.disabled ?? null,
            verification: ["ready", "waiting", "sending", "failed"].find(s => s === button?.dataset.verificationState) || "unknown",
            feedback: ["is-success", "is-error", "is-pending"].find(s => status?.classList.contains(s)) || "none",
            focus: active === button ? "submit" : active === status ? "feedback" : knownFields.find(name => active?.getAttribute("name") === name) || active?.localName || "none"
          };
        }).catch(() => null);
        console.error("询价反馈未满足原断言：%j", {
          engine: browser.browserType().name(), width, lang, mode, attempt: count + 1,
          scenario: ["首次提交", "同页重试", "刷新后重试", "确认回执", "成功后立即填写下一笔"][count] || "补充边界",
          received: sent.length > count, state
        });
        throw error;
      });
      assert.equal(sent.length, count + 1);
      return sent.at(-1);
    }
    await page.goto(path(lang), { waitUntil: "domcontentloaded" });
    await fill();
    const first = await send(), before = await read();
    assert.deepEqual(Object.keys(before).sort(), ["createdAt", "hash", "id"]);
    assert.equal(before.id, first.submissionId);
    assert.match(before.hash, /^[0-9a-f]{64}$/);
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
    assert(await form.locator('.inquiry-status[data-delivery="unknown"] [data-retry-submission]').isEnabled());
    assert.equal(await form.locator(".inquiry-status .inquiry-status-whatsapp").count(), 0);
    assert.equal(first.privacyVersion, index === 0 ? "2026-07-22" : "2026-12-02");
    // A failed verification on a second attempt cannot prove the original did not arrive.
    const withinPage = await send("refused", true);
    assert(await form.locator('.inquiry-status[data-delivery="unknown"] [data-retry-submission]').isEnabled());
    assert.equal(await form.locator('.inquiry-status .inquiry-status-whatsapp').count(), 0);
    assert.equal(withinPage.submissionId, first.submissionId);
    await page.reload({ waitUntil: "domcontentloaded" });
    await form.waitFor();
    assert.equal(await form.locator("[name=contact]").inputValue(), contact);
    await form.locator("[name=contact]").dispatchEvent("change");
    assert.deepEqual(await read(), before, "相同值的 change 不应作废提交键");
    const retried = await send();
    assert.equal(retried.submissionId, first.submissionId, "刷新后必须复用原提交编号");
    assert.notEqual(retried.turnstileToken, first.turnstileToken);
    assert.equal(retried.privacyVersion, first.privacyVersion, "跨版本刷新也须重放原告知版本");
    assert.deepEqual(await read(), before, "重试不能滑动延长有效期");
    const done = await send(index % 2 ? "accepted" : "confirmed", true);
    assert.equal(orders.size, 1);
    assert.equal(done.submissionId, first.submissionId);
    assert.equal(await form.locator(".inquiry-status-reference bdi").textContent(), orders.get(done.submissionId).id);
    assert.equal(await read(), null);

    // 确认成功后，主动再次填写同样的内容应该作为一条新询价。
    await fill();
    const refused = await send("refused");
    assert.equal(refused.privacyVersion, "2026-12-02");
    const alternate = form.locator('.inquiry-status[data-delivery="rejected"] .inquiry-status-whatsapp');
    const link = new URL(await alternate.getAttribute("href"));
    assert.equal(link.hostname, "wa.me");
    assert(link.searchParams.get("text").includes(product));
    const newOrder = await send("gateway", true);
    assert.equal(newOrder.submissionId, refused.submissionId);
    assert(await form.locator('.inquiry-status[data-delivery="unknown"] [data-retry-submission]').isEnabled());
    assert.equal(await form.locator('.inquiry-status .inquiry-status-whatsapp').count(), 0);
    assert.notEqual(newOrder.submissionId, first.submissionId);
    // 下一笔断网时，浏览器补发一次无变化的 change 也不能清空刚出现的失败反馈。
    await form.locator("[name=contact]").dispatchEvent("change");
    assert(await form.locator(".inquiry-status.is-error").isVisible(), "内容未变时须保留本次失败反馈");
    assert.equal((await read()).id, newOrder.submissionId);
    if (index === 0) {
      // 作废途径：修改、显式清空、固定期限、归因变更、切换语言、存储不可写。
      await form.locator("[name=product]").fill(product + " B");
      assert.equal(await read(), null);
      const edited = await send();
      assert.notEqual(edited.submissionId, newOrder.submissionId);
      await form.locator(".inquiry-draft-clear").click();
      await form.locator(".inquiry-clear-confirm").click();
      assert.equal(await read(), null);
      await fill();
      const afterClear = await send();
      assert.notEqual(afterClear.submissionId, newOrder.submissionId);
      if (width === 390) {
        const popupPromise = context.waitForEvent("page");
        await page.evaluate(url => { window.open(url, "_blank"); }, path(lang));
        const popup = await popupPromise;
        try {
          await popup.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]').waitFor();
          assert.equal(await popup.evaluate(k => sessionStorage.getItem(k), key), null, "独立窗口不可继承重试资格");
          assert.equal((await read()).id, afterClear.submissionId);
        } finally { await popup.close(); }
      }
      await page.evaluate(k => {
        const data = JSON.parse(sessionStorage.getItem(k));
        data.createdAt = Date.now() - 30 * 60 * 1000;
        sessionStorage.setItem(k, JSON.stringify(data));
      }, key);
      await page.reload({ waitUntil: "domcontentloaded" }); await form.waitFor();
      assert.equal(await read(), null);
      const expired = await send();
      assert.notEqual(expired.submissionId, afterClear.submissionId);
      await page.evaluate(() => {
        const at = JSON.parse(sessionStorage.getItem("jabbarAttributionV1"));
        at.utm_campaign = "different-test-source";
        sessionStorage.setItem("jabbarAttributionV1", JSON.stringify(at));
      });
      await page.reload({ waitUntil: "domcontentloaded" });
      const otherSource = await send();
      assert.notEqual(otherSource.submissionId, expired.submissionId);
      await page.goto(path("ar"), { waitUntil: "domcontentloaded" });
      const translated = await send();
      assert.notEqual(translated.submissionId, otherSource.submissionId);
      await page.evaluate(k => {
        const native = Storage.prototype.setItem;
        Storage.prototype.setItem = function(name, value) {
          if (name === k) throw new Error("storage denied in fixture");
          return native.call(this, name, value);
        };
      }, key);
      await form.locator("[name=product]").fill("Private window");
      const unavailable = await send();
      assert.equal(await read(), null);
      assert.equal((await send("confirmed")).submissionId, unavailable.submissionId);
      await fill(); await send();
      await page.evaluate(() => window.retryExpiryTimers.forEach(expire => expire()));
      const expiredStatus = form.locator('.inquiry-status[data-delivery="unknown"]');
      assert(await expiredStatus.isVisible());
      assert.equal(await expiredStatus.locator("button, a").count(), 0, "过期后不能继续提供同编号重试或跨渠道重复发送");
    }
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}

await Promise.all([chromium, webkit].map(async engine => {
  const browser = await engine.launch();
  try {
    for (const width of [390, 1280]) {
      for (const [index, lang] of locales.entries()) await verify(browser, width, lang, index);
      console.log("%s %dpx：十语断网、刷新、重试、确认与隐私检查通过", engine.name(), width);
    }
  } finally { await browser.close(); }
}));
