#!/usr/bin/env node

import { mkdir } from "node:fs/promises";
import { chromium, webkit } from "playwright";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const OUTPUT_DIR = process.env.QA_OUTPUT_DIR || "/tmp/jabbar-inquiry-qa";
const API_URL = "https://inquiry-api.jabbarsourcing.com/inquiry";
const EXACT_PAYLOAD_KEYS = [
  "attribution",
  "budget",
  "category",
  "company",
  "contact",
  "locale",
  "market",
  "note",
  "privacyAcknowledged",
  "privacyVersion",
  "product",
  "quantity",
  "referenceUrl",
  "sourcePath",
  "submissionId",
  "turnstileToken"
];
const EXACT_ATTRIBUTION_KEYS = [
  "landing_path",
  "referrer_host",
  "utm_campaign",
  "utm_content",
  "utm_medium",
  "utm_source",
  "utm_term"
];
const EXACT_SUCCESS_EVENT_KEYS = [
  "duration_ms",
  "landing_path",
  "locale",
  "method",
  "referrer_host",
  "source_path",
  "status",
  "utm_campaign",
  "utm_content",
  "utm_medium",
  "utm_source",
  "utm_term"
];
const PAGES = [
  { locale: "zh", path: "/inquiry/" },
  { locale: "en", path: "/en/inquiry/" },
  { locale: "es", path: "/es/inquiry/" },
  { locale: "ar", path: "/ar/inquiry/", rtl: true },
  { locale: "fr", path: "/fr/inquiry/" },
  { locale: "pt", path: "/pt/inquiry/" },
  { locale: "ru", path: "/ru/inquiry/" },
  { locale: "de", path: "/de/inquiry/" },
  { locale: "it", path: "/it/inquiry/" },
  { locale: "tr", path: "/tr/inquiry/" }
];
const ORDER_DETAIL_FIELDS = [
  "referenceUrl",
  "category",
  "quantity",
  "budget",
  "market",
  "company",
  "note"
];

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function response(status, body, headers = {}) {
  return { status, body, headers };
}

async function checkNarrowFocus(engine, engineName) {
  const browser = await engine.launch({ headless: true });
  const origin = new URL(BASE_URL).origin;
  const paths = ["/en/inquiry/", "/ar/inquiry/"];
  try {
    for (const width of [320, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: 720 }, isMobile: true, hasTouch: true, reducedMotion: "reduce"
      });
      try {
        let posts = 0;
        await context.route("**/*", (route) => {
          const request = route.request();
          if (request.method() === "POST") posts += 1;
          return request.method() === "GET" && new URL(request.url()).origin === origin
            ? route.continue() : route.abort();
        });
        // 只测焦点和重试反馈；替身不会提供验证令牌。
        await context.addInitScript(() => {
          Object.defineProperty(navigator, "globalPrivacyControl", { value: true });
          window.__focusVerificationRenders = 0;
          window.turnstile = {
            render: (_element, options) => {
              window.__focusVerificationOptions = options;
              window.__focusVerificationRenders += 1;
              return "mock-focus-widget";
            },
            remove() {},
            reset() {}
          };
        });
        const focusPage = await context.newPage();
        const product = focusPage.locator('[name="product"]');
        const contact = focusPage.locator('[name="contact"]');
        const feedback = focusPage.locator(".inquiry-status");
        const retry = focusPage.locator(".inquiry-status-retry");
        const settleFocus = () => focusPage.evaluate(() => new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))
        ));
        const geometry = (locator) => locator.evaluate((element) => {
          const bounds = element.getBoundingClientRect();
          return {
            active: document.activeElement === element,
            top: bounds.top,
            bottom: bounds.bottom,
            navigationBottom: document.querySelector("header.site-nav").getBoundingClientRect().bottom,
            viewportHeight: innerHeight,
            scrollY
          };
        });
        const positionByNav = (locator, offset) => locator.evaluate((element, gap) => {
          const navBottom = document.querySelector("header.site-nav").getBoundingClientRect().bottom;
          window.scrollBy({ top: element.getBoundingClientRect().top - navBottom - gap, behavior: "instant" });
        }, offset);
        for (const path of paths) {
          const scope = `${engineName} ${width}px ${path}`;
          await focusPage.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
          await focusPage.waitForFunction(() => window.__focusVerificationRenders === 1);
          await focusPage.evaluate(() => document.fonts.ready);
          await positionByNav(contact, 12);
          const covered = await geometry(product);
          assert(covered.top < covered.navigationBottom, `${scope}: fixture must place the product field under the header`);

          // 短时间切换两次焦点时，过期任务不得滚动已经可见的联系方式字段。
          await focusPage.evaluate(() => {
            document.querySelector('[name="product"]').focus({ preventScroll: true });
            document.querySelector('[name="contact"]').focus({ preventScroll: true });
          });
          await settleFocus();
          const untouched = await geometry(contact);
          assert(untouched.active && untouched.top >= untouched.navigationBottom
            && untouched.scrollY === covered.scrollY, `${scope}: uncovered focus or stale focus must not move the page`);
          await focusPage.keyboard.press("Shift+Tab");
          await settleFocus();
          const returned = await geometry(product);
          assert(returned.active && returned.top >= returned.navigationBottom + 6
            && returned.bottom <= returned.viewportHeight, `${scope}: reverse tab left product focus behind the header: ${JSON.stringify(returned)}`);

          await focusPage.evaluate(() => window.__focusVerificationOptions["error-callback"]());
          await positionByNav(feedback, -33);
          const beforeRetry = await geometry(retry);
          assert(beforeRetry.top >= beforeRetry.navigationBottom && beforeRetry.bottom <= beforeRetry.viewportHeight,
            `${scope}: retry must be visible while the status starts under the header`);
          await retry.tap();
          await focusPage.waitForFunction(() => window.__focusVerificationRenders === 2);
          await settleFocus();
          const pending = await geometry(feedback);
          assert(pending.active && pending.top >= pending.navigationBottom + 6
            && pending.bottom <= pending.viewportHeight && await feedback.evaluate((node) => node.classList.contains("is-pending")),
          `${scope}: focused retry feedback was hidden by the header: ${JSON.stringify(pending)}`);
          assert(await focusPage.locator(".js-inquiry-direct").isDisabled(), `${scope}: retry unlocked the form without a token`);
        }

        // 在同一文档切到桌面宽度，不能继续应用窄屏补偿。
        await focusPage.setViewportSize({ width: 1280, height: 900 });
        await focusPage.waitForFunction(() => !matchMedia("(max-width: 767px)").matches);
        await positionByNav(product, -18);
        const desktopBefore = await geometry(product);
        await product.evaluate((element) => element.focus({ preventScroll: true }));
        await settleFocus();
        const desktopAfter = await geometry(product);
        assert(desktopAfter.active && desktopAfter.scrollY === desktopBefore.scrollY,
          `${engineName}: narrow focus correction changed desktop scrolling`);
        assert(posts === 0, `${engineName}: focus-only tests attempted ${posts} POST requests`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}

await mkdir(OUTPUT_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
await context.addInitScript(() => {
  // 旧提交/校验场景按新文档隔离草稿；恢复行为由 qa-inquiry-draft 独立覆盖。
  sessionStorage.removeItem("jabbarInquiryDraftV1");
  window.localStorage.setItem("jabbar.analyticsConsent.v1", "granted");
});
const apiResponses = [];
const apiPayloads = [];
const consoleErrors = [];
let delayNextTurnstileApi = true;

await context.route("**/turnstile/v0/api.js*", async (route) => {
  if (delayNextTurnstileApi) {
    delayNextTurnstileApi = false;
    await new Promise((resolve) => setTimeout(resolve, 15000));
  }
  await route.fulfill({
    status: 200,
    contentType: "application/javascript; charset=utf-8",
    body: `
      (function () {
        var sequence = 0;
        window.__turnstileResetCount = 0;
        window.__turnstileIssueCount = 0;
        window.__turnstileRenderCount = 0;
        window.__turnstileRemoveCount = 0;
        window.__turnstileAutoIssueOnReset = true;
        window.__issueTurnstileToken = function () {
          sequence += 1;
          window.__turnstileIssueCount += 1;
          window.__turnstileOptions.callback('mock-turnstile-token-' + sequence);
        };
        window.turnstile = {
          render: function (element, options) {
            window.__turnstileRenderCount += 1;
            window.__turnstileOptions = options;
            element.innerHTML = '<div data-testid="mock-turnstile" hidden>Security check ready</div>';
            return 'mock-widget-' + window.__turnstileRenderCount;
          },
          remove: function () {
            window.__turnstileRemoveCount += 1;
            document.querySelector('.js-inquiry-turnstile').replaceChildren();
          },
          reset: function () {
            window.__turnstileResetCount += 1;
            if (window.__turnstileAutoIssueOnReset) window.setTimeout(window.__issueTurnstileToken, 0);
          }
        };
      })();
    `
  });
});

await context.route("**://www.googletagmanager.com/**", (route) => route.fulfill({ status: 200, body: "" }));
await context.route("**://www.clarity.ms/**", (route) => route.fulfill({ status: 204, body: "" }));
await context.route("https://inquiry-api.jabbarsourcing.com/**", (route) => route.abort());
await context.route(API_URL, async (route) => {
  const request = route.request();
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Expose-Headers": "Retry-After"
  };
  if (request.method() === "OPTIONS") {
    await route.fulfill({ status: 204, headers: corsHeaders, body: "" });
    return;
  }
  apiPayloads.push(JSON.parse(request.postData() || "{}"));
  const next = apiResponses.shift() || response(201, { ok: true, requestId: "qa-default" });
  if (next.delay) await new Promise((resolve) => setTimeout(resolve, next.delay));
  await route.fulfill({
    status: next.status,
    contentType: "application/json; charset=utf-8",
    headers: { ...corsHeaders, ...next.headers },
    body: JSON.stringify(next.body)
  });
});

