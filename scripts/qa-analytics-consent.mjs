#!/usr/bin/env node

import assert from "node:assert/strict";
import { waitForAnalyticsRequests } from "./qa-analytics-requests.mjs";
import { chromium } from "playwright";
import { waitForStableTarget } from "./qa-stable-target.mjs";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const STORAGE_KEY = "jabbar.analyticsConsent.v1";
const SESSION_DEFER_KEY = "jabbar.analyticsConsent.deferred";
const POLICY_VERSION = "2026-07-22";
const ANALYTICS_REQUEST = /^https:\/\/(www\.googletagmanager\.com|www\.clarity\.ms)\//;
const WECHAT_USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.60 NetType/WIFI Language/zh_CN";

const browser = await chromium.launch({ headless: true });

async function createMobileContext({
  abortAnalytics = false,
  failLocalStorage = false,
  regionPolicy = "strict",
  regionGpc = false,
  regionStatus = 200,
  regionBody = null,
  regionDelayMs = 0,
  navigatorGpc = false,
} = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent: WECHAT_USER_AGENT,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  });
  const analyticsRequests = [];

  // 后注册的地区、统计模拟优先；页面导航不得连到真实验证服务或提交询价。
  const site = new URL(BASE_URL).origin;
  await context.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== site || !["GET","HEAD"].includes(request.method()) ||
        url.pathname.startsWith("/api/") || url.pathname.includes("/store-map/maplibre-gl-")) return route.abort();
    return route.continue();
  });
  await context.route("**/api/consent-region", async (route) => {
    if (regionDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, regionDelayMs));
    if (regionStatus !== 200) {
      await route.fulfill({ status: regionStatus, contentType: "application/json", body: "{}" });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json; charset=utf-8",
      headers: { "Cache-Control": "no-store, max-age=0" },
      body: regionBody ?? JSON.stringify({ policy: regionPolicy, gpc: regionGpc }),
    });
  });

  await context.route(ANALYTICS_REQUEST, async (route) => {
    analyticsRequests.push(route.request().url());
    if (abortAnalytics) {
      await route.abort("failed");
      return;
    }
    await route.fulfill({ status: 204, body: "" });
  });

  if (failLocalStorage) {
    await context.addInitScript((storageKey) => {
      const nativeSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (this === window.localStorage && key === storageKey) {
          throw new DOMException("QA blocked localStorage write", "QuotaExceededError");
        }
        return nativeSetItem.call(this, key, value);
      };
    }, STORAGE_KEY);
  }

  if (navigatorGpc) {
    await context.addInitScript(() => {
      Object.defineProperty(window.navigator, "globalPrivacyControl", {
        configurable: true,
        value: true,
      });
    });
  }

  return { context, analyticsRequests };
}

async function gotoAndWait(page, path) {
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.jabbarAnalyticsConsent?.isRegionResolved?.());
  await page.waitForTimeout(50);
}

async function assertNoFloatingSettings(page, label) {
  assert.equal(
    await page.locator("#jabbar-analytics-settings").count(),
    0,
    `${label}: legacy floating privacy-settings control exists`,
  );
}

async function storedConsent(page) {
  return page.evaluate((key) => {
    const value = localStorage.getItem(key);
    return value ? JSON.parse(value) : null;
  }, STORAGE_KEY);
}

async function waitForAutomaticPanel(page, label, timeout = 2800) {
  await page.locator("#jabbar-analytics-consent").waitFor({ state: "visible", timeout });
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), true, `${label}: automatic consent panel did not appear`);
}

async function showAutomaticPanelOnFirstScroll(page, label) {
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, `${label}: consent panel appeared before the first-scroll trigger`);
  await page.mouse.wheel(0, 260);
  await waitForAutomaticPanel(page, label, 1000);
}

