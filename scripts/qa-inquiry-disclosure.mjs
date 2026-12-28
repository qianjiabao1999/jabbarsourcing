#!/usr/bin/env node

import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { checkInquiryLimits } from "./qa-inquiry-limits.mjs";
import { activateStableTarget } from "./qa-stable-target.mjs";

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const LOCAL_ORIGIN = new URL(BASE_URL).origin;
const PAGES = ["", "en/", "es/", "ar/", "fr/", "pt/", "ru/", "de/", "it/", "tr/"].map(prefix => "/" + prefix + "inquiry/");

async function checkRequiredLanguage(field, corrected, scope) {
  const name = await field.getAttribute("name");
  const feedback = field.page().locator("#inquiry-" + name + "-error");
  const blank = await field.evaluate(el => {
    const valid = el.checkValidity(); // 触发真实 invalid 事件，但不留下遮挡后续操作的系统弹窗。
    return {valid, missing:el.validity.valueMissing, message:el.validationMessage};
  });
  assert(!blank.valid && blank.missing, scope + "：" + name + " 仍须保留原生必填校验");
  const inline = await feedback.innerText();
  assert(inline.trim(), scope + "：" + name + " 缺少本页语言的行内错误提示");
  assert.equal(blank.message, inline, scope + "：" + name + " 的原生和行内错误必须使用同一文案");
  assert((await field.getAttribute("aria-describedby")).split(/\s+/).includes(await feedback.getAttribute("id")));
  await field.fill(corrected);
  assert(await field.evaluate(el => el.validity.valid && el.validationMessage === ""));
  assert.equal(await feedback.textContent(), "");
  assert.equal(await field.getAttribute("aria-invalid"), null);
  // 即使必填项有值，此处也不能清除其他业务规则设置的验证错误。
  const external = "QA external validation";
  const message = await field.evaluate((el, text) => {
    el.setCustomValidity(text);
    el.checkValidity();
    return el.validationMessage;
  }, external);
  assert.equal(message, external);
  assert.equal(await feedback.innerText(), external);
  await field.evaluate(el => { el.setCustomValidity(""); el.dispatchEvent(new Event("input", {bubbles:true})); });
  assert(await field.evaluate(el => el.validity.valid));
}

