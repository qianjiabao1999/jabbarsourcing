import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, webkit } from "playwright";

// 真实交互；只控制组件恢复计时，不改变浏览器的渲染帧、点击或滚动时序。
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
assert(["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname), "只在回环预览上运行");
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const businessCopy = {
  zh: ["暂时无法确认是否已收到询价", "安全验证已失效"], en: ["We couldn't confirm receipt", "The security check expired"],
  es: ["No pudimos confirmar la recepción", "La verificación de seguridad caducó"],
  ar: ["تعذّر تأكيد الاستلام", "انتهت صلاحية التحقق الأمني"],
  fr: ["Nous n’avons pas pu confirmer la réception", "La vérification de sécurité a expiré"],
  pt: ["Não foi possível confirmar o recebimento", "A verificação de segurança expirou"],
  ru: ["Не удалось подтвердить получение", "Срок проверки безопасности истёк"],
  de: ["Der Empfang konnte nicht bestätigt werden", "Die Sicherheitsprüfung ist abgelaufen"],
  it: ["Non è stato possibile confermare la ricezione", "La verifica di sicurezza è scaduta"],
  tr: ["Talebin alındığı doğrulanamadı", "Güvenlik kontrolünün süresi doldu"]
};
function fixture() {
  // 明确选择不跟踪；独立的同意管理测试负责横幅，此处只测验证重置与真实表单点击。
  Object.defineProperty(navigator, "globalPrivacyControl", { configurable: true, value: true });
  const f = window.recoveryFixture = { widgets: [], sent: 0, resets: 0 };
  const timers = new Map(), later = window.setTimeout.bind(window), cancel = window.clearTimeout.bind(window);
  window.setTimeout = (fn, ms, ...args) => {
    if (ms !== 8000 || typeof fn !== "function") return later(fn, ms, ...args);
    const run = () => { timers.delete(id); fn(...args); };
    const id = later(run, ms); timers.set(id, run); return id;
  };
  window.clearTimeout = id => { timers.delete(id); cancel(id); };
  f.reachDeadline = () => {
    for (const [id, run] of [...timers]) { cancel(id); run(); }
  };
  window.turnstile = {
    render(_, opts) { f.widgets.push(opts); return String(f.widgets.length); },
    remove() {},
    reset() {
      ++f.resets;
      if (f.broken) throw new Error("模拟验证组件重置异常");
      if (f.instant) f.widgets.at(-1).callback("fixture-fresh-sync-token");
    }
  };
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
    async writeText(text) { f.copied = text; }
  } });
  const native = window.fetch;
  window.fetch = async function(url, init) {
    if (init?.method === "POST" && new URL(url, location.href).href === "https://inquiry-api.jabbarsourcing.com/inquiry") {
      f.sent++;
      if (f.code === 0) throw new TypeError("本地模拟：未收到业务响应");
      return new Response(JSON.stringify(f.code === 422 ? { ok: false, error: "turnstile_invalid" } : { ok: true, requestId: f.id }), {
        status: f.code, headers: { "Content-Type": "application/json" }
      });
    }
    return native.apply(this, arguments);
  };
}

