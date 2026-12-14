import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, webkit } from "playwright";

// 所有成功回复都在当前浏览器内产生。即使对正式域名运行，也不会联系邮箱或询价接口。
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const cases = [
  [201, {}], [200, { duplicate: true }], [202, { status: "accepted" }], [201, { missing: true }]
];
const copyFeedback = {
  zh:["编号已复制","请手动复制上方编号。"], en:["Reference copied","Please copy the reference above manually."],
  es:["Referencia copiada","Copia manualmente la referencia de arriba."], ar:["تم نسخ الرقم","يرجى نسخ الرقم المرجعي أعلاه يدويًا."],
  fr:["Référence copiée","Copiez manuellement la référence ci-dessus."], pt:["Referência copiada","Copie manualmente a referência acima."],
  ru:["Номер скопирован","Скопируйте указанный выше номер вручную."], de:["Nummer kopiert","Bitte kopieren Sie die Nummer oben manuell."],
  it:["Riferimento copiato","Copia manualmente il riferimento qui sopra."], tr:["Referans kopyalandı","Yukarıdaki referansı elle kopyalayın."]
};

async function checkDelayedCopy(page, form, lang, id) {
  const copy = form.locator("[data-copy-reference]"), feedback = form.locator(".inquiry-status-actions small");
  const [copied, manual] = copyFeedback[lang];
  await page.evaluate(() => { window.pendingCopies = []; window.receiptCopy = null; });
  const finish = (index, allowed) => page.evaluate(([i, ok]) => window.pendingCopies[i](ok), [index, allowed]);
  await copy.click(); await copy.click();
  await finish(1, true); await finish(0, false);
  assert.equal(await feedback.textContent(), copied, lang + "：旧请求失败不得覆盖后来复制成功的提示");
  assert.equal(await page.evaluate(() => window.receiptCopy), id);
  await copy.click(); await copy.click();
  await finish(3, false); await finish(2, true);
  assert.equal(await feedback.textContent(), manual, lang + "：旧请求成功不得覆盖本次手动复制提示");
  assert.equal(await page.evaluate(() => getSelection().toString()), id, "这次拒绝仍应选中完整编号");

  await copy.click();
  const hint = form.locator("#inquiry-product-files");
  const selected = await hint.evaluate(el => {
    const range = document.createRange(); range.selectNodeContents(el);
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    return selection.toString();
  });
  assert(selected && selected !== id);
  await finish(4, false);
  assert.equal(await page.evaluate(() => getSelection().toString()), selected, lang + "：迟到的拒绝不能覆盖买家自己的选区");
  assert.equal(await feedback.textContent(), manual);

  await copy.click();
  const product = form.locator("[name=product]");
  await product.focus();
  await finish(5, false);
  assert(await product.evaluate(el => document.activeElement === el), lang + "：迟到的拒绝不能夺走新焦点");
  assert.notEqual(await page.evaluate(() => getSelection().toString()), id);
  assert.equal(await feedback.textContent(), manual);
  await page.evaluate(() => { delete window.pendingCopies; });
}