// 严格区域首访：在 1.8 秒提示展开前点同页链接，原生平滑滚动不得被打断。
{
  const { context, analyticsRequests } = await createMobileContext();
  const page = await context.newPage();
  await page.setViewportSize({width:318, height:720});
  await gotoAndWait(page, "/");
  const jump = page.locator('.phone-chapters a[href="#how-it-works"]');
  const click = await jump.evaluateHandle(a => {
    const start = {};
    a.addEventListener("click", e => {
      start.beforePrompt = e.isTrusted && document.getElementById("jabbar-analytics-consent").hidden;
    }, {once:true});
    return start;
  });
  // 用模拟地区请求完成的时间作基准，避免叠加测试进程调度延迟。
  await page.evaluate(() => {
    const url = new URL("/api/consent-region", location.href);
    const start = performance.getEntriesByName(url.href).at(-1)?.responseEnd ?? performance.now();
    return new Promise(resolve => setTimeout(resolve, Math.max(0, start+1250-performance.now())));
  });
  await jump.tap();
  assert.equal(await click.evaluate(start => start.beforePrompt), true, "点击必须在首次提示展开之前");
  await click.dispose();
  await waitForAutomaticPanel(page, "首次章节跳转");
  await waitForStableTarget(page.locator("#how-it-works"), "首访提示后的合作流程");
  const result = await page.evaluate(() => {
    const top = document.querySelector(".site-nav").getBoundingClientRect().bottom;
    const section = document.querySelector("#how-it-works");
    return {
      reading:window.jabbarHomeReading(),
      current:document.querySelector(".phone-chapters a[aria-current]")?.hash,
      hit:section.contains(document.elementFromPoint(innerWidth/2, top+100))
    };
  });
  assert.deepEqual(result, {reading:"how-it-works", current:"#how-it-works", hit:true});
  assert.equal(await storedConsent(page), null);
  assert.equal(analyticsRequests.length, 0);
  await page.locator(".phone-quote").tap();
  await page.waitForURL(BASE_URL+"/inquiry/");
  assert.equal(await page.locator(".site-nav-mobile-return-home").getAttribute("href"), "../#how-it-works");
  await context.close();
}

// Decide later is persisted as a terminal state (30 days), does not load analytics,
// and can be reopened only from the in-page privacy-policy control.
{
  const { context, analyticsRequests } = await createMobileContext();
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");

  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, "first visit should not have a stored analytics choice");
  assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getState()), null, "first visit should remain undecided");
  assert.equal(analyticsRequests.length, 0, "analytics loaded before explicit consent");
  await showAutomaticPanelOnFirstScroll(page, "first visit");
  assert.equal(await page.locator("#jabbar-analytics-consent").getAttribute("aria-live"), "polite", "automatic consent panel is not announced politely");
  assert.equal(await page.locator(".jabbar-consent-privacy").getAttribute("href"), "/en/website-privacy-policy.html", "consent panel did not link to the current language policy");
  await assertNoFloatingSettings(page, "first visit");

  await page.evaluate(() => window.jabbarTrack("qa_before_consent", { source: "qa" }));
  assert.equal(await page.evaluate(() => (window.dataLayer || []).some((entry) => entry?.[1] === "qa_before_consent")), false, "pre-consent event entered dataLayer");

  await page.locator(".jabbar-consent-later").tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "decide-later action did not close the panel");
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_DEFER_KEY), "1", "decide-later action was not scoped to session defer");
  const laterRecord = await storedConsent(page);
  assert.equal(laterRecord?.state, "later", "decide-later action did not persist terminal state");
  assert.equal(laterRecord?.policy, POLICY_VERSION, "decide-later action stored the wrong policy version");
  assert.equal(typeof laterRecord?.at, "number", "decide-later action did not store a numeric timestamp");
  assert.equal(analyticsRequests.length, 0, "decide-later action loaded analytics");
  await assertNoFloatingSettings(page, "decide later");

  await gotoAndWait(page, "/en/calculator/");
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "session defer did not survive same-tab navigation");
  assert.equal(analyticsRequests.length, 0, "session-deferred navigation loaded analytics");

  await gotoAndWait(page, "/en/website-privacy-policy.html");
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "session-deferred privacy page reopened the panel automatically");
  const inPageControl = page.locator("[data-analytics-consent-open]");
  assert.equal(await inPageControl.count(), 1, "privacy policy must expose exactly one in-page analytics control");
  assert.equal(await inPageControl.isVisible(), true, "privacy-policy analytics control is hidden");
  assert.notEqual(await inPageControl.evaluate((element) => getComputedStyle(element).position), "fixed", "privacy-policy analytics control must not float");
  await inPageControl.tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), true, "privacy-policy control did not reopen analytics preferences");
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_DEFER_KEY), null, "privacy-policy control did not clear session defer");
  assert.equal(await page.evaluate(() => document.activeElement?.classList.contains("jabbar-consent-accept")), true, "explicit analytics control did not focus the primary choice");

  await page.evaluate(() => { document.cookie = "_ga=qa-cookie; path=/; SameSite=Lax"; });
  await page.locator(".jabbar-consent-reject").tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "rejection did not close the panel");
  assert.deepEqual(await storedConsent(page), { state: "denied", at: (await storedConsent(page)).at, policy: POLICY_VERSION }, "rejection was not stored as a versioned JSON record");
  assert.equal(analyticsRequests.length, 0, "rejection loaded analytics");
  assert.equal(await page.evaluate(() => document.cookie.includes("_ga=")), false, "rejection did not remove known analytics cookies");
  await assertNoFloatingSettings(page, "rejection");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.jabbarAnalyticsConsent));
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "stored rejection reopened the consent panel");
  assert.equal(analyticsRequests.length, 0, "stored rejection loaded analytics after navigation");
  await assertNoFloatingSettings(page, "stored rejection");
  await context.close();
}