const page = await context.newPage();
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => consoleErrors.push(error.message));

async function openInquiry(path) {
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const button = document.querySelector(".js-inquiry-direct");
    return Boolean(button && button.disabled && window.__turnstileOptions && window.__turnstileIssueCount === 0);
  });
  const turnstileContract = await page.evaluate(() => ({
    appearance: window.__turnstileOptions?.appearance,
    theme: window.__turnstileOptions?.theme,
    containerAppearance: document.querySelector(".js-inquiry-turnstile")?.getAttribute("data-appearance"),
    initiallyDisabled: document.querySelector(".js-inquiry-direct")?.disabled === true,
  }));
  assert(turnstileContract.appearance === "interaction-only", `${path} Turnstile render must use interaction-only appearance`);
  assert(turnstileContract.theme === "light", `${path} Turnstile render must use the stable light theme`);
  assert(turnstileContract.containerAppearance === "interaction-only", `${path} Turnstile container must declare interaction-only appearance`);
  assert(turnstileContract.initiallyDisabled, `${path} submit must remain disabled before a Turnstile token`);
  const verification = page.locator(".js-inquiry-turnstile");
  assert(await verification.getAttribute("data-verified-label") === null, path + "：等待验证时不能提前提示通过");
  await page.evaluate(() => window.__issueTurnstileToken());
  await page.waitForFunction(() => {
    const button = document.querySelector(".js-inquiry-direct");
    return Boolean(button && !button.disabled && window.__turnstileIssueCount > 0);
  });
  assert(await verification.getAttribute("data-verified-label"), path + "：验证成功后缺少本地化提示");
}

async function fillRequired(product, contact) {
  await page.locator('[name="product"]').fill(product);
  await page.locator('[name="contact"]').fill(contact);
}

async function clickDirect() {
  await page.locator(".js-inquiry-direct").click();
}

async function analyticsEvents(eventName) {
  // 本组正向用例已预存同意。等真实分析初始化，而不是等某个预期事件“出现”。
  await page.waitForFunction(() => window.jabbarAnalyticsConsent?.isRegionResolved() &&
    window.jabbarAnalyticsConsent.getState() === "granted" && typeof window.gtag === "function");
  return page.evaluate((name) => (window.dataLayer || [])
    .map((entry) => Array.from(entry))
    .filter((entry) => entry[0] === "event" && entry[1] === name)
    .map((entry) => entry[2] || {}), eventName);
}

// 归因函数就绪不等于地域/GPC 已解析，更不等于分析队列已刷新。
// 在独立时钟中真实点击一次：门未开不能发送，放行后授权恰好一条，GPC 则保持零条。
async function checkQueuedQuoteClick(gpc) {
  const isolated = await browser.newContext({ serviceWorkers: "block" });
  let release;
  try {
    await isolated.addInitScript(() => localStorage.setItem("jabbar.analyticsConsent.v1", "granted"));
    const gate = new Promise(resolve => { release = resolve; });
    await isolated.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== "GET" || url.origin !== new URL(BASE_URL).origin) return route.abort();
      if (url.pathname !== "/api/consent-region") return route.continue();
      await gate;
      return route.fulfill({ json: { policy: "strict", gpc } });
    });
    const probe = await isolated.newPage();
    const start = new Date("2030-01-01T00:00:00Z");
    await probe.clock.install({ time: start });
    await probe.clock.pauseAt(new Date(+start + 1000));
    await probe.goto(BASE_URL + "/?utm_source=consent_gate", { waitUntil: "domcontentloaded" });
    const pending = await probe.evaluate(() => {
      const link = document.querySelector(".inquiry-entry-card-cta");
      link.addEventListener("click", e => e.preventDefault(), { once: true });
      link.click();
      return !window.jabbarAnalyticsConsent.isRegionResolved() && !window.gtag && !window.dataLayer;
    });
    assert(pending, "地域和 GPC 未解析时，不得提前启用分析服务");
    release();
    await probe.clock.resume();
    await probe.waitForFunction(block => {
      const c = window.jabbarAnalyticsConsent;
      return c.isRegionResolved() && (block ? c.getState() === "denied" && c.isGlobalPrivacyControlActive()
        : c.getState() === "granted" && typeof window.gtag === "function");
    }, gpc);
    const hits = await probe.evaluate(() => (window.dataLayer || []).filter(e => e[0] === "event" && e[1] === "quote_click").map(e => e[2]));
    assert(gpc ? hits.length === 0 : hits.length === 1 && hits[0].placement === "hero" && hits[0].utm_source === "consent_gate",
      "地域决策后，首页报价点击必须按同意状态处理且不重复：" + JSON.stringify(hits));
  } finally { if (release) release(); await isolated.close(); }
}

function assertInquiryEvent(event, status, scope) {
  assert(Boolean(event), `${scope} did not emit inquiry_submit`);
  assert(
    JSON.stringify(Object.keys(event).sort()) === JSON.stringify(EXACT_SUCCESS_EVENT_KEYS),
    `${scope} inquiry_submit contains an unexpected or missing analytics field`
  );
  assert(event.method === "direct", `${scope} inquiry_submit method is ${event.method}`);
  assert(event.status === status, `${scope} inquiry_submit status is ${event.status}, expected ${status}`);
  assert(event.locale === "zh", `${scope} inquiry_submit locale is ${event.locale}`);
  assert(Number.isInteger(event.duration_ms) && event.duration_ms >= 0 && event.duration_ms <= 60000, `${scope} inquiry_submit duration_ms is outside 0..60000`);
  assert(!JSON.stringify(event).includes("qa@example.com"), `${scope} analytics leaked contact data`);
  assert(!JSON.stringify(event).includes("QA storage items"), `${scope} analytics leaked product data`);
}

const slowTurnstilePage = await context.newPage();
await slowTurnstilePage.goto(`${BASE_URL}/en/inquiry/`, { waitUntil: "domcontentloaded" });
await slowTurnstilePage.waitForFunction(() =>
  document.querySelector(".inquiry-status")?.classList.contains("is-pending")
);
assert(
  (await slowTurnstilePage.locator(".inquiry-status").textContent()).includes("Loading the security check"),
  "A slow Turnstile response must show localized pending feedback"
);
assert(await slowTurnstilePage.locator(".js-inquiry-direct").isDisabled(), "Submit must remain disabled during a 15-second Turnstile load");
assert(await slowTurnstilePage.locator(".js-inquiry-direct").innerText() === "Verifying…", "等待时按钮自身要显示正在验证");
const slowStatus = slowTurnstilePage.locator(".inquiry-status");
const slowRetry = slowStatus.getByRole("button", { name: "Retry security check" });
await slowRetry.waitFor({ timeout: 12000 });
await slowTurnstilePage.locator('[name="product"]').fill("Slow check draft");
await slowTurnstilePage.locator('[name="contact"]').fill("slow-check@example.invalid");
const slowFallback = slowStatus.locator(".inquiry-status-whatsapp");
assert((await slowFallback.getAttribute("href")).includes("slow-check%40example.invalid"), "Security fallback must reflect edited fields without losing the retry action");
await slowTurnstilePage.locator(".inquiry-additional-summary").click();
if (await slowTurnstilePage.locator(".inquiry-reference-details").count()) await slowTurnstilePage.locator(".inquiry-reference-details > summary").click();
await slowTurnstilePage.locator('[name="referenceUrl"]').fill("https://example.invalid/item?size=2&color=blue");
const fallbackCategory = slowTurnstilePage.locator('[name="category"]');
await fallbackCategory.selectOption({ index: 1 });
const shareText = new URL(await slowFallback.getAttribute("href")).searchParams.get("text");
assert(shareText.includes("https://example.invalid/item?size=2&color=blue") && shareText.includes(await fallbackCategory.inputValue()), "WhatsApp 草稿需完整包含参考链接和品类");
await slowTurnstilePage.locator(".inquiry-draft-clear").click();
await slowTurnstilePage.locator(".inquiry-clear-confirm").click();
assert((await slowStatus.textContent()).includes("taking longer than expected"), "Clearing a draft must preserve active verification feedback");
assert(await slowRetry.isVisible() && await slowFallback.isVisible(), "Clearing a draft must preserve both security actions");
assert(!(await slowFallback.getAttribute("href")).includes("slow-check"), "Clearing a draft must remove cleared contact data from the fallback link");
assert(await slowTurnstilePage.locator(".js-inquiry-direct").isDisabled(), "Clearing a draft must keep direct submit gated");
await slowTurnstilePage.locator('[name="contact"]').fill("previous-language@example.invalid");
await slowTurnstilePage.evaluate(() => {
  sessionStorage.removeItem("jabbarInquiryDraftV1");
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
});
assert(!(await slowFallback.getAttribute("href")).includes("previous-language"), "A draft cleared on another language page must not remain in the restored fallback link");
await slowTurnstilePage.waitForFunction(() => Boolean(window.__turnstileOptions), null, { timeout: 25000 });
await slowTurnstilePage.evaluate(() => window.__issueTurnstileToken());
await slowTurnstilePage.waitForFunction(() =>
  !document.querySelector(".js-inquiry-direct")?.disabled && !document.querySelector(".inquiry-status")?.textContent.trim()
);
await slowTurnstilePage.close();