async function verify(browser, lang, width) {
  const context = await browser.newContext({
    viewport: { width, height: 850 }, isMobile: width < 600, hasTouch: width < 600,
    reducedMotion: "reduce", serviceWorkers: "block"
  });
  try {
    const writes = [], pageErrors = [];
    await context.route("**/*", route => {
      const req = route.request();
      if (!["GET", "HEAD"].includes(req.method())) {
        writes.push(req.method()); return route.abort();
      }
      return new URL(req.url()).origin === origin ? route.continue() : route.abort();
    });
    await context.addInitScript(() => {
      let callback;
      const issue = () => setTimeout(() => callback("local-test-token"), 0);
      window.turnstile = { render(_, opts) { callback = opts.callback; issue(); return "local"; }, reset: issue };
      window.receiptTestCalls = [];
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
        async writeText(text) {
          if (window.pendingCopies) {
            await new Promise((resolve, reject) => window.pendingCopies.push(ok => ok ? resolve() : reject(new Error("模拟延后拒绝"))));
          }
          if (window.receiptTestReply.status === 202) throw new Error("模拟剪贴板不可用");
          window.receiptCopy = text;
        }
      }});
      const native = window.fetch;
      window.fetch = function(input, options) {
        if (options?.method === "POST" && new URL(input, location.href).href === "https://inquiry-api.jabbarsourcing.com/inquiry") {
          const reply = window.receiptTestReply;
          window.receiptTestCalls.push(JSON.parse(options.body).submissionId);
          const respond = () => new Response(JSON.stringify(reply.body), { status: reply.status, headers: { "Content-Type": "application/json" } });
          if (reply.hold) return new Promise(resolve => {
            window.releaseReceipt = () => { delete window.releaseReceipt; resolve(respond()); };
          });
          return Promise.resolve(respond());
        }
        return native.apply(this, arguments);
      };
    });
    const page = await context.newPage();
    page.on("pageerror", err => pageErrors.push(err.message));
    page.setDefaultTimeout(12000);
    await page.goto(origin + (lang === "zh" ? "" : "/" + lang) + "/inquiry/", { waitUntil: "domcontentloaded" });
    const form = page.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
    await form.waitFor();
    for (const [i, [status, flags]] of cases.entries()) {
      const id = randomUUID();
      const body = flags.missing ? { ok: true } : { ok: true, requestId: id, ...flags };
      await page.evaluate(reply => { window.receiptTestReply = reply; }, { status, body });
      await form.locator("[name=product]").fill("Receipt fixture " + i);
      await form.locator("[name=contact]").fill("sample@example.invalid");
      await form.locator(".js-inquiry-direct").click();
      await page.waitForFunction(expected => window.receiptTestCalls.length === expected &&
        document.querySelector(".inquiry-status.is-success") && !document.querySelector("[name=product]").value, i + 1);
      const client = await page.evaluate(() => window.receiptTestCalls.at(-1));
      const label = form.locator(".inquiry-status-reference");
      const copy = form.locator("[data-copy-reference]");
      const photos = form.locator(".inquiry-receipt-photos");
      if (flags.missing) {
        assert.equal(await photos.count(), 0, "未取得服务器编号时不能显示补图入口");
        assert.equal(await label.count(), 0, "未收到编号时不能编造一个");
        assert.equal(await copy.count(), 0);
      } else {
        assert.notEqual(client, id);
        assert.equal(await photos.getAttribute("href"), "https://wa.me/8618658925544?text=" + id, "补图链接只能预填回执编号");
        assert.equal(await photos.getAttribute("target"), "_blank");
        assert.match(await photos.getAttribute("rel"), /noreferrer/);
        const number = label.locator("bdi");
        assert.equal(await number.textContent(), id);
        assert.equal(await number.getAttribute("dir"), "ltr");
        assert(!(await label.innerText()).includes(client));
        assert(await number.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const bounds = el.closest(".inquiry-status").getBoundingClientRect();
          return Array.from(range.getClientRects()).every(r => r.left >= Math.max(0, bounds.left) - 1 && r.right <= Math.min(innerWidth, bounds.right) + 1);
        }), lang + "：编号超出可见回执");
        await copy.click();
        const feedback = form.locator(".inquiry-status-actions small");
        await feedback.waitFor();
        assert((await feedback.innerText()).trim());
        if (status === 202) {
          assert.equal(await page.evaluate(() => getSelection().toString()), id, "剪贴板不可用时应仅选中完整编号");
        } else {
          assert.equal(await page.evaluate(() => window.receiptCopy), id, "只能复制编号，不夹带客户资料或方向符号");
        }
        if (i === 0) await checkDelayedCopy(page, form, lang, id);
        assert.equal(await page.evaluate(() => window.receiptTestCalls.length), i + 1);
      }
    }
    // 第一笔尚未返回时，客户已经开始在同一输入框填第二笔。原生失焦 change
    // 在指针按下和 click 之间到达；不能让它摘掉正要复制的回执按钮。
    for (const [i, status] of [201, 202].entries()) {
      const id = randomUUID(), product = form.locator("[name=product]");
      await page.evaluate(reply => { window.receiptCopy = null; window.receiptTestReply = reply; },
        { status, hold: true, body: { ok: true, requestId: id } });
      await product.fill("First receipt fixture");
      await form.locator("[name=contact]").fill("sample@example.invalid");
      await form.locator(".js-inquiry-direct").click();
      await page.waitForFunction(() => typeof window.releaseReceipt === "function");
      await product.fill("Unsent second fixture");
      await page.evaluate(() => window.releaseReceipt());
      await form.locator(".inquiry-status.is-success").waitFor();
      const number = form.locator(".inquiry-status-reference bdi");
      assert.equal(await number.textContent(), id);
      assert(await product.evaluate(el => document.activeElement === el), lang + "：慢回执不能抢走第二笔输入焦点");
      await form.locator("[data-copy-reference]").click();
      assert.equal(await number.count(), 1, lang + "：原生失焦不能在复制前移除第一笔回执");
      await page.waitForFunction(expected => document.querySelector(".inquiry-status-actions small")?.textContent === expected,
        copyFeedback[lang][i]);
      assert.equal(await page.evaluate(manual => manual ? getSelection().toString() : window.receiptCopy, status === 202), id);
      assert.equal(await product.inputValue(), "Unsent second fixture");
      assert.equal(await page.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1")).fields.product), "Unsent second fixture");
      await product.fill("Second fixture edited again");
      assert.equal(await number.count(), 0, lang + "：实质修改后应撤下上一笔回执");
      assert.equal(await page.evaluate(() => window.receiptTestCalls.length), cases.length + i + 1, "编辑或复制不能发送第二笔询价");
    }
    assert.deepEqual(writes, []);
    assert.deepEqual(pageErrors, []);
  } finally { await context.close(); }
}

await Promise.all([chromium, webkit].map(async engine => {
  const browser = await engine.launch();
  try {
    for (const width of [320, 1280]) {
      for (const lang of locales) await verify(browser, lang, width);
      console.log("%s %dpx：十语 × 六种回执及四种异步复制检查通过", engine.name(), width);
    }
  } finally { await browser.close(); }
}));