// 只测前端错误路径；任何真实询盘请求都阻断并计为失败。
async function verifyIn(engineName, engine) {
  const browser = await engine.launch({ headless: true });
  try {
    for (const width of [360, 1280]) {
      const context = await browser.newContext({ locale: "en-US", viewport: { width, height: 800 }, serviceWorkers: "block" });
      let inquiryRequests = 0;
      await context.addInitScript(() => {
        // 每个旧错误聚焦场景需要空表；草稿恢复在专用套件验收。
        if (!sessionStorage.getItem("qaKeepDraftOnce")) sessionStorage.removeItem("jabbarInquiryDraftV1");
        sessionStorage.removeItem("qaKeepDraftOnce");
        localStorage.setItem("jabbar.analyticsConsent.v1", "granted");
        window.turnstile = {
          render: (element, options) => {
            const button = document.querySelector(".js-inquiry-direct");
            window.qaWaitingLabel = button.textContent;
            window.qaWaitingGated = button.disabled && button.dataset.verificationState === "waiting";
            window.qaSecurityFailure = () => options["error-callback"]();
            setTimeout(() => options.callback("mock-disclosure-validation-only"), 0);
            return "mock-disclosure-widget";
          },
          reset: () => {}
        };
      });
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (route.request().method() !== "GET" && route.request().method() !== "HEAD") {
          inquiryRequests += 1;
          return route.abort();
        }
        if (url.origin === LOCAL_ORIGIN) return route.continue();
        return route.fulfill({ status: 200, contentType: "application/javascript", body: "" });
      });
      const page = await context.newPage();
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      for (const path of PAGES) {
        const scope = `${engineName} ${width}px ${path}`;
        const home = path.replace(/inquiry\/$/, "");
        await page.goto(BASE_URL + home, { waitUntil: "domcontentloaded" });
        await page.locator('header.site-nav a[href="inquiry/"]:visible').first().click();
        await page.waitForURL(BASE_URL + path);
        assert.equal(await page.locator(".js-inquiry-form").getAttribute("data-inquiry-source"), path);
        const details = page.locator(".inquiry-additional-details");
        const linkDetails = page.locator(".inquiry-reference-details");
        const submit = page.locator(".js-inquiry-direct");
        const quantity = page.locator('[name="quantity"]');
        assert.equal(await details.evaluate((node) => node.open), false, `${scope}: empty disclosure must start closed`);
        await checkRequiredLanguage(page.locator('[name="product"]'), "QA disclosure product", scope);
        await checkRequiredLanguage(page.locator('[name="contact"]'), "disclosure-check@example.invalid", scope);
        await page.evaluate(() => {
          document.querySelector('[name="quantity"]').setCustomValidity("QA quantity error");
          document.querySelector('[name="budget"]').setCustomValidity("QA later budget error");
        });
        await submit.click();
        await page.waitForFunction(() => document.activeElement?.getAttribute("name") === "quantity");
        assert.equal(await details.evaluate((node) => node.open), true, `${scope}: first hidden invalid field must open disclosure`);
        const focusPosition = await quantity.evaluate((field) => ({
          top: field.getBoundingClientRect().top,
          bottom: field.getBoundingClientRect().bottom,
          navBottom: document.querySelector(".site-nav").getBoundingClientRect().bottom,
          viewportHeight: innerHeight
        }));
        assert(focusPosition.top >= focusPosition.navBottom - 1, `${scope}: revealed error field is covered by sticky navigation`);
        assert(focusPosition.bottom <= focusPosition.viewportHeight + 1, `${scope}: revealed error field is below viewport`);
        assert.equal(inquiryRequests, 0, `${scope}: invalid form must never send a request`);

        if (width === 360) {
          // 平板窄分屏：实际表单比视口窄，检查标题、可选提示和计数是否跨栏。
          await page.setViewportSize({ width: 507, height: 834 });
          const labels = await details.evaluate(async node => {
            await document.fonts.ready;
            const fields = [...node.querySelectorAll(".inquiry-additional-fields > .field > span:first-child")]
              .filter(label => label.offsetWidth);
            return fields.map(label => {
              const box = label.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(label);
              return {
                name: label.parentElement.querySelector("[name]").name,
                top: Math.round(box.top),
                fits: [...range.getClientRects()].every(r => !r.width || (r.left >= box.left - 1 && r.right <= box.right + 1))
              };
            });
          });
          assert(labels.length >= 5 && new Set(labels.map(v => v.top)).size === labels.length, scope + "：507px 分屏展开选填项应为单列");
          assert.deepEqual(labels.filter(v => !v.fits), [], scope + "：分屏字段说明超出本栏");
          await page.setViewportSize({ width, height: 800 });
        }

        // 更早的必填字段无效时，后面的折叠字段不得抢焦点。
        // 独立载入，避免上一场景的浏览器原生校验气泡截获下一次点击。
        await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
        await page.locator('[name="contact"]').fill("disclosure-check@example.invalid");
        await page.evaluate(() => {
          document.querySelector('[name="quantity"]').setCustomValidity("QA quantity error");
          document.querySelector('[name="budget"]').setCustomValidity("QA later budget error");
        });
        await submit.click();
        await page.waitForFunction(() => document.activeElement?.getAttribute("name") === "product");
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "product", `${scope}: later invalid events stole focus`);
        assert.equal(inquiryRequests, 0, `${scope}: required-field failure must never send a request`);

        // 原有浏览器恢复入口只展示已恢复的内容，不主动改变焦点。
        await page.evaluate(() => {
          document.querySelector('[name="quantity"]').setCustomValidity("");
          document.querySelector('[name="budget"]').setCustomValidity("");
          document.querySelector('[name="company"]').value = "QA restored company";
          document.querySelector(".inquiry-additional-details").open = false;
          document.querySelector('[name="contact"]').focus();
          window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
        });
        assert.equal(await details.evaluate((node) => node.open), true, `${scope}: restored populated details must open`);
        assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("name")), "contact", `${scope}: restoration must not steal focus`);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 1), true, `${scope}: expanded details overflow`);
        if (width === 360) {
          await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
          const reference = page.locator('[name="referenceUrl"]');
          await page.locator('[name="product"]').fill("Local fixture");
          await page.locator('[name="contact"]').fill("local@example.invalid");
          const submitTop = () => submit.evaluate(el => el.getBoundingClientRect().top + window.scrollY);
          const oldTop = await submitTop();
          await linkDetails.locator("summary").click();
          assert(!(await details.evaluate(el => el.open)), scope + ": 添加链接不应展开其他六项");
          assert((await submitTop()) - oldTop < 320, scope + ": 单一链接与发图说明不应推出半屏");
          assert(await linkDetails.locator('.inquiry-attachment-note a[href="#contact"]').isVisible(), scope + ": 无需展开六项资料即可找到发图入口");
          await reference.fill("ftp://example.invalid/not-accepted");
          await reference.press("Tab");
          assert.equal(await reference.getAttribute("aria-invalid"), "true");
          assert.equal(await reference.getAttribute("aria-describedby"), "inquiry-reference-error inquiry-paste-hint");
          assert(await page.locator("#inquiry-paste-hint").isVisible(), scope + ": 多链接粘贴说明须与原错误提示同时关联");
          assert.equal(await page.locator("#inquiry-reference-error").textContent(), await reference.getAttribute("title"));
          // Tab 让下个控件平滑入屏。等真实单次点击命中、原生折叠完成后再核对提示。
          assert(await linkDetails.evaluate(el => el.open), scope + ": 收起前链接区域必须已打开");
          const summaryError = linkDetails.locator(".inquiry-reference-summary-error");
          assert.equal(await summaryError.textContent(), await reference.getAttribute("title"), scope + ": 收起前应已同步错误");
          await activateStableTarget(linkDetails.locator("summary"),scope+" / 收起无效产品链接");
          await page.locator("details.inquiry-reference-details:not([open])").waitFor({state:"attached",timeout:4000});
          await summaryError.waitFor({state:"visible",timeout:4000});
          assert.equal(await summaryError.textContent(), await reference.getAttribute("title"), scope + ": 收起后错误内容不变");
          assert(await linkDetails.locator(".inquiry-reference-summary-error").isVisible(), scope + ": 折叠时仍须提示链接有误");
          assert.equal(await reference.isVisible(), false, `${scope}: closed optional URL should be hidden`);
          await submit.click();
          await page.waitForFunction(() => document.activeElement?.name === "referenceUrl");
          assert.equal(await reference.isVisible(), true, `${scope}: invalid URL must reopen and focus`);
          assert.equal(await details.evaluate(el => el.open), false, scope + ": 链接错误只展开链接，不干扰采购详情");
          assert.equal(inquiryRequests, 0);
          // 改变断点时仍是同一个字段，保持值和焦点；回到手机后可继续编辑。
          await page.setViewportSize({ width: 1024, height: 800 });
          await page.waitForFunction(() => !document.querySelector('[name="referenceUrl"]').closest("details"));
          await details.evaluate((el) => { el.open = false; });
          await reference.focus();
          await page.setViewportSize({ width, height: 800 });
          await page.waitForFunction(() => document.activeElement?.name === "referenceUrl" && document.activeElement.closest("details[open]"));
          assert.equal(await reference.inputValue(), "ftp://example.invalid/not-accepted");
          assert.equal(await reference.count(), 1);
        }
        // 常见的复制地址缺协议：输入中不改写；完成编辑或按回车再补全。
        await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
        const reference = page.locator('[name="referenceUrl"]');
        if (width === 360) await linkDetails.locator("summary").click();
        const summaryLabel = details.locator("summary > span");
        const moreStatus = details.locator("summary > small");
        const emptyMoreStatus = await moreStatus.innerText();
        assert(await page.evaluate(() => window.qaWaitingGated), scope + ": 等待状态不可提交");
        assert.equal(await submit.innerText(), await submit.getAttribute("data-ready-label"));
        assert.notEqual(await page.evaluate(() => window.qaWaitingLabel), await submit.innerText());
        const bare = "www.alibaba.com/product-detail/tea-cup.html?options=blue%2Fred&lang=ar#details";
        const completed = "https://" + bare;
        // 这一项只验收补协议和折叠标题。Tab 会使下一控件平滑滚入视口，
        // 在此小段使用用户可选的减弱动画，避免在滚动途中点到移动的标题。
        if (width === 360) await page.emulateMedia({ reducedMotion: "reduce" });
        await reference.fill(bare);
        assert.equal(await reference.inputValue(), bare, `${scope}: typing must not move the caret by rewriting the URL`);
        if (width === 360) {
          // 折屏重排会移动原输入框；这不是买家完成编辑，不能补协议或把光标推到末尾。
          const at = bare.indexOf("tea-cup");
          const selection = () => reference.evaluate(el => [el.selectionStart, el.selectionEnd, el.selectionDirection]);
          await reference.evaluate((el, pos) => el.setSelectionRange(pos, pos), at);
          await page.setViewportSize({ width: 788, height: 800 });
          await page.waitForFunction(() => document.activeElement?.name === "referenceUrl" && !document.activeElement.closest("details"));
          assert.equal(await reference.inputValue(), bare, scope + ": 展开时保留未补协议的网址");
          assert.deepEqual((await selection()).slice(0, 2), [at, at], scope + ": 展开时保留光标");
          await page.keyboard.insertText("XX");
          assert.equal(await reference.inputValue(), bare.replace("tea-cup", "XXtea-cup"));
          await reference.evaluate((el, pos) => el.setSelectionRange(pos, pos + 2, "backward"), at);
          const selected = await selection();
          await page.setViewportSize({ width, height: 800 });
          await page.waitForFunction(() => document.activeElement?.name === "referenceUrl" && document.activeElement.closest("details[open]"));
          assert.deepEqual(await selection(), selected, scope + ": 折回时保留选区和选择方向");
          await page.keyboard.press("Backspace");
          assert.equal(await reference.inputValue(), bare, scope + ": 删除选区只移除刚插入的内容");
        }
        await reference.press("Tab");
        assert.equal(await reference.inputValue(), completed, `${scope}: committed www address should gain HTTPS`);
        assert.equal(await reference.evaluate(field => field.validity.valid), true);
        if (width === 360) {
          assert(await linkDetails.evaluate(el => el.open), scope + ": 收起前面板必须已打开");
          await linkDetails.locator("summary").click();
          await page.waitForSelector("details.inquiry-reference-details:not([open])", { state: "attached" });
          await page.waitForFunction(() => document.querySelector(".inquiry-reference-details summary").firstChild.nodeValue === document.querySelector(".inquiry-additional-summary > span").dataset.linkEditLabel);
          assert.equal(await linkDetails.locator("summary").innerText(), await summaryLabel.getAttribute("data-link-edit-label"));
          await linkDetails.locator("summary").click();
          await page.waitForSelector("details.inquiry-reference-details[open]", { state: "attached" });
          await page.emulateMedia({ reducedMotion: null });
        }
        await details.locator("summary").click();
        await page.waitForFunction(text => document.querySelector(".inquiry-additional-summary small").textContent === text, emptyMoreStatus);
        const editingHeader = await details.locator("summary").innerText();
        const editingHeight = (await details.locator("summary").boundingBox()).height;
        await quantity.fill("fixture-private-quantity");
        assert.equal(await details.locator("summary").innerText(), editingHeader, scope + ": 输入时不改写上方的折叠标题");
        assert.equal((await details.locator("summary").boundingBox()).height, editingHeight, scope + ": 首个可选字段输入时不应跳动");
        await page.locator('[name="company"]').fill("fixture-private-name");
        await details.locator("summary").click();
        const qtyText = number => page.evaluate(n => n.toLocaleString(document.documentElement.lang === "ar" ? "ar-u-nu-arab" : document.documentElement.lang, { useGrouping: false }), number);
        const twoFilled = (await summaryLabel.getAttribute("data-filled-count")).replace("{n}", await qtyText(2));
        await page.waitForFunction(text => document.querySelector(".inquiry-additional-summary small").textContent === text, twoFilled);
        assert.equal(await moreStatus.innerText(), twoFilled, scope + ": 折叠时只显示已填数");
        assert(!(await details.locator("summary").innerText()).includes("fixture-private"), scope + ": 标题不得暴露字段值");
        await details.locator("summary").click();
        await quantity.fill("");
        await page.locator('[name="company"]').fill("");
        await details.locator("summary").click();
        await page.waitForFunction(text => document.querySelector(".inquiry-additional-summary small").textContent === text, emptyMoreStatus);
        assert.equal(await moreStatus.innerText(), emptyMoreStatus);
        assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1")).fields.referenceUrl), completed);
        await page.evaluate(() => window.qaSecurityFailure());
        assert.equal(await submit.innerText(), await submit.getAttribute("data-unverified-label"));
        assert(await submit.isDisabled() && await page.locator(".inquiry-status-retry").isVisible(), scope + ": 验证失败应提供本地化重试");
        const summaryHref = await page.locator(".inquiry-status-whatsapp").getAttribute("href");
        assert(new URL(summaryHref).searchParams.get("text").includes(completed), `${scope}: fallback must preserve the complete normalized URL`);
        // 与 Worker 相同：不接收凭据和编码后超长链接，且不把无效内容交给 WhatsApp。
        await page.locator('[name="product"]').fill("QA cup");
        await page.locator('[name="contact"]').fill("demo@example.invalid");
        const longPath = "https://example.invalid/" + (path.startsWith("/ar/") ? "ع".repeat(81) : "样".repeat(60));
        const longAscii = "https://example.invalid/item?source=" + "a".repeat(477) + "&variant=blue";
        for (const value of ["https://fixture:example-only@example.invalid/product", longPath, longAscii]) {
          await reference.fill("");
          await reference.press("Home");
          await page.keyboard.insertText(value);
          if (value === longAscii) {
            assert.equal(await reference.getAttribute("aria-invalid"), "true", scope + ": 超长粘贴应立即提示");
            assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1")).fields.referenceUrl), value);
            await page.evaluate(() => {
              const key = "jabbarInquiryDraftV1";
              const saved = JSON.parse(sessionStorage.getItem(key));
              saved.savedAt = Date.now() - 29 * 60 * 1000;
              sessionStorage.setItem(key, JSON.stringify(saved));
              sessionStorage.setItem("qaKeepDraftOnce", "yes");
            });
            await page.reload({ waitUntil: "networkidle" });
            assert.equal(await reference.inputValue(), value, scope + ": 草稿恢复仍应保留原链接");
            if (width === 360) await linkDetails.locator("summary").click();
            await submit.click();
            await page.waitForFunction(() => document.activeElement?.name === "referenceUrl");
            assert.equal(inquiryRequests, 0);
            await page.evaluate(() => window.qaSecurityFailure());
          }
          await reference.press("Tab");
          assert.equal(await reference.inputValue(), value, scope + ": 原文需保留供修正");
          assert(await reference.evaluate(el => el.validity.customError && !!el.validationMessage), scope + ": 无效链接需要本地化提示");
          const href = await page.locator(".inquiry-status-whatsapp").getAttribute("href");
          if (value === longPath || value === longAscii) {
            assert.equal(href, "#inquiry-reference-url", scope + ": 超长链接应先修正，不得转发或静默漏发");
            const fixLink = page.locator(".inquiry-status-whatsapp");
            const step = scope + (value === longAscii ? " / 草稿超长链接" : " / 编码超长链接");
            if (width === 360) {
              // Tab 聚焦和验证失败都可能滚动页面。每个目标停稳后只点一次，并核对真实命中。
              await activateStableTarget(linkDetails.locator("summary"), step + " / 收起链接");
              assert.equal(await linkDetails.evaluate(el => el.open), false, step + "：点击后应已收起");
              await activateStableTarget(fixLink, step + " / 返回修正");
              assert.equal(await linkDetails.evaluate(el => el.open), true, step + "：应重新展开链接");
            } else {
              await fixLink.click();
            }
            assert.equal(await reference.evaluate(el => document.activeElement === el), true, step + "：修正入口应直接聚焦原链接");
            assert.equal(inquiryRequests, 0, step + "：修正链接不得发送询价");
            const used = Math.max(value.length, new URL(value).href.length);
            const ratio = (await qtyText(used)) + " / " + (await qtyText(500));
            assert((await page.locator("#inquiry-reference-error").innerText()).includes(ratio), scope + ": 超限实际编码计数 " + ratio);
          } else {
            const text = new URL(href).searchParams.get("text");
            assert(text.includes("QA cup") && !text.includes(value) && !text.includes("example-only"), scope + ": 无效链接不能进入备用消息");
          }
          assert(await page.locator(".inquiry-reference-omitted").isVisible(), scope + ": 买家须知备用消息不含该链接");
        }
        const exact = "https://example.invalid/" + "a".repeat(500 - "https://example.invalid/".length);
        for (const [raw, expected] of [[exact, exact], ["HTTPS://example.invalid/货品?规格=绿%2F白#图", "https://example.invalid/货品?规格=绿%2F白#图"], ["", ""]]) {
          await reference.fill(raw);
          await reference.press("Tab");
          assert.equal(await reference.inputValue(), expected, scope + ": 只调整协议大小写");
          assert(await reference.evaluate(el => el.validity.valid), scope + ": 修正后应立即恢复可用");
          assert.equal(await reference.getAttribute("aria-invalid"), null);
          assert.equal(await page.locator("#inquiry-reference-error").textContent(), "");
          assert(await page.locator(".inquiry-reference-omitted").isHidden(), scope + ": 已修正时不应提示链接缺失");
        }
        for (const untouched of ["http://www.example.invalid/item", "https://www.example.invalid/a?b=2", "tea cup", "buyer@example.invalid", "ftp://www.example.invalid/a", "//www.example.invalid/a", "www.example.invalid@other.invalid", "www.example.invalid:wrong", "www.example.invalid/" + "a".repeat(478)]) {
          await reference.fill(untouched);
          await reference.press("Tab");
          assert.equal(await reference.inputValue(), untouched, `${scope}: never reinterpret ambiguous, explicit or oversized address`);
          if (untouched.startsWith("www.example.invalid/") && untouched.length > 490) {
            const needed = new URL("https://" + untouched).href.length;
            assert((await reference.evaluate(el => el.validationMessage)).includes((await qtyText(needed)) + " / " + (await qtyText(500))), scope + ": 无协议时应计入补全的 https://");
          }
        }
        // 有效的直接提交只在本页观察原生 submit 事件；不调用任何接口。
        await page.goto(`${BASE_URL}${path}`, { waitUntil: "networkidle" });
        await page.locator('[name="product"]').fill("Local product");
        await page.locator('[name="contact"]').fill("local@example.invalid");
        if (width === 360) await linkDetails.locator("summary").click();
        await reference.fill(bare);
        await page.evaluate(() => {
          const form = document.querySelector(".js-inquiry-form");
          form.addEventListener("submit", event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            window.qaSubmittedReference = new FormData(form).get("referenceUrl");
          }, { capture: true, once: true });
        });
        await reference.press("Enter");
        await page.waitForFunction(value => window.qaSubmittedReference === value, completed);
        assert.equal(inquiryRequests, 0);
        if (width === 360) await checkInquiryLimits(page, BASE_URL, path, scope);
        console.log(`${scope}: PASS`);
      }
      assert.deepEqual(pageErrors, [], `${engineName} ${width}px: page errors`);
      await context.close();
    }
  } finally {
    await browser.close();
  }
}

// 浏览器独立运行；各自保留视口及十语的验证顺序，等双方关闭后再汇报失败。
const results = await Promise.allSettled([verifyIn("Chromium", chromium), verifyIn("WebKit", webkit)]);
const failures = results.filter(result => result.status === "rejected").map(result => result.reason);
if (failures.length) throw new AggregateError(failures, "询价交互验证未通过");
console.log("十语询价导航、输入、草稿、表单错误、链接边界和备用交互已通过：Chromium/WebKit × 360/1280px，全程无写请求。");