const retryTurnstilePage = await context.newPage();
await retryTurnstilePage.setViewportSize({ width: 320, height: 740 });
await retryTurnstilePage.route("**/turnstile/v0/api.js*", (route) =>
  route.fulfill({ status: 200, contentType: "application/javascript", body: "" }), { times: 1 }
);
await retryTurnstilePage.goto(`${BASE_URL}/en/inquiry/`, { waitUntil: "domcontentloaded" });
const retryStatus = retryTurnstilePage.locator(".inquiry-status");
const retryCheck = retryStatus.getByRole("button", { name: "Retry security check" });
const retrySubmit = retryTurnstilePage.locator(".js-inquiry-direct");
await retryCheck.waitFor();
assert((await retryStatus.textContent()).includes("could not be completed"), "Loading failure must describe the security check failure");
assert(await retryTurnstilePage.locator("script[data-jabbar-turnstile-api]").count() === 0, "Failed verification script must be removed before retry");
await retryTurnstilePage.locator('[name="product"]').fill("Retry check draft");
await retryCheck.click();
await retryTurnstilePage.waitForFunction(() => Boolean(window.__turnstileOptions));
assert((await retryStatus.textContent()).includes("Running the security check"), "Widget rendering must replace the script loading message");
assert(await retrySubmit.isDisabled(), "Retry must keep submission gated until a fresh token arrives");
assert(await retrySubmit.getAttribute("data-verification-state") === "waiting", "主动重试时恢复等待状态");
assert((await retryTurnstilePage.locator('[name="product"]').inputValue()) === "Retry check draft", "Retry must keep the draft");
await retryTurnstilePage.evaluate(() => {
  window.__firstTurnstileOptions = window.__turnstileOptions;
  window.__firstTurnstileOptions["before-interactive-callback"]();
});
assert(await retrySubmit.isDisabled() && await retrySubmit.getAttribute("data-verification-state") === "waiting", "人工验证期间无凭证不得解锁提交");
assert(await retrySubmit.innerText() === await retrySubmit.getAttribute("data-ready-label"), "人工验证期间保留提交按钮语义");
assert((await retryStatus.innerText()).trim() === "Please complete the security check.", "人工验证必须有一条明确提示");
assert((await retryTurnstilePage.locator(".js-inquiry-form").innerText()).split("Please complete the security check.").length === 2, "人工验证提示不可重复");
assert(await retryCheck.count() === 0 && apiPayloads.length === 0, "人工验证尚未失败时不提示重试，不提交表单");
await retryTurnstilePage.evaluate(() => window.__firstTurnstileOptions["timeout-callback"]());
assert(await retrySubmit.getAttribute("data-verification-state") === "failed" && await retrySubmit.innerText() === "Not verified", "验证失败按钮文案不能伪装成就绪");
await retryCheck.click();
await retryTurnstilePage.waitForFunction(() => window.__turnstileRenderCount === 2);
assert(
  await retryTurnstilePage.evaluate(() => window.__turnstileRemoveCount === 1),
  "Widget retry must remove the timed-out widget before rendering another"
);
await retryTurnstilePage.evaluate(() => {
  window.__firstTurnstileOptions.callback("stale-test-token");
  window.__firstTurnstileOptions["error-callback"]();
});
assert(await retrySubmit.isDisabled(), "A late token from the removed widget must not unlock submission");
assert(await retryTurnstilePage.locator("[data-verified-label]").count() === 0, "过期回调不能显示验证成功");
assert(await retryCheck.count() === 0, "A late error from the removed widget must not overwrite the current check");
await retryTurnstilePage.evaluate(() => window.__issueTurnstileToken());
await retryTurnstilePage.waitForFunction(() =>
  !document.querySelector(".js-inquiry-direct")?.disabled && !document.querySelector(".inquiry-status")?.textContent.trim()
);
assert(await retrySubmit.innerText() === await retrySubmit.getAttribute("data-ready-label") && await retrySubmit.getAttribute("data-verification-state") === "ready", "新验证成功后应恢复可提交按钮");
assert(apiPayloads.length === 0, "The verification recovery scenarios must not submit an inquiry");
await retryTurnstilePage.close();
console.log("Security check QA passed: slow/load failure, draft clear, interactive timeout, retry, stale callbacks and fresh token.");

const indexGuardPage = await context.newPage();
await indexGuardPage.goto(
  `${BASE_URL}/en/inquiry/`,
  { waitUntil: "domcontentloaded" },
);
await indexGuardPage.waitForFunction(() => typeof window.jabbarCaptureAttribution === "function");
const indexGuardAttribution = await indexGuardPage.evaluate(() => {
  sessionStorage.removeItem("jabbarAttributionV1");
  history.replaceState(null, "", "/en/inquiry/index.html?utm_source=index_guard");
  return window.jabbarCaptureAttribution();
});
assert(
  indexGuardAttribution.landing_path === "/en/inquiry/",
  "Explicit index.html entry must normalize to the canonical directory landing path",
);
await indexGuardPage.close();

await checkQueuedQuoteClick(false);
await checkQueuedQuoteClick(true);

await page.goto(
  `${BASE_URL}/?utm_source=google&utm_medium=cpc&utm_campaign=summer_wholesale&utm_term=yiwu+sourcing&utm_content=hero_cta`,
  { waitUntil: "domcontentloaded", referer: "https://www.google.com/search?q=yiwu+sourcing" }
);
await page.waitForFunction(() => typeof window.jabbarCaptureAttribution === "function");
const firstTouchAttribution = await page.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarAttributionV1") || "{}"));
assert(firstTouchAttribution.landing_path === "/", "First-touch attribution must retain the landing page without query data");
assert(firstTouchAttribution.referrer_host === "www.google.com", "Attribution must retain only the external referrer hostname");
assert(firstTouchAttribution.utm_source === "google", "Attribution must retain utm_source");
assert(firstTouchAttribution.utm_campaign === "summer_wholesale", "Attribution must retain utm_campaign");
await page.evaluate(() => {
  document.querySelector(".inquiry-entry-card-cta")?.addEventListener("click", (event) => event.preventDefault(), { once: true });
});
await page.locator(".inquiry-entry-card-cta").click();
const quoteEvents = await analyticsEvents("quote_click");
assert(quoteEvents.length === 1, `Homepage quote CTA must emit quote_click exactly once: ${JSON.stringify(quoteEvents)}`);
assert(quoteEvents[0].placement === "hero", "Homepage quote_click must retain its placement");
assert(quoteEvents[0].landing_path === "/" && quoteEvents[0].utm_source === "google", "quote_click must include first-touch attribution");