// The automatic prompt must never interrupt inquiry typing. Once the user
// leaves the form, an already-triggered prompt may appear without creating a
// session defer record. Returning to the form temporarily hides it again.
{
  const { context, analyticsRequests } = await createMobileContext();
  const page = await context.newPage();
  await gotoAndWait(page, "/en/inquiry/");

  const productField = page.locator('.js-inquiry-form input[name="product"]');
  const contactField = page.locator('.js-inquiry-form input[name="contact"]');
  const outsideControl = page.locator("header .site-nav-mobile-return-home:visible");
  assert.equal(await outsideControl.count(), 1, "手机询价页须有一个可见、可聚焦的返回入口");
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "inquiry prompt appeared before the automatic trigger");
  await productField.focus();
  await productField.fill("QA sourcing request");
  await page.waitForTimeout(1950);
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "automatic prompt interrupted an active inquiry field");
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_DEFER_KEY), null, "inquiry focus was incorrectly stored as decide later");
  assert.equal(analyticsRequests.length, 0, "inquiry focus loaded analytics before consent");

  await outsideControl.focus();
  await waitForAutomaticPanel(page, "inquiry focusout recovery", 800);
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_DEFER_KEY), null, "inquiry focusout created a session defer record");
  assert.equal(await outsideControl.evaluate((element) => document.activeElement === element), true, "automatic inquiry recovery stole focus from the user");

  await contactField.focus();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "returning to the inquiry form did not hide the prompt");
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_DEFER_KEY), null, "temporary inquiry hide was stored as decide later");
  await outsideControl.focus();
  await waitForAutomaticPanel(page, "second inquiry focusout recovery", 800);

  await page.locator(".jabbar-consent-later").tap();
  assert.equal(await page.evaluate((key) => sessionStorage.getItem(key), SESSION_DEFER_KEY), "1", "explicit decide-later action was not scoped to session defer");
  assert.deepEqual(await storedConsent(page), { state: "later", at: (await storedConsent(page)).at, policy: POLICY_VERSION }, "explicit decide-later action was not persisted");
  await context.close();
}