async function check(browser, width, lang, i) {
  const name = browser.browserType().name() + "/" + width + "/" + lang;
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: width < 600,
    hasTouch: width < 600, reducedMotion: "reduce", serviceWorkers: "block" });
  const writes = [], errors = [];
  try {
    await ctx.route("**/*", route => {
      const req = route.request();
      if (!["GET", "HEAD"].includes(req.method())) { writes.push(req.method()); return route.abort(); }
      return new URL(req.url()).origin === base ? route.continue() : route.abort();
    });
    await ctx.addInitScript(fixture);
    const p = await ctx.newPage();
    p.on("pageerror", e => errors.push(e.message));
    p.setDefaultTimeout(9000);
    await p.goto(base + (lang === "zh" ? "" : "/" + lang) + "/inquiry/", { waitUntil: "domcontentloaded" });
    const form = p.locator(".js-inquiry-form"), button = form.locator(".js-inquiry-direct");
    const retry = form.locator("button.inquiry-status-retry:not([data-copy-reference]):not([data-retry-submission]):visible");
    const alternate = form.locator("a.inquiry-status-whatsapp:visible");
    const product = form.locator("[name=product]"), contact = form.locator("[name=contact]");
    const status = form.locator(".inquiry-status");
    const issue = () => p.evaluate(() => window.recoveryFixture.widgets.at(-1).callback("fixture-" + crypto.randomUUID()));
    const calls = () => p.evaluate(() => window.recoveryFixture.sent);
    const deadline = () => p.evaluate(() => window.recoveryFixture.reachDeadline());
    await p.waitForFunction(() => window.recoveryFixture.widgets.length === 1);
    // 对照：初次加载超过八秒，有本地化操作且不会误提交。
    await deadline();
    assert.equal(await retry.count(), 1, name + " 首次验证等待没有恢复入口");
    const retryLabel = (await retry.innerText()).trim(), waLabel = (await alternate.innerText()).trim();
    assert(retryLabel && waLabel);
    await issue();
    assert(await button.isEnabled());

    let submitted = 0;
    async function send(code, broken, instant = false) {
      const id = randomUUID(), value = "Fixture product " + (submitted + 1);
      await p.evaluate(config => Object.assign(window.recoveryFixture, config), { code, broken, id, instant });
      await product.fill(value); await contact.fill("recovery@example.invalid");
      assert(await button.isEnabled());
      if (width < 600) await button.tap(); else await button.click();
      submitted++;
      await p.waitForFunction(n => window.recoveryFixture.sent === n && window.recoveryFixture.resets === n &&
        document.querySelector(".js-inquiry-direct").getAttribute("aria-busy") === "false", submitted, { polling: 20 }).catch(async e => {
        const state = await p.evaluate(() => {
          const f = window.recoveryFixture, b = document.querySelector(".js-inquiry-direct");
          return { sent: f.sent, resets: f.resets, disabled: b.disabled, busy: b.getAttribute("aria-busy"),
            focus: document.activeElement?.tagName, valid: !document.querySelector(".js-inquiry-form :invalid") };
        });
        throw new Error(name + " 第" + submitted + "笔模拟回复未完成：" + JSON.stringify(state), { cause: e });
      });
      assert.equal(await button.isEnabled(), instant, name + " 提交按钮的可用状态与新验证结果不符");
      return { id, value };
    }
    async function actions(value, allowAlternate = true) {
      assert.equal(await retry.count(), 1, name + " 验证恢复按钮缺失或重复");
      assert.equal((await retry.innerText()).trim(), retryLabel);
      assert.equal(await alternate.count(), Number(allowAlternate));
      if (allowAlternate) {
        assert.equal((await alternate.innerText()).trim(), waLabel);
        const u = new URL(await alternate.getAttribute("href"), base);
        assert.equal(u.hostname, "wa.me"); assert(u.searchParams.get("text").includes(value));
      }
      assert(await button.isDisabled()); assert.equal(await calls(), submitted);
    }
    async function rerender() {
      const count = await p.evaluate(() => window.recoveryFixture.widgets.length);
      await retry.click();
      await p.waitForFunction(n => window.recoveryFixture.widgets.length === n + 1, count);
      await p.evaluate(i => window.recoveryFixture.widgets[i - 1].callback("obsolete-token"), count);
      assert(await button.isDisabled(), name + " 旧一轮验证回调不应解锁");
      assert.equal(await calls(), submitted);
      await issue(); assert(await button.isEnabled()); assert.equal(await calls(), submitted);
    }

    // 每个语种的四个组合交叉覆盖 201/202、reset 抛错/静默，而非把场景绑定某种语言。
    const accepted = (i + Number(width < 600)) % 2 === 0;
    const brokenReset = (i + Number(browser.browserType().name() === "webkit")) % 2 === 0;
    const { id } = await send(accepted ? 202 : 201, brokenReset);
    await deadline();
    assert.equal(await status.locator("bdi").textContent(), id, name + " 恢复动作覆盖上一笔回执");
    await status.locator("[data-copy-reference]").click();
    assert.equal(await p.evaluate(() => window.recoveryFixture.copied), id);
    await product.fill("Next unsent fixture");
    await actions("Next unsent fixture");
    await rerender();

    const failed = await send(0, !brokenReset);
    assert(await status.evaluate(el => el.classList.contains("is-error")));
    // 核对独立的业务文案，不允许用通用的安全验证提示取代网络失败或验证码过期。
    const [errorText, rejectionText] = businessCopy[lang];
    assert((await status.innerText()).includes(errorText)); await deadline();
    assert((await status.innerText()).includes(errorText), name + " 失败原因被覆盖");
    assert.equal(await product.inputValue(), failed.value);
    await actions(failed.value, false);
    await issue();
    assert(await button.isEnabled(), name + " 迟到的有效 token 应恢复按钮");
    assert.equal(await retry.count(), 0); assert.equal(await alternate.count(), 0);
    assert.equal(await calls(), submitted);

    const rejected = await send(422, brokenReset);
    await actions(rejected.value);
    assert((await status.innerText()).includes(rejectionText)); await deadline();
    assert((await status.innerText()).includes(rejectionText), name + " 422 的业务说明被覆盖");
    await actions(rejected.value); await rerender();
    const manualResubmit = (await status.innerText()).trim();
    assert(manualResubmit && !manualResubmit.includes(rejectionText), name + " 验证恢复后仍需明确提示主动提交");
    assert.equal(await status.locator("bdi").count(), 0, name + " 仅完成验证不应产生询价编号");
    assert.equal(await calls(), 3);
    // 普通重置允许同步换发新验证。随后旧计时不能误弹出重试，更不能夺走本次回执。
    const normal = await send(201, false, true);
    await deadline();
    assert(await button.isEnabled()); assert.equal(await retry.count(), 0);
    assert.equal(await status.locator("bdi").textContent(), normal.id);
    assert.equal(await calls(), 4);
    // 验证可能在 422 的 reset 函数内部已经同步更新；此时不能继续给出「重试验证」。
    await send(422, false, true);
    assert(await button.isEnabled()); assert.equal(await retry.count(), 0);
    assert.equal(await alternate.count(), 0); assert.equal(await calls(), 5);
    assert.equal((await status.innerText()).trim(), manualResubmit, name + " 同步或迟到的有效验证应给出同一再次提交提示");
    assert.equal(await status.locator("bdi").count(), 0);
    await deadline();
    assert(await button.isEnabled()); assert.equal(await retry.count(), 0);
    assert.equal(await alternate.count(), 0); assert.equal(await calls(), 5);
    assert.deepEqual(writes, [], name); assert.deepEqual(errors, [], name);
  } finally { await ctx.close(); }
}

await Promise.all([chromium, webkit].map(async engine => {
  const browser = await engine.launch();
  try {
    for (const width of [390, 1280]) {
      for (const [i, lang] of locales.entries()) await check(browser, width, lang, i);
      console.log("%s %dpx：十语验证重置无回调/异常、慢恢复、回执与不重复发送通过", engine.name(), width);
    }
  } finally { await browser.close(); }
}));