// 从不加载询盘初始化脚本的同源页面播种，模拟真实计算器交接；
// 不能让旧询盘页的迟到 pageshow 提前消费下一页的预填。
await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  sessionStorage.setItem("jabbarCalcResult", JSON.stringify({
    savedAt: Date.now(),
    product: "QA calculator product",
    quantity: "3,600 pcs",
    message: "QA calculator result: 12.4 CBM, one 20GP container"
  }));
});
await openInquiry("/inquiry/");
assert((await page.locator('[name="product"]').inputValue()) === "QA calculator product", "Fresh calculator handoff must prefill product");
assert((await page.locator('[name="quantity"]').inputValue()) === "", "计算摘要不得代填采购量");
assert(
  (await page.locator(".inquiry-estimate-text").textContent()) === "QA calculator result: 12.4 CBM, one 20GP container" && (await page.locator('[name="note"]').inputValue()) === "",
  "摘要与手填备注必须分离"
);
assert(await page.locator("details.inquiry-additional-details[open]").count() === 0, "摘要不应主动打开空的选填折叠组");
await page.locator(".inquiry-additional-summary").click();
const freshDetailVisibility = await page.evaluate((fieldNames) => fieldNames.every((name) => {
  const field = document.querySelector(`[name="${name}"]`);
  return Boolean(field && field.getClientRects().length > 0 && (!field.closest("details") || field.closest("details").open));
}), ORDER_DETAIL_FIELDS);
assert(freshDetailVisibility, "Calculator handoff must keep every order-detail field expanded and visible");
await page.locator(".inquiry-additional-summary").click();
assert(await page.locator("details.inquiry-additional-details[open]").count() === 0, "The buyer must still be able to collapse prefilled details");
await page.waitForFunction(() => JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1") || "{}").detailsOpen === false);
await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
assert(await page.locator("details.inquiry-additional-details[open]").count() === 0, "A saved buyer-collapsed disclosure must remain collapsed on pageshow");
// 单独验证无草稿时浏览器恢复的补充字段仍会展开，不与买家已保存的折叠状态混淆。
await openInquiry("/inquiry/");
await page.evaluate(() => {
  document.querySelector('[name="company"]').value = "QA browser-restored company";
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
});
assert(await page.locator("details.inquiry-additional-details[open]").count() === 1, "Browser-restored populated details must reopen");
assert(
  (await page.evaluate(() => sessionStorage.getItem("jabbarCalcResult"))) === null,
  "Consumed calculator handoff must be removed"
);

await page.evaluate(() => {
  sessionStorage.setItem("jabbarCalcResult", JSON.stringify({
    savedAt: Date.now() - (2 * 60 * 60 * 1000 + 1),
    product: "QA stale calculator product",
    quantity: "stale quantity",
    message: "stale result"
  }));
});
await openInquiry("/inquiry/");
assert((await page.locator('[name="product"]').inputValue()) === "", "Calculator handoff older than two hours must be ignored");
assert((await page.locator('[name="quantity"]').inputValue()) === "", "Stale calculator quantity must be ignored");
assert((await page.locator('[name="note"]').inputValue()) === "", "Stale calculator note must be ignored");
assert(await page.locator(".js-inquiry-form details.inquiry-additional-details").count() === 1, "Inquiry form must have one native optional-details disclosure");
assert(await page.locator("details.inquiry-additional-details[open]").count() === 0, "Empty optional details must be collapsed by default");
const emptyDetailVisibility = await page.evaluate((fieldNames) => fieldNames.filter((name) => {
  const field = document.querySelector(`[name="${name}"]`);
  return Boolean(field && field.getClientRects().length > 0 && !field.closest("details"));
}), ORDER_DETAIL_FIELDS);
assert(JSON.stringify(emptyDetailVisibility) === JSON.stringify(["referenceUrl"]), "Only the optional reference URL must remain outside the disclosure");
assert(
  (await page.evaluate(() => sessionStorage.getItem("jabbarCalcResult"))) === null,
  "Stale calculator handoff must be removed"
);
const persistedAttribution = await page.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarAttributionV1") || "{}"));
assert(persistedAttribution.landing_path === "/", "Inquiry navigation must preserve the first landing page");
assert(persistedAttribution.referrer_host === "www.google.com", "Inquiry navigation must preserve the external referrer hostname");
const viewEvents = await analyticsEvents("inquiry_view");
assert(viewEvents.length === 1, "Inquiry page must emit inquiry_view exactly once per load");
assert(viewEvents[0].source_path === "/inquiry/" && viewEvents[0].landing_path === "/", "inquiry_view must separate source and first landing paths");

const statusContract = await page.locator(".inquiry-status").evaluate((status) => ({
  role: status.getAttribute("role"),
  live: status.getAttribute("aria-live"),
  atomic: status.getAttribute("aria-atomic"),
  tabIndex: status.getAttribute("tabindex"),
  insideDirectPanel: status.parentElement?.classList.contains("inquiry-direct-panel") || false,
  immediatelyAfterDirectButton: status.previousElementSibling?.classList.contains("js-inquiry-direct") || false
}));
assert(statusContract.role === "status", "Inquiry feedback must expose role=status");
assert(statusContract.live === "polite" && statusContract.atomic === "true", "Inquiry feedback must be an atomic polite live region");
assert(statusContract.tabIndex === "-1", "Inquiry feedback must be programmatically focusable");
assert(statusContract.insideDirectPanel, "Inquiry feedback must remain inside the direct-submit panel");
assert(statusContract.immediatelyAfterDirectButton, "Inquiry feedback must immediately follow the direct-submit button");

await page.evaluate(() => {
  window.__inquiryScrollCalls = [];
  var nativeScrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = function (options) {
    if (this.classList && this.classList.contains("inquiry-status")) {
      window.__inquiryScrollCalls.push(options || null);
    }
    try { return nativeScrollIntoView.call(this, options); } catch (error) { return nativeScrollIntoView.call(this); }
  };
});

const singleActionContract = await page.evaluate(() => ({
  privacyCheckboxes: document.querySelectorAll(".js-inquiry-privacy, .inquiry-privacy input[type=checkbox]").length,
  privacyNotices: document.querySelectorAll(".inquiry-privacy-notice").length,
  privacyLinks: document.querySelectorAll('.inquiry-privacy-notice a[href="/website-privacy-policy.html#website-inquiries"]').length,
  fallbackButtons: document.querySelectorAll(".js-inquiry-send").length,
  fallbackLabels: document.querySelectorAll(".inquiry-fallback-label").length,
  detailDisclosures: document.querySelectorAll("details.inquiry-additional-details").length,
}));
assert(singleActionContract.privacyCheckboxes === 0, "Privacy checkbox must be absent");
assert(singleActionContract.privacyNotices === 1 && singleActionContract.privacyLinks === 1, "One linked privacy submit notice must remain");
assert(singleActionContract.fallbackButtons === 0 && singleActionContract.fallbackLabels === 0, "All redundant fallback actions must be absent");
assert(singleActionContract.detailDisclosures === 1, "Six optional detail fields must be grouped in one native disclosure");
assert((await analyticsEvents("channel_fallback")).length === 0, "Removed fallback controls must not emit channel_fallback");
assert((await analyticsEvents("inquiry_optional_details_toggle")).length === 0, "Optional detail interaction must not introduce unapproved analytics");

await fillRequired("QA invalid reference", "qa-invalid-reference@example.com");
await page.locator('[name="referenceUrl"]').fill("ftp://example.com/product");
const beforeInvalidReferenceApi = apiPayloads.length;
const beforeInvalidReferenceErrors = (await analyticsEvents("inquiry_submit_error")).length;
await clickDirect();
await page.waitForFunction(
  (before) => (window.dataLayer || []).filter((entry) => entry[0] === "event" && entry[1] === "inquiry_submit_error").length > before,
  beforeInvalidReferenceErrors,
);
assert(apiPayloads.length === beforeInvalidReferenceApi, "Invalid reference URL must be stopped before the API request");
const invalidReferenceErrors = await analyticsEvents("inquiry_submit_error");
assert(invalidReferenceErrors.at(-1)?.error_code === "native_validation", "Invalid reference URL must report controlled native validation");
assert(invalidReferenceErrors.at(-1)?.stage === "validation", "Invalid reference URL must use the validation funnel stage");
assert(invalidReferenceErrors.at(-1)?.duration_ms === 0, "Local validation error duration must remain zero");

await fillRequired("QA storage items", "qa@example.com");
await page.locator('[name="referenceUrl"]').fill("https://www.alibaba.com/product-detail/qa-storage-item.html");
await page.locator('[name="quantity"]').evaluate((field) => field.setCustomValidity("QA quantity validation"));
await clickDirect();
assert(await page.locator("details.inquiry-additional-details[open]").count() === 1, "Native validation must synchronously open a hidden invalid field");
assert(await page.locator('[name="quantity"]').evaluate((field) => document.activeElement === field), "Native validation must focus the revealed invalid field");
assert(apiPayloads.length === 0, "A hidden invalid field must stop submission before the API request");
await page.locator('[name="quantity"]').evaluate((field) => field.setCustomValidity(""));
await page.locator('[name="quantity"]').fill("1,000 pcs / one container");
await page.locator('[name="budget"]').fill("USD 5,000");
await page.locator('[name="note"]').fill("QA optional detail note");
await page.locator(".inquiry-additional-summary").click();
assert(await page.locator("details.inquiry-additional-details[open]").count() === 0, "Filled details can be collapsed without clearing their values");
const formStartEvents = await analyticsEvents("inquiry_form_start");
assert(formStartEvents.length === 1, "First business-field interaction must emit inquiry_form_start once");
assert((await analyticsEvents("form_start")).length === 0, "Custom inquiry funnel must not duplicate GA4 form_start");
const directButtonLabel = (await page.locator(".js-inquiry-direct").textContent())?.trim();
const createdReference = "abcd1234-0000-4000-8000-000000000201";
apiResponses.push({ ...response(201, { ok: true, requestId: createdReference }), delay: 300 });
await clickDirect();
await page.waitForFunction(() => document.querySelector(".js-inquiry-direct")?.getAttribute("aria-busy") === "true");
assert((await page.locator(".js-inquiry-direct").textContent())?.trim() === "提交中…", "Submitting must replace the button label");
assert(await page.locator(".js-inquiry-direct").isDisabled(), "Submitting must disable the direct-submit button");
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-success"));
assert(apiPayloads.length === 1, "Happy path should issue one API request");
assert(
  JSON.stringify(Object.keys(apiPayloads[0]).sort()) === JSON.stringify(EXACT_PAYLOAD_KEYS),
  `Happy path payload must contain exactly ${EXACT_PAYLOAD_KEYS.length} allowed keys`
);
assert(
  JSON.stringify(Object.keys(apiPayloads[0].attribution).sort()) === JSON.stringify(EXACT_ATTRIBUTION_KEYS),
  "Happy path attribution must contain only the allowed source fields"
);
assert(apiPayloads[0].referenceUrl === "https://www.alibaba.com/product-detail/qa-storage-item.html", "Happy path must include the product reference URL");
assert(apiPayloads[0].quantity === "1,000 pcs / one container", "Collapsed quantity must preserve units and reach the payload");
assert(apiPayloads[0].budget === "USD 5,000" && apiPayloads[0].note === "QA optional detail note", "Collapsed optional values must reach the payload unchanged");
assert(apiPayloads[0].attribution.landing_path === "/", "Payload must preserve first-touch landing_path");
assert(apiPayloads[0].attribution.referrer_host === "www.google.com", "Payload must send hostname-only referrer attribution");
assert(apiPayloads[0].attribution.utm_campaign === "summer_wholesale", "Payload must include bounded UTM attribution");
assert(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(apiPayloads[0].submissionId), "submissionId must be UUIDv4");
assert(apiPayloads[0].privacyAcknowledged === true, "Privacy acknowledgement must be boolean true");
assert((await page.locator('[name="product"]').inputValue()) === "", "Success must clear product");
await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled);
assert((await page.locator(".js-inquiry-direct").textContent())?.trim() === directButtonLabel, "Fresh verification after submission must restore the original button label");
assert(!(await page.locator(".js-inquiry-direct").isDisabled()), "A refreshed Turnstile token must re-enable the direct-submit button");
const submitStartEvents = await analyticsEvents("inquiry_submit_start");
assert(submitStartEvents.length === 1, "Happy path must emit inquiry_submit_start exactly once");
assert(submitStartEvents[0].duration_ms === 0, "Submit-start duration must begin at zero");
assert((await analyticsEvents("inquiry_submit_success")).length === 0, "Existing inquiry_submit must remain the sole success event");
assert((await page.locator(".inquiry-status").textContent()).includes("24"), "Success feedback must promise a reply within 24 hours");
assert(
  (await page.locator(".inquiry-status-reference bdi[dir=ltr]").textContent()) === createdReference,
  "成功回执须展示完整的服务器询价编号，不得截断或使用客户端去重编号"
);
assert(await page.locator(".inquiry-status .inquiry-status-icon").getAttribute("aria-hidden") === "true", "Success check must not duplicate the live-region announcement");
assert(await page.locator(".inquiry-status .inquiry-status-whatsapp").count() === 0, "Success feedback must not restore a redundant fallback action");
await page.waitForFunction(() => (window.__inquiryScrollCalls || []).length >= 2);
const successScrollCalls = await page.evaluate(() => window.__inquiryScrollCalls);
assert(
  successScrollCalls.some((options) => options?.block === "nearest" && options?.behavior === "smooth"),
  "Non-reduced motion must reveal nonempty status with nearest smooth scrolling"
);
assert(await page.locator(".inquiry-status").evaluate((status) => document.activeElement === status), "Success feedback must receive focus without extra scrolling");