// A real touch tap under a MicroMessenger user agent closes immediately and
// analytics requests start only after explicit consent.
{
  const { context, analyticsRequests } = await createMobileContext();
  const page = await context.newPage();
  await gotoAndWait(page, "/");

  await showAutomaticPanelOnFirstScroll(page, "MicroMessenger first visit");
  await page.evaluate(() => window.jabbarTrack("qa_before_consent_accept", { source: "qa" }));
  assert.equal(
    await page.evaluate(() => (window.dataLayer || []).some((entry) => entry?.[0] === "event" && entry?.[1] === "qa_before_consent_accept")),
    false,
    "pending event entered dataLayer before consent",
  );
  await page.locator(".jabbar-consent-accept").tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "MicroMessenger tap did not close the consent panel immediately");
  assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getState()), "granted", "MicroMessenger tap did not update in-memory consent");
  const mobileGrant = await storedConsent(page);
  assert.equal(mobileGrant?.state, "granted", "acceptance state was not stored");
  assert.equal(mobileGrant?.policy, POLICY_VERSION, "acceptance policy version was not stored");
  assert.equal(typeof mobileGrant?.at, "number", "acceptance timestamp was not stored");
  await assertNoFloatingSettings(page, "acceptance");
  await page.waitForFunction(() => document.querySelectorAll("#jabbar-google-analytics, #jabbar-microsoft-clarity").length === 2);
  await waitForAnalyticsRequests(analyticsRequests, "首次授权");
  assert(analyticsRequests.some((url) => url.includes("googletagmanager.com")), "Google Analytics did not load after consent");
  assert(analyticsRequests.some((url) => url.includes("clarity.ms")), "Microsoft Clarity did not load after consent");
  assert.equal(await page.evaluate(() => {
    const calls = (window.dataLayer || []).map((entry) => Array.from(entry));
    const consentDefault = calls.findIndex((entry) => entry[0] === "consent" && entry[1] === "default");
    const jsStart = calls.findIndex((entry) => entry[0] === "js");
    return consentDefault >= 0 && jsStart >= 0 && consentDefault < jsStart;
  }), true, "Consent Mode default was not recorded before gtag js");
  assert.equal(
    await page.evaluate(() => (window.dataLayer || []).filter((entry) => entry?.[0] === "event" && entry?.[1] === "qa_before_consent_accept").length),
    1,
    "pending event was not replayed exactly once after consent",
  );

  await page.evaluate(() => window.jabbarTrack("qa_after_consent", { source: "qa" }));
  assert.equal(
    await page.evaluate(() => (window.dataLayer || []).some((entry) => entry?.[0] === "event" && entry?.[1] === "qa_after_consent")),
    true,
    "post-consent event did not enter dataLayer",
  );
  await context.close();
}

// A pending event rejected on the same page must be cleared permanently. If the
// user explicitly reopens preferences and grants later, the rejected event must
// not be replayed.
{
  const { context } = await createMobileContext();
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  await page.evaluate(() => window.jabbarTrack("qa_rejected_pending", { source: "qa" }));
  await showAutomaticPanelOnFirstScroll(page, "pending rejection");
  await page.locator(".jabbar-consent-reject").tap();
  await page.evaluate(() => window.jabbarAnalyticsConsent.open());
  await page.locator(".jabbar-consent-accept").tap();
  await page.waitForFunction(() => document.querySelectorAll("#jabbar-google-analytics, #jabbar-microsoft-clarity").length === 2);
  assert.equal(
    await page.evaluate(() => (window.dataLayer || []).some((entry) => entry?.[0] === "event" && entry?.[1] === "qa_rejected_pending")),
    false,
    "rejected pending event was replayed after a later grant",
  );
  await context.close();
}

// Restricted WebViews can also reject persistence for decide-later. The action
// must still close the panel and remain effective for the current page.
{
  const { context, analyticsRequests } = await createMobileContext({ failLocalStorage: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await gotoAndWait(page, "/en/");
  await showAutomaticPanelOnFirstScroll(page, "restricted WebView decide later");
  await page.locator(".jabbar-consent-later").tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "localStorage failure kept decide-later panel open");
  assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getState()), "later", "localStorage failure prevented in-memory decide-later state");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, "localStorage failure unexpectedly persisted decide-later");
  assert.equal(analyticsRequests.length, 0, "localStorage failure loaded analytics after decide-later");
  assert.deepEqual(pageErrors, [], "localStorage failure caused a decide-later page exception");
  await context.close();
}

