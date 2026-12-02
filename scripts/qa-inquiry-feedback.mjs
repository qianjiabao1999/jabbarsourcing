// 浏览器真实填写和提交；由测试控制模拟回执及其下一绘制帧。
// 不允许发出任何写请求，包括真实的询价请求。
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const languages = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const endpoint = "https://inquiry-api.jabbarsourcing.com/inquiry";

function instrument(mockEndpoint) {
  let tokenCallback;
  const issueToken = () => setTimeout(() => tokenCallback("fixture-" + crypto.randomUUID()), 0);
  window.turnstile = {
    render(_, options) { tokenCallback = options.callback; issueToken(); return "fixture"; },
    reset: issueToken
  };
  const actualFetch = window.fetch;
  const fixture = window.feedbackFixture = { requests: [], events: [] };
  window.fetch = function (url, init) {
    if (init?.method === "POST" && new URL(url, location.href).href === mockEndpoint) {
      fixture.requests.push(JSON.parse(init.body));
      return new Promise(resolve => {
        fixture.reply = id => {
          fixture.hold = true;
          resolve(new Response(JSON.stringify({ ok: true, requestId: id }), {
            status: 201, headers: { "Content-Type": "application/json" }
          }));
          fixture.reply = null;
        };
      });
    }
    return actualFetch.apply(this, arguments);
  };
  // 只延后回执出现后的绘制；保留正常的取消语义，也不假设页面一定会排队一个回调。
  const held = new Map();
  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window);
  let sequence = 0;
  window.requestAnimationFrame = fn => {
    if (!fixture.hold || !document.querySelector(".inquiry-status.is-success")) return raf(fn);
    const id = --sequence;
    held.set(id, fn);
    return id;
  };
  window.cancelAnimationFrame = id => { if (!held.delete(id)) caf(id); };
  fixture.flush = () => new Promise(resolve => raf(time => {
    for (const [id, fn] of held) { held.delete(id); fn(time); }
    raf(() => resolve(fixture.events.splice(0)));
  }));
  for (const [prototype, method] of [[Element.prototype, "scrollIntoView"], [HTMLElement.prototype, "focus"]]) {
    const original = prototype[method];
    prototype[method] = function (...args) {
      if (this.matches(".inquiry-status")) fixture.events.push(method);
      return original.apply(this, args);
    };
  }
}

async function check(engine, width, lang, browser) {
  const scope = engine.name() + "/" + width + "/" + lang;
  const context = await browser.newContext({ viewport: { width, height: 680 }, isMobile: width < 600,
    hasTouch: width < 600, reducedMotion: "reduce", serviceWorkers: "block" });
  const writes = [], errors = [];
  try {
    await context.route("**/*", route => {
      const req = route.request();
      if (!["GET", "HEAD"].includes(req.method())) { writes.push(req.method()); return route.abort(); }
      return new URL(req.url()).origin === base ? route.continue() : route.abort();
    });
    await context.addInitScript(instrument, endpoint);
    const p = await context.newPage();
    p.on("pageerror", error => errors.push(error.message));
    p.setDefaultTimeout(10000);
    await p.goto(base + (lang === "zh" ? "" : "/" + lang) + "/inquiry/", { waitUntil: "domcontentloaded" });
    const form = p.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
    const product = form.locator("[name=product]"), contact = form.locator("[name=contact]");
    const button = form.locator(".js-inquiry-direct"), status = form.locator(".inquiry-status");
    const fill = async number => {
      await product.fill("QA " + number); await contact.fill("qa" + number + "@example.invalid");
    };
    const start = async number => {
      if (number === 2) {
        if (width < 600) await button.tap(); else await button.click();
      } else {
        await button.focus(); await button.press("Enter");
      }
      await p.waitForFunction(n => window.feedbackFixture.requests.length === n && !!window.feedbackFixture.reply, number);
      // 确保“正在发送”已经绘制，与稍后到达的终态回执区分开。
      await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await p.evaluate(() => { window.feedbackFixture.events.length = 0; });
    };
    const receive = async () => {
      const id = randomUUID();
      await p.evaluate(value => window.feedbackFixture.reply(value), id);
      // 使用定时轮询，不依赖暂停中的绘制帧。
      await p.waitForFunction(() => document.querySelector(".inquiry-status.is-success") &&
        !document.querySelector(".js-inquiry-direct").disabled, null, { polling: 8 });
      await p.evaluate(() => { window.feedbackFixture.hold = false; });
      assert.equal(await status.locator("bdi").textContent(), id, scope + " 只展示服务端回执编号");
    };
    const flush = () => p.evaluate(() => window.feedbackFixture.flush());

    // 普通提交仍可通知买家并将焦点交给真实回执；不能用一律禁用滚动来通过测试。
    await fill(1); await start(1); await receive();
    assert((await flush()).includes("scrollIntoView"), scope + " 正常回执未滚入视口");
    assert(await status.evaluate(el => el === document.activeElement), scope + " 正常回执未获得焦点");

    // 上次回执已清空；用户正在准备提交下一笔。旧帧不得滚到空回执或抢提交按钮焦点。
    await fill(2); await start(2); await receive(); await fill(3); await button.focus();
    assert.equal(await status.innerText(), "", scope + " 新一笔编辑应清除旧回执");
    assert.deepEqual(await flush(), [], scope + " 过期回执仍引起滚动或聚焦");
    assert(await button.evaluate(el => el === document.activeElement), scope + " 空回执夺走新提交焦点");

    // 还有一种不同顺序：上次请求未返回时就开始新编辑。回执要可读，但不干扰正在填写的草稿。
    await start(3); await fill(4); await product.focus();
    await product.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await receive();
    assert.deepEqual(await flush(), [], scope + " 在途回执改变了新输入所在视口或焦点");
    assert(await product.evaluate(el => el === document.activeElement), scope + " 新输入失去焦点");
    assert.equal(await product.inputValue(), "QA 4");
    assert.equal(await contact.inputValue(), "qa4@example.invalid");
    const saved = await p.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1")));
    assert.equal(saved.fields.product, "QA 4");
    assert.equal(saved.fields.contact, "qa4@example.invalid");
    const ids = await p.evaluate(() => window.feedbackFixture.requests.map(r => r.submissionId));
    assert.equal(ids.length, 3); assert.equal(new Set(ids).size, 3);
    assert.deepEqual(writes, [], scope); assert.deepEqual(errors, [], scope);
  } finally { await context.close(); }
}

await Promise.all([chromium, webkit].map(async engine => {
  const browser = await engine.launch();
  try {
    for (const width of [390, 1280]) {
      for (const lang of languages) await check(engine, width, lang, browser);
      console.log("%s %dpx：十语正常回执、连续询价、在途编辑均通过", engine.name(), width);
    }
  } finally { await browser.close(); }
}));