let inquiryEvents = await analyticsEvents("inquiry_submit");
assert(inquiryEvents.length === 1, "201 success must emit inquiry_submit exactly once");
assertInquiryEvent(inquiryEvents[0], 201, "201 success");

await fillRequired("QA retry product", "qa-retry@example.com");
apiResponses.push(
  response(502, { ok: false, error: "email_delivery_failed" }),
  response(200, { ok: true, duplicate: true, requestId: "abcd1234-0000-4000-8000-000000000200" })
);
const beforeRetry = apiPayloads.length;
const beforeRetryEvents = inquiryEvents.length;
const beforeRetryErrors = (await analyticsEvents("inquiry_submit_error")).length;
await clickDirect();
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-error"));
assert((await analyticsEvents("inquiry_submit")).length === beforeRetryEvents, "502 failure must not emit inquiry_submit");
const retryErrors = await analyticsEvents("inquiry_submit_error");
assert(retryErrors.length === beforeRetryErrors + 1, "502 failure must emit inquiry_submit_error exactly once");
assert(retryErrors.at(-1)?.error_code === "email_delivery_failed" && retryErrors.at(-1)?.status === 502, "502 error analytics must retain a controlled response code and status");
assert(retryErrors.at(-1)?.stage === "response", "502 error analytics must use the response funnel stage");
assert(Number.isInteger(retryErrors.at(-1)?.duration_ms) && retryErrors.at(-1).duration_ms >= 0 && retryErrors.at(-1).duration_ms <= 60000, "502 error duration_ms must remain within 0..60000");
assert(await page.locator('.inquiry-status[data-delivery="unknown"] [data-retry-submission]').isVisible(), "An unconfirmed delivery must offer a same-reference retry");
assert(await page.locator(".inquiry-status .inquiry-status-reference, .inquiry-status .inquiry-status-whatsapp").count() === 0, "Do not claim success or encourage a duplicate on a different channel");
assert(await page.locator(".inquiry-status").evaluate((status) => document.activeElement === status), "Error feedback must receive focus without extra scrolling");
await page.waitForFunction(() => window.__turnstileResetCount > 0
  && window.__turnstileIssueCount > 1
  && !document.querySelector(".js-inquiry-direct")?.disabled);
assert((await page.locator('[name="product"]').inputValue()) === "QA retry product", "502 must preserve business fields");
const firstRetryId = apiPayloads[beforeRetry].submissionId;
await clickDirect();
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-success"));
assert(apiPayloads[beforeRetry + 1].submissionId === firstRetryId, "Same-content retry must reuse submissionId");
assert(await page.locator(".inquiry-status-reference bdi").textContent() === "abcd1234-0000-4000-8000-000000000200", "重复提交的回执使用原服务器编号");
inquiryEvents = await analyticsEvents("inquiry_submit");
assert(inquiryEvents.length === beforeRetryEvents + 1, "Retry success must emit inquiry_submit exactly once");
assertInquiryEvent(inquiryEvents.at(-1), 200, "200 retry success");

await fillRequired("QA Turnstile fallback product", "qa-turnstile@example.com");
await page.evaluate(() => window.__turnstileOptions["error-callback"]());
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-error"));
assert(await page.locator(".js-inquiry-direct").isDisabled(), "Turnstile widget failure must disable direct submit");
assert(await page.locator(".inquiry-status .inquiry-status-whatsapp").count() === 1, "Turnstile widget failure must expose one temporary WhatsApp fallback");
const turnstileFallbackHref = await page.locator(".inquiry-status .inquiry-status-whatsapp").getAttribute("href");
assert(turnstileFallbackHref.includes("wa.me/8618658925544") && turnstileFallbackHref.includes("QA%20Turnstile%20fallback%20product"), "Turnstile fallback must prefill the current inquiry summary");
await page.evaluate(() => window.__issueTurnstileToken());
await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled);
assert(await page.locator(".inquiry-status .inquiry-status-whatsapp").count() === 0, "A refreshed token must remove the temporary WhatsApp fallback");