// Analytics endpoints may be blocked by an embedded browser or network policy;
// that failure must never keep the consent UI open or throw a page exception.
{
  const { context, analyticsRequests } = await createMobileContext({ abortAnalytics: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await gotoAndWait(page, "/en/");

  await showAutomaticPanelOnFirstScroll(page, "blocked analytics first visit");
  await page.locator(".jabbar-consent-accept").tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "blocked analytics request kept the consent panel open");
  assert.equal((await storedConsent(page))?.state, "granted", "blocked analytics request prevented consent storage");
  await page.waitForFunction(() => document.querySelectorAll("#jabbar-google-analytics, #jabbar-microsoft-clarity").length === 2);
  await waitForAnalyticsRequests(analyticsRequests, "模拟拦截失败");
  // 保留原本的异步脚本异常观察期，不能只等到请求刚刚发出。
  await page.waitForTimeout(100);
  assert(analyticsRequests.some((url) => url.includes("googletagmanager.com")), "blocked-network QA did not attempt Google Analytics");
  assert(analyticsRequests.some((url) => url.includes("clarity.ms")), "blocked-network QA did not attempt Microsoft Clarity");
  assert.deepEqual(pageErrors, [], "blocked analytics request caused a page exception");
  await assertNoFloatingSettings(page, "blocked analytics network");
  await context.close();
}

// Restricted WebViews can reject localStorage writes. The user's tap must still
// close the UI and grant consent for the current page without throwing.
{
  const { context, analyticsRequests } = await createMobileContext({ failLocalStorage: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await gotoAndWait(page, "/en/");

  await showAutomaticPanelOnFirstScroll(page, "restricted WebView first visit");
  await page.locator(".jabbar-consent-accept").tap();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "localStorage failure kept the consent panel open");
  assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getState()), "granted", "localStorage failure prevented in-memory consent");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, "localStorage failure simulation unexpectedly persisted consent");
  await page.waitForFunction(() => document.querySelectorAll("#jabbar-google-analytics, #jabbar-microsoft-clarity").length === 2);
  await waitForAnalyticsRequests(analyticsRequests, "禁用存储");
  assert(analyticsRequests.some((url) => url.includes("googletagmanager.com")), "localStorage failure prevented Google Analytics loading");
  assert(analyticsRequests.some((url) => url.includes("clarity.ms")), "localStorage failure prevented Microsoft Clarity loading");
  assert.deepEqual(pageErrors, [], "localStorage failure caused a page exception");
  await assertNoFloatingSettings(page, "localStorage failure");
  await context.close();
}

// Desktop uses an ordinary click rather than a touch tap. The first-visit
// panel must disappear immediately and must not be replaced by a floating
// settings control after navigation or refresh.
{
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const analyticsRequests = [];
  await context.route(ANALYTICS_REQUEST, async (route) => {
    analyticsRequests.push(route.request().url());
    await route.fulfill({ status: 204, body: "" });
  });
  const page = await context.newPage();
  const promptStart = Date.now();
  await gotoAndWait(page, "/en/");

  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "desktop panel appeared before the automatic delay");
  await waitForAutomaticPanel(page, "desktop timer first visit");
  const promptDelay = Date.now() - promptStart;
  assert(promptDelay >= 1400 && promptDelay <= 2800, `desktop automatic prompt delay escaped the expected window (${promptDelay}ms)`);
  await page.locator(".jabbar-consent-accept").click();
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "desktop consent click did not close the panel immediately");
  assert.equal((await storedConsent(page))?.state, "granted", "desktop consent was not stored");
  await assertNoFloatingSettings(page, "desktop acceptance");
  await page.waitForFunction(() => document.querySelectorAll("#jabbar-google-analytics, #jabbar-microsoft-clarity").length === 2);
  await waitForAnalyticsRequests(analyticsRequests, "桌面授权");
  assert.equal(analyticsRequests.length >= 2, true, "desktop consent did not start analytics after closing");

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => Boolean(window.jabbarAnalyticsConsent));
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "stored desktop consent reopened the panel");
  await assertNoFloatingSettings(page, "stored desktop acceptance");
  await context.close();
}