await fillRequired("QA expired verification", "qa-422@example.com");
await page.evaluate(() => { window.__turnstileAutoIssueOnReset = false; });
apiResponses.push(response(422, { ok: false, error: "turnstile_invalid" }));
const before422SuccessEvents = inquiryEvents.length;
await clickDirect();
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-error"));
assert((await page.locator(".inquiry-status").textContent()).includes("再次提交"), "422 feedback must tell the user to complete a new check and submit again");
assert(await page.locator(".inquiry-status .inquiry-status-whatsapp").count() === 1, "422 must expose one temporary WhatsApp fallback");
assert((await analyticsEvents("inquiry_submit")).length === before422SuccessEvents, "422 must not emit inquiry_submit");
await page.evaluate(() => {
  window.__issueTurnstileToken();
  window.__turnstileAutoIssueOnReset = true;
});
await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled);
assert(await page.locator(".inquiry-status .inquiry-status-whatsapp").count() === 0, "A new token must clear the 422 fallback");

// 使用短的模拟等待头，而不修改页面时钟或依赖正式限流窗口。
await fillRequired("QA rate limited product", "qa-limit@example.invalid");
const beforeLimit = apiPayloads.length;
const beforeLimitEvents = (await analyticsEvents("inquiry_submit")).length;
apiResponses.push(response(429, { ok: false, error: "rate_limit_exceeded" }, { "Retry-After": "2" }));
await clickDirect();
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.textContent.includes("\u20682\u2069 秒"));
await page.evaluate(() => window.__issueTurnstileToken());
assert(await page.locator(".js-inquiry-direct").isDisabled(), "429 等待期间，即使获得有效验证也不可直接发送");
await page.locator('[name="product"]').fill("QA edited while rate limited");
await page.locator(".js-inquiry-form").evaluate(form => form.requestSubmit());
await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled, null, { timeout: 9000 });
assert(apiPayloads.length === beforeLimit + 1, "429 不能提前发送、自动重发或因编辑而绕开");
assert(await page.locator('[name="product"]').inputValue() === "QA edited while rate limited", "限流期间仍可编辑草稿");
assert((await analyticsEvents("inquiry_submit")).length === beforeLimitEvents, "429 及等待结束不能上报成功事件");

await fillRequired("QA pending product", "qa-pending@example.com");
apiResponses.push(
  response(409, { ok: false, error: "submission_in_progress" }, { "Retry-After": "5" }),
  response(202, { ok: true, requestId: "abcd1234-0000-4000-8000-000000000202" })
);
const beforePending = apiPayloads.length;
const beforePendingEvents = inquiryEvents.length;
await clickDirect();
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.textContent.includes("\u20685\u2069 秒"));
assert(await page.locator(".inquiry-status").evaluate((status) => status.textContent.includes("\u20685\u2069 秒")), "409 pending response must localize and bidi-isolate Retry-After seconds");
assert((await analyticsEvents("inquiry_submit")).length === beforePendingEvents, "409 pending response must not emit inquiry_submit");
const pendingId = apiPayloads[beforePending].submissionId;
await page.evaluate(() => window.__issueTurnstileToken());
assert(await page.locator(".js-inquiry-direct").isDisabled(), "原询价仍在处理时，即使获得新验证也要等待");
await page.locator(".js-inquiry-form").evaluate(form => form.requestSubmit());
await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled, null, { timeout: 12000 });
assert(apiPayloads.length === beforePending + 1, "409 等待期间和结束时均不能自动发起业务请求");
await clickDirect();
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-success"));
assert(apiPayloads[beforePending + 1].submissionId === pendingId, "Pending retry must preserve submissionId");
assert(await page.locator(".inquiry-status-reference bdi").textContent() === "abcd1234-0000-4000-8000-000000000202", "已接收但待确认的回执使用完整服务器编号");
inquiryEvents = await analyticsEvents("inquiry_submit");
assert(inquiryEvents.length === beforePendingEvents + 1, "202 acceptance must emit inquiry_submit exactly once");
assertInquiryEvent(inquiryEvents.at(-1), 202, "202 acceptance");

await fillRequired("QA original in-flight value", "qa-in-flight@example.com");
apiResponses.push({
  ...response(201, { ok: true, requestId: "qa-in-flight" }),
  delay: 250
});
const beforeInFlightEvents = inquiryEvents.length;
await clickDirect();
await page.locator('[name="product"]').fill("QA unsent edit must remain");
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-success"));
assert(
  (await page.locator('[name="product"]').inputValue()) === "QA unsent edit must remain",
  "A successful in-flight request must not clear later user edits"
);
assert(await page.locator(".inquiry-status-reference").count() === 0, "服务器未给出有效编号时不得伪造回执编号");
assert(
  await page.locator('[name="product"]').evaluate((field) => document.activeElement === field),
  "Async feedback must not steal focus from a field edited during submission"
);
inquiryEvents = await analyticsEvents("inquiry_submit");
assert(inquiryEvents.length === beforeInFlightEvents + 1, "In-flight success must emit inquiry_submit exactly once");
assertInquiryEvent(inquiryEvents.at(-1), 201, "In-flight 201 success");

await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled);
await page.emulateMedia({ reducedMotion: "reduce" });
const scrollCallsBeforeReducedMotion = await page.evaluate(() => window.__inquiryScrollCalls.length);
const statusBeforeExpiry = await page.locator(".inquiry-status").textContent();
await page.evaluate(() => window.__turnstileOptions["expired-callback"]());
assert(await page.locator(".js-inquiry-direct").isDisabled(), "Expired Turnstile token must disable direct submit");
assert((await page.locator(".inquiry-status").textContent()) === statusBeforeExpiry, "Token expiry must remain silent until the user submits again");
assert((await page.evaluate(() => window.__inquiryScrollCalls.length)) === scrollCallsBeforeReducedMotion, "Silent token expiry must not move the page");
const beforeTokenExpiryApi = apiPayloads.length;
const beforeTokenExpiryEvents = inquiryEvents.length;
const beforeTurnstileErrors = (await analyticsEvents("inquiry_submit_error")).length;
await page.evaluate(() => document.querySelector(".js-inquiry-form")?.requestSubmit());
await page.waitForFunction(() => document.querySelector(".inquiry-status")?.classList.contains("is-error"));
await page.waitForFunction(
  (before) => (window.__inquiryScrollCalls || []).length > before,
  scrollCallsBeforeReducedMotion
);
const reducedMotionScroll = await page.evaluate(() => window.__inquiryScrollCalls.at(-1));
assert(reducedMotionScroll?.block === "nearest" && reducedMotionScroll?.behavior === "auto", "Reduced motion must reveal submit feedback without smooth scrolling");
assert(apiPayloads.length === beforeTokenExpiryApi, "Expired Turnstile token must not call the API");
assert((await analyticsEvents("inquiry_submit")).length === beforeTokenExpiryEvents, "Expired Turnstile token must not emit inquiry_submit");
const turnstileErrors = await analyticsEvents("inquiry_submit_error");
assert(turnstileErrors.length === beforeTurnstileErrors + 1, "Missing Turnstile token must emit inquiry_submit_error once");
assert(turnstileErrors.at(-1)?.error_code === "turnstile_missing" && turnstileErrors.at(-1)?.stage === "turnstile", "Turnstile failure analytics must use controlled fields");
await page.evaluate(() => window.__issueTurnstileToken());
await page.waitForFunction(() => !document.querySelector(".js-inquiry-direct")?.disabled);

// The deliberate 502, 429 and 409 response cases above produce Chromium network
// console entries. Start a clean console audit for normal page rendering.
consoleErrors.length = 0;