// Legacy string choices are accepted and migrated to the current JSON record.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(({ key }) => localStorage.setItem(key, "denied"), { key: STORAGE_KEY });
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "legacy denied choice was not accepted");
  const migrated = await storedConsent(page);
  assert.equal(migrated?.state, "denied", "legacy choice did not migrate to JSON");
  assert.equal(migrated?.policy, POLICY_VERSION, "legacy choice did not receive current policy version");
  await context.close();
}

// A stored choice older than 12 months expires and asks again.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(({ key, policy }) => {
    localStorage.setItem(key, JSON.stringify({ state: "denied", at: Date.now() - 366 * 24 * 60 * 60 * 1000, policy }));
  }, { key: STORAGE_KEY, policy: POLICY_VERSION });
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "expired choice reopened preferences before the automatic trigger");
  await showAutomaticPanelOnFirstScroll(page, "expired choice");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, "expired choice was not removed");
  await context.close();
}

// Decide-later records remain terminal for 30 days, then expire and ask again
// in a fresh session without relying on the session defer marker.
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(({ key, policy }) => {
    localStorage.setItem(key, JSON.stringify({ state: "later", at: Date.now() - 29 * 24 * 60 * 60 * 1000, policy }));
  }, { key: STORAGE_KEY, policy: POLICY_VERSION });
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  await page.mouse.wheel(0, 260);
  await page.waitForTimeout(1900);
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "29-day decide-later record reopened the automatic panel");
  assert.equal((await storedConsent(page))?.state, "later", "29-day decide-later record was removed early");
  await context.close();
}

{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addInitScript(({ key, policy }) => {
    localStorage.setItem(key, JSON.stringify({ state: "later", at: Date.now() - 31 * 24 * 60 * 60 * 1000, policy }));
  }, { key: STORAGE_KEY, policy: POLICY_VERSION });
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  await showAutomaticPanelOnFirstScroll(page, "expired decide-later record");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, "31-day decide-later record was not removed");
  await context.close();
}

// Outside the strict region group, analytics stays denied and the automatic
// panel is suppressed. The non-floating privacy-page control still lets a user
// make an explicit choice.
{
  const { context, analyticsRequests } = await createMobileContext({ regionPolicy: "quiet-denied" });
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  await page.waitForFunction(() => window.jabbarAnalyticsConsent.getRegionPolicy() === "quiet-denied"
    && window.jabbarAnalyticsConsent.getState() === "denied");
  await page.mouse.wheel(0, 260);
  await page.waitForTimeout(1900);
  assert.equal(await page.locator("#jabbar-analytics-consent").isVisible(), false, "quiet-denied region showed an automatic panel");
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY), null, "quiet-denied region stored an inferred choice");
  assert.equal(analyticsRequests.length, 0, "quiet-denied region loaded analytics without explicit consent");

  await gotoAndWait(page, "/en/website-privacy-policy.html");
  await page.locator("[data-analytics-consent-open]").tap();
  assert.equal(await page.locator(".jabbar-consent-accept").isEnabled(), true, "quiet-denied region disabled an explicit opt-in");
  await page.locator(".jabbar-consent-accept").tap();
  await page.waitForFunction(() => document.querySelectorAll("#jabbar-google-analytics, #jabbar-microsoft-clarity").length === 2);
  assert.equal((await storedConsent(page))?.state, "granted", "quiet-denied region did not store explicit consent");
  await waitForAnalyticsRequests(analyticsRequests, "默认拒绝后明确授权");
  assert.equal(analyticsRequests.length >= 2, true, "quiet-denied explicit consent did not load analytics");
  await context.close();
}