for (const viewport of [
  { width: 1280, height: 900, name: "desktop" },
  { width: 390, height: 844, name: "mobile" },
  { width: 320, height: 720, name: "small-mobile" }
]) {
  await page.setViewportSize({ width: viewport.width, height: viewport.height });
  for (const item of PAGES) {
    await openInquiry(item.path);
    await page.screenshot({
      path: `${OUTPUT_DIR}/${item.locale}-${viewport.name}.png`,
      fullPage: true
    });
    const metrics = await page.evaluate(({ orderDetailFields, privacyHref }) => {
      const direct = document.querySelector(".js-inquiry-direct")?.getBoundingClientRect();
      const panelElement = document.querySelector(".inquiry-direct-panel");
      const panel = panelElement?.getBoundingClientRect();
      const panelStyle = panelElement ? getComputedStyle(panelElement) : null;
      const panelContentWidth = panel && panelStyle
        ? panel.width - parseFloat(panelStyle.paddingLeft) - parseFloat(panelStyle.paddingRight)
        : 0;
      const status = document.querySelector(".inquiry-status");
      const turnstile = document.querySelector(".js-inquiry-turnstile")?.getBoundingClientRect();
      const socialPill = document.querySelector(".site-nav-social-pill");
      const desktopReturn = document.querySelector(".site-nav-return-home");
      const toolPill = document.querySelector(".site-nav-tool-pill");
      const getLink = (link) => {
        const { width, height, top, left, right } = link.getBoundingClientRect();
        return { href: link.getAttribute("href"), text: link.textContent.trim(), label: link.getAttribute("aria-label"), width, height, top, left, right };
      };
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        directWidth: direct?.width || 0,
        panelWidth: panel?.width || 0,
        panelContentWidth,
        statusInsideDirectPanel: status?.parentElement?.classList.contains("inquiry-direct-panel") || false,
        statusAfterDirectButton: status?.previousElementSibling?.classList.contains("js-inquiry-direct") || false,
        statusRole: status?.getAttribute("role") || "",
        fallbackCount: document.querySelectorAll(".js-inquiry-send, .inquiry-fallback-label").length,
        privacyCheckboxCount: document.querySelectorAll(".js-inquiry-privacy, .inquiry-privacy input[type=checkbox]").length,
        privacyNoticeCount: document.querySelectorAll(".inquiry-privacy-notice").length,
        privacyLinkCount: Array.from(document.querySelectorAll(".inquiry-privacy-notice a")).filter((link) => link.getAttribute("href") === privacyHref).length,
        detailsCount: document.querySelectorAll(".js-inquiry-form details.inquiry-additional-details").length,
        openDetailsCount: document.querySelectorAll(".js-inquiry-form details[open]").length,
        collapsedFieldNames: Array.from(document.querySelectorAll(".inquiry-additional-details input, .inquiry-additional-details select, .inquiry-additional-details textarea")).map((field) => field.name).sort(),
        visibleCoreFieldCount: ["product", "contact", "referenceUrl"].filter((name) => {
          const field = document.querySelector(`[name="${name}"]`);
          return Boolean(field && field.getClientRects().length > 0 && !field.closest("details"));
        }).length,
        visibleOrderDetailCount: orderDetailFields.filter((name) => {
          const field = document.querySelector(`[name="${name}"]`);
          return Boolean(field && field.getClientRects().length > 0 && !field.closest("details"));
        }).length,
        turnstileHeight: turnstile?.height || 0,
        turnstileAppearance: window.__turnstileOptions?.appearance || "",
        submitEnabledAfterToken: document.querySelector(".js-inquiry-direct")?.disabled === false,
        returnHomeCount: document.querySelectorAll(".site-nav-return-home").length,
        returnHomeHref: desktopReturn?.getAttribute("href") || "",
        returnHomeText: desktopReturn?.textContent.trim() || "",
        returnHomeVisible: Boolean(desktopReturn?.getClientRects().length),
        mobileReturn: Array.from(document.querySelectorAll(".site-nav-links .site-nav-mobile-return-home"), getLink),
        directNavigation: Array.from(document.querySelectorAll(".site-nav-links > a"), getLink),
        collapsedMenuVisible: Boolean(document.querySelector(".site-nav-mobile-menu")?.getClientRects().length),
        duplicateMobileHomeCount: document.querySelectorAll(".site-nav-mobile-home").length,
        mobileTeamCount: document.querySelectorAll(".site-nav-mobile-team").length,
        mobileExtraEntries: Array.from(document.querySelectorAll(".site-nav-inquiry-extra"), (link) => ({
          href: link.getAttribute("href"), text: link.textContent.trim(),
          height: link.getBoundingClientRect().height, width: link.getBoundingClientRect().width
        })),
        headerHeight: document.querySelector(".site-nav").getBoundingClientRect().height,
        socialPillCount: document.querySelectorAll(".site-nav-social-pill").length,
        socialPillHref: socialPill?.getAttribute("href") || "",
        socialPillAriaLabel: socialPill?.getAttribute("aria-label") || "",
        socialPillDisplay: socialPill ? getComputedStyle(socialPill).display : "",
        toolPill: toolPill ? getLink(toolPill) : null,
        brokenImages: Array.from(document.images).filter((image) => image.complete && image.naturalWidth === 0).map(image => image.currentSrc || image.src),
        dir: document.documentElement.dir || "ltr"
      };
    }, {
      orderDetailFields: ORDER_DETAIL_FIELDS,
      privacyHref: `${item.locale === "zh" ? "" : `/${item.locale}`}/website-privacy-policy.html#website-inquiries`
    });
    assert(metrics.overflow <= 1, `${item.locale} ${viewport.name} has horizontal overflow: ${metrics.overflow}px`);
    assert(metrics.directWidth > 0 && metrics.panelWidth > 0, `${item.locale} ${viewport.name} direct-submit layout is missing`);
    assert(Math.abs(metrics.directWidth - metrics.panelContentWidth) <= 2, `${item.locale} ${viewport.name} direct submit is not full-width`);
    assert(metrics.statusInsideDirectPanel && metrics.statusAfterDirectButton, `${item.locale} ${viewport.name} status placement regressed`);
    assert(metrics.statusRole === "status", `${item.locale} ${viewport.name} status semantics regressed`);
    assert(metrics.fallbackCount === 0, `${item.locale} ${viewport.name} still has redundant fallback UI`);
    assert(metrics.privacyCheckboxCount === 0, `${item.locale} ${viewport.name} still has a privacy checkbox`);
    assert(metrics.privacyNoticeCount === 1 && metrics.privacyLinkCount === 1, `${item.locale} ${viewport.name} privacy submit notice regressed`);
    assert(metrics.detailsCount === 1 && metrics.openDetailsCount === 0, `${item.locale} ${viewport.name} must start with one closed optional-details disclosure`);
    const narrowInquiry = viewport.width <= 767;
    assert(metrics.visibleCoreFieldCount === (narrowInquiry ? 2 : 3) && metrics.visibleOrderDetailCount === (narrowInquiry ? 0 : 1),
      `${item.locale} ${viewport.name}: initially show the two required fields, plus the URL on desktop only`);
    const optionalFields = ["budget", "category", "company", "market", "note", "quantity"];
    assert(JSON.stringify(metrics.collapsedFieldNames) === JSON.stringify(optionalFields), `${item.locale} ${viewport.name}: wrong optional field group`);
    assert((await page.locator(".inquiry-reference-details [name=referenceUrl]").count()) === (narrowInquiry ? 1 : 0), "手机链接单独展开，电脑链接保持可见");
    const attachment = page.locator(".inquiry-attachment-note");
    assert((await attachment.isVisible()) === !narrowInquiry, `${item.locale} ${viewport.name}: misplaced attachment information`);
    assert(metrics.turnstileHeight >= 65 && metrics.turnstileHeight <= 70, `${item.locale} ${viewport.name} Turnstile placeholder is ${metrics.turnstileHeight}px instead of a stable 65px`);
    assert(metrics.turnstileAppearance === "interaction-only", `${item.locale} ${viewport.name} Turnstile appearance regressed`);
    assert(metrics.submitEnabledAfterToken, `${item.locale} ${viewport.name} token callback did not enable submit`);
    assert(metrics.returnHomeCount === 1 && metrics.returnHomeHref === "../", `${item.locale} ${viewport.name} top Return Home control regressed`);
    assert(metrics.mobileReturn.length === 1
      && metrics.mobileReturn[0].href === metrics.returnHomeHref
      && metrics.mobileReturn[0].label.includes(metrics.mobileReturn[0].text), `${item.locale} ${viewport.name} 手机与桌面返回目标必须相同，短标签须在无障碍名称内`);
    assert(metrics.duplicateMobileHomeCount === 0, `${item.locale} ${viewport.name} duplicate Return Home remains in mobile menu`);
    assert(metrics.mobileTeamCount === 0, `${item.locale} ${viewport.name} legacy duplicate social entry remains`);
    assert(metrics.mobileExtraEntries.length === 2, `${item.locale} ${viewport.name} compact inquiry menu destinations missing`);
    assert(metrics.mobileExtraEntries.some((entry) => entry.href === "../#social-accounts") && metrics.mobileExtraEntries.some((entry) => entry.href === "../calculator/"), `${item.locale} ${viewport.name} retained secondary menu routes regressed`);
    assert(metrics.socialPillCount === 1 && metrics.socialPillHref === "../#social-accounts", `${item.locale} ${viewport.name} responsive social pill target regressed`);
    assert(metrics.socialPillAriaLabel.length > 0, `${item.locale} ${viewport.name} responsive social pill has no accessible label`);
    assert(metrics.brokenImages.length === 0, `${item.locale} ${viewport.name} 图片加载失败：${metrics.brokenImages.join(", ")}`);
    if (viewport.name !== "desktop") {
      assert(metrics.socialPillDisplay === "none", `${item.locale} ${viewport.name} secondary social action duplicates the capsule link`);
      assert(metrics.headerHeight <= 82, `${item.locale} ${viewport.name} 询价单行导航遮挡表单`);
      assert(!metrics.collapsedMenuVisible && !metrics.returnHomeVisible
        && metrics.mobileExtraEntries.every((entry) => entry.height === 0), `${item.locale} ${viewport.name} redundant navigation controls are visible`);
      const visibleNav = metrics.directNavigation.filter(link => link.width > 0 && link.height > 0);
      assert(visibleNav.length === 1 && visibleNav[0].href === "../", `${item.locale} ${viewport.name} 手机只露出原导航中的返回入口`);
      assert(visibleNav[0].height >= 44 && visibleNav[0].width >= 44 && visibleNav[0].left >= -1 && visibleNav[0].right <= viewport.width + 1,
        `${item.locale} ${viewport.name} 返回入口须完整可点`);
      assert(metrics.toolPill?.href === "../calculator/" && metrics.toolPill.height === 0, `${item.locale} ${viewport.name} 桌面工具不得占用手机询价页头`);
    } else {
      assert(metrics.socialPillDisplay === "none", `${item.locale} desktop responsive social pill remains visible`);
      assert(metrics.returnHomeVisible && metrics.mobileReturn[0].height === 0, `${item.locale} desktop Return Home was changed or duplicated`);
    }
    if (item.rtl) assert(metrics.dir === "rtl", "Arabic inquiry page must remain RTL");
    await page.locator(".inquiry-additional-summary").focus();
    await page.keyboard.press("Enter");
    assert(await page.locator(".inquiry-additional-details[open]").count() === 1, `${item.locale} ${viewport.name} native disclosure must open by keyboard`);
    if (narrowInquiry) {
      assert(await page.locator('[name="referenceUrl"]').isHidden(), "展开采购详情不得同时展开链接");
      assert(await attachment.isHidden(), "附图说明跟随链接，不跟随六项资料");
      await page.locator(".inquiry-reference-details > summary").click();
    }
    assert(await attachment.isVisible(), `${item.locale} ${viewport.name}: attachment information must remain available`);
    for (const name of ORDER_DETAIL_FIELDS) {
      assert(await page.locator(`[name="${name}"]`).isVisible(), `${item.locale} ${viewport.name} expanded ${name} field is not visible`);
    }
    if (viewport.width <= 430) {
      const mobileColumns = await page.locator(".inquiry-additional-fields").evaluate((fields) => getComputedStyle(fields).gridTemplateColumns.split(/\s+/).length);
      assert(mobileColumns === 1, `${item.locale} ${viewport.name} optional fields must use one column`);
    }
    assert(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), `${item.locale} ${viewport.name} expanded optional details overflow horizontally`);
  }

  await page.goto(`${BASE_URL}/website-privacy-policy.html#website-inquiries`, { waitUntil: "domcontentloaded" });
  await page.screenshot({
    path: `${OUTPUT_DIR}/privacy-${viewport.name}.png`,
    fullPage: true
  });
  const privacyMetrics = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    inquirySections: document.querySelectorAll("#website-inquiries").length,
    mentionsAnalytics: document.querySelector("#website-inquiries")?.textContent.includes("Google Analytics 4") || false,
    mentionsAttribution: document.querySelector("#website-inquiries")?.textContent.includes("first landing-page path") || false,
    mentionsReferenceUrl: document.querySelector("#website-inquiries")?.textContent.includes("product reference URL") || false,
    mentionsWorkersLogs: document.querySelector("#website-inquiries")?.textContent.includes("Cloudflare Workers Logs") || false,
    mentionsDecisionRetention: document.querySelector("#website-inquiries")?.textContent.includes("Decide later choice is stored for up to 30 days") || false,
    mentionsRetryWindow: document.querySelector("[data-inquiry-retry-notice]")?.textContent.includes("30 分钟") || false,
    updatedDate: document.querySelector(".legal-hero p")?.textContent || "",
    title: document.title
  }));
  assert(privacyMetrics.overflow <= 1, `Privacy ${viewport.name} has horizontal overflow: ${privacyMetrics.overflow}px`);
  assert(privacyMetrics.inquirySections === 1, "Privacy policy must contain one website-inquiries section");
  assert(privacyMetrics.mentionsAnalytics, "Privacy policy must disclose analytics processing");
  assert(privacyMetrics.mentionsAttribution, "Privacy policy must disclose first-touch inquiry attribution");
  assert(privacyMetrics.mentionsReferenceUrl, "Privacy policy must disclose the product reference URL field");
  assert(privacyMetrics.mentionsWorkersLogs, "Privacy policy must disclose the structured Workers Logs metric");
  assert(privacyMetrics.mentionsDecisionRetention, "Privacy policy must disclose the 30-day Decide later retention");
  assert(privacyMetrics.updatedDate.includes("December 2, 2026") && privacyMetrics.mentionsRetryWindow, "隐私页必须显示当前说明日期与重试有效期");
  assert(privacyMetrics.title === "Jabbar Sourcing Website Inquiry Privacy Notice", "Privacy page title must cover public website inquiries");

  await page.goto(`${BASE_URL}/privacy-policy.html#website-inquiries`, { waitUntil: "domcontentloaded" });
  const appPolicyMetrics = await page.evaluate(() => {
    const compatibility = document.querySelector("#website-inquiries");
    return {
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      compatibilitySections: document.querySelectorAll("#website-inquiries").length,
      movedLinkCount: compatibility?.querySelectorAll('a[href="/website-privacy-policy.html#website-inquiries"]').length || 0,
      stillContainsWebsiteDisclosure: compatibility?.textContent.includes("first landing-page path") || false,
      title: document.title
    };
  });
  assert(appPolicyMetrics.overflow <= 1, `App privacy ${viewport.name} has horizontal overflow: ${appPolicyMetrics.overflow}px`);
  assert(appPolicyMetrics.compatibilitySections === 1 && appPolicyMetrics.movedLinkCount >= 1, "App privacy compatibility notice regressed");
  assert(!appPolicyMetrics.stillContainsWebsiteDisclosure, "Website inquiry disclosure must not remain on the App privacy page");
  assert(appPolicyMetrics.title === "Jabbar ERM Privacy Policy | Jabbar Sourcing", "Legacy App privacy title regressed");
}