// Header-only and navigator-only Global Privacy Control each override a stored
// grant, prevent analytics and disable the allow action.
for (const gpcCase of [
  { label: "Sec-GPC", regionGpc: true, navigatorGpc: false },
  { label: "navigator GPC", regionGpc: false, navigatorGpc: true },
]) {
  const { context, analyticsRequests } = await createMobileContext({
    regionPolicy: "quiet-denied",
    regionGpc: gpcCase.regionGpc,
    navigatorGpc: gpcCase.navigatorGpc,
  });
  await context.addInitScript(({ key, policy }) => {
    localStorage.setItem(key, JSON.stringify({ state: "granted", at: Date.now(), policy }));
  }, { key: STORAGE_KEY, policy: POLICY_VERSION });
  const page = await context.newPage();
  await gotoAndWait(page, "/en/website-privacy-policy.html");
  await page.waitForFunction(() => window.jabbarAnalyticsConsent.isGlobalPrivacyControlActive());
  assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getState()), "denied", `${gpcCase.label} did not override a stored grant`);
  assert.equal(analyticsRequests.length, 0, `${gpcCase.label} allowed analytics to load`);
  await page.locator("[data-analytics-consent-open]").tap();
  assert.equal(await page.locator(".jabbar-consent-accept").isDisabled(), true, `${gpcCase.label} did not disable the allow action`);
  assert.match(await page.locator(".jabbar-consent-body").innerText(), /Global Privacy Control|GPC/, `${gpcCase.label} explanation is missing`);
  assert.equal(await page.locator(".jabbar-consent-reject").evaluate((element) => document.activeElement === element), true, `${gpcCase.label} panel did not focus the available reject action`);
  await context.close();
}

// Non-200, malformed and late endpoint results all fail closed to strict.
for (const failureCase of [
  { label: "non-200 endpoint", options: { regionStatus: 503 } },
  { label: "malformed endpoint", options: { regionBody: "{" } },
  { label: "timed-out endpoint", options: { regionPolicy: "quiet-denied", regionDelayMs: 1800 } },
]) {
  const { context, analyticsRequests } = await createMobileContext(failureCase.options);
  const page = await context.newPage();
  await gotoAndWait(page, "/en/");
  assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getRegionPolicy()), "strict", `${failureCase.label} did not fail closed`);
  await showAutomaticPanelOnFirstScroll(page, failureCase.label);
  if (failureCase.options.regionDelayMs) {
    await page.waitForTimeout(failureCase.options.regionDelayMs);
    assert.equal(await page.evaluate(() => window.jabbarAnalyticsConsent.getRegionPolicy()), "strict", "late response changed the settled strict policy");
  }
  assert.equal(analyticsRequests.length, 0, `${failureCase.label} loaded analytics`);
  await context.close();
}

// 从站内链接进入服务或客户评价，提示开关均不能改变正在阅读的段落位置。
for (const [width, height, path, target] of [[390,844,"/ar/","#reviews"],[1366,768,"/","#services"]]) {
  const { context, analyticsRequests } = await createMobileContext();
  const page = await context.newPage();
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await gotoAndWait(page, path + target);
  await page.evaluate(() => document.fonts.ready);
  const top = () => page.locator(target).evaluate(el => el.getBoundingClientRect().top);
  // 先固定阅读点，再单独触发提示；不叠加鼠标的默认滚动距离。
  await page.locator(target).evaluate(el => window.scrollBy({top:el.getBoundingClientRect().top - 150,behavior:"instant"}));
  const before = await top();
  assert(!(await page.locator("#jabbar-analytics-consent").isVisible()));
  await page.evaluate(() => window.dispatchEvent(new WheelEvent("wheel", { deltaY: 1 })));
  await waitForAutomaticPanel(page, target);
  assert(Math.abs(await top() - before) <= 2, target + "：提示展开时不得推走阅读位置");
  await page.keyboard.press("Escape");
  assert(!(await page.locator("#jabbar-analytics-consent").isVisible()));
  assert(Math.abs(await top() - before) <= 2, target + "：提示收起时不得推走阅读位置");
  assert.equal(analyticsRequests.length, 0);
  await context.close();
}

await browser.close();
console.log("Analytics consent browser QA passed: strict/quiet-denied geography, header and navigator GPC, non-200/malformed/late fail-closed endpoints, desktop click, MicroMessenger tap, pending-event replay/clear, 30-day later expiry, JSON migration, Consent Mode order, localized privacy control, blocked analytics, and localStorage failure.");