await page.setViewportSize({ width: 390, height: 844 });
for (const policy of [
  {
    locale: "en",
    path: "/en/website-privacy-policy.html",
    date: "December 2, 2026",
    later: "Decide later choice is stored for up to 30 days",
    rtl: false
  },
  {
    locale: "ar",
    path: "/ar/website-privacy-policy.html",
    date: "2 ديسمبر 2026",
    later: "القرار لاحقاً» لمدة تصل إلى 30 يوماً",
    rtl: true
  }
]) {
  await page.goto(`${BASE_URL}${policy.path}`, { waitUntil: "domcontentloaded" });
  const metrics = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    direction: getComputedStyle(document.documentElement).direction,
    date: document.querySelector(".legal-hero p")?.textContent || "",
    copy: document.querySelector(".legal-content")?.textContent || ""
  }));
  assert(metrics.overflow <= 1, `${policy.locale} privacy mobile has horizontal overflow: ${metrics.overflow}px`);
  assert(metrics.date.includes(policy.date), `${policy.locale} privacy page has the wrong disclosure date`);
  assert(metrics.copy.includes("Cloudflare Workers"), `${policy.locale} privacy page is missing Workers Logs disclosure`);
  assert(metrics.copy.includes(policy.later), `${policy.locale} privacy page is missing 30-day Decide later retention`);
  assert((metrics.direction === "rtl") === policy.rtl, `${policy.locale} privacy page direction regressed`);
}

await page.goto(`${BASE_URL}/404.html`, { waitUntil: "domcontentloaded" });
const notFoundCtas = await page.locator(".not-found-actions .inquiry-entry-button").evaluateAll((buttons) =>
  buttons.map((button) => {
    const style = getComputedStyle(button);
    return {
      height: button.getBoundingClientRect().height,
      fontSize: parseFloat(style.fontSize),
      href: button.getAttribute("href")
    };
  })
);
assert(notFoundCtas.length === 1 && notFoundCtas[0].href === "/en/", "404 must retain only its homepage recovery action");
assert(notFoundCtas.every((cta) => cta.height >= 44 && cta.fontSize >= 15), "404 mobile actions must remain at least 44px high with 15px text");
assert(await page.locator('.not-found-actions a[href*="wa.me"]').count() === 0, "404 must not restore a direct WhatsApp contact entry");

assert(consoleErrors.length === 0, `Browser console errors: ${consoleErrors.join(" | ")}`);

await browser.close();
await checkNarrowFocus(chromium, "Chromium");
await checkNarrowFocus(webkit, "WebKit");
console.log("Inquiry narrow focus passed: 320/390px, English/Arabic, both engines; reverse Tab, retry, desktop and zero POST.");
console.log(`Inquiry Playwright QA passed. Screenshots: ${OUTPUT_DIR}`);
