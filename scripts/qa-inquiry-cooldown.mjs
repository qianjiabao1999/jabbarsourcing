import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium, webkit } from "playwright";

// 即使检查正式页面，也只允许同源静态 GET/HEAD；询价、验证码和所有响应都在隔离浏览器中模拟。
const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
assert(["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname) ||
  ["https://www.jabbarsourcing.com", "https://jabbarsourcing.com"].includes(base), "不支持的验收目标");
const langs = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const path = l => (l === "zh" ? "" : "/" + l) + "/inquiry/";
const invalidHeaders = [null, "0", "-1", "soon", "1.5", "Sat, 01 Jan 2000 00:00:00 GMT"];
const waitStorageItem = "jabbarInquiryWaitV1";
const labels = {zh:"请等待 {} 秒",en:"Wait {} s",es:"Espera {} s",ar:"انتظر {} ث",fr:"Patientez {} s",
  pt:"Aguarde {} s",ru:"Подождите {} с",de:"Bitte {} s warten",it:"Attendi {} s",tr:"{} sn bekleyin"};
const product = "QA sample fixture", contact = "cooldown@example.invalid";

function fixture() {
  Object.defineProperty(navigator, "globalPrivacyControl", { configurable:true, value:true });
  // 长窗口只在随后新页面快进墙钟，不动渲染、点击、验证码或应用计时器；短窗口完整走真实时间。
  const realNow = Date.now.bind(Date), offset = Number(sessionStorage.getItem("qaCooldownAdvance") || 0);
  Date.now = () => realNow() + offset;
  const f = window.cooldownFixture = {auto:true, issued:0, replies:0};
  let cb;
  f.issue = () => { f.issued++; cb("fixture-" + crypto.randomUUID()); };
  window.turnstile = {
    render(_, opts) { cb = opts.callback; setTimeout(f.issue, 0); return "fixture"; },
    reset() { if (f.auto) setTimeout(f.issue, 0); },
    remove() {}
  };
  const native = window.fetch;
  window.fetch = async function(url, init) {
    if (init?.method === "POST" && new URL(url, location.href).href === "https://inquiry-api.jabbarsourcing.com/inquiry") {
      const r = await window.cooldownReply(JSON.parse(init.body));
      const headers = new Headers({"Content-Type":"application/json"});
      if (r.header !== null) headers.set("Retry-After", r.header);
      f.replies++;
      return new Response(JSON.stringify(r.body), {status:r.code, headers});
    }
    return native.apply(this, arguments);
  };
}

async function verify(browser, width, lang, index) {
  const ctx = await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,
    reducedMotion:"reduce",serviceWorkers:"block"});
  const scope = [browser.browserType().name(),width,lang].join("/"), errors = [], writes = [], sent = [];
  let reply;
  try {
    await ctx.route("**/*", route => {
      const req = route.request();
      if (req.method() !== "GET" && req.method() !== "HEAD") { writes.push(req.method()); return route.abort(); }
      return new URL(req.url()).origin === base ? route.continue() : route.abort();
    });
    await ctx.addInitScript(fixture);
    await ctx.exposeBinding("cooldownReply", (_, data) => {
      sent.push({id:data.submissionId, token:data.turnstileToken, at:Date.now()});
      return reply;
    });
    const p = await ctx.newPage(); p.on("pageerror", e => errors.push(e.message));
    p.setDefaultTimeout(12000);
    const form = p.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]'), button = form.locator(".js-inquiry-direct");
    const item = form.locator('[name="product"]'), address = form.locator('[name="contact"]');
    const ready = () => p.waitForFunction(() => window.cooldownFixture.issued > 0 &&
      !!document.querySelector('.js-inquiry-form[data-direct-inquiry-ready="true"]'));
    const enabled = () => p.waitForFunction(() => !document.querySelector(".js-inquiry-direct").disabled);
    async function send(code, header, automatic = true) {
      const n = sent.length, before = await p.evaluate(auto => {
        window.cooldownFixture.auto = auto; return window.cooldownFixture.replies;
      }, automatic);
      reply = {code,header,body:code === 201 ? {ok:true,requestId:randomUUID()} :
        {ok:false,error:code === 409 ? "submission_in_progress" : "rate_limit_exceeded"}};
      assert(await button.isEnabled(), scope + "：买家明确重试前预期控件可用");
      if (width < 600) await button.tap(); else await button.click();
      await p.waitForFunction(prev => window.cooldownFixture.replies > prev &&
        document.querySelector(".js-inquiry-direct").getAttribute("aria-busy") === "false", before);
      assert.equal(sent.length,n+1, scope + "：一次操作只能产生一个模拟请求");
      return sent.at(-1);
    }
    async function blocked(label) {
      const n = sent.length;
      assert(await button.isDisabled(), scope + "：" + label + "不能提前解锁");
      await button.evaluate(el => el.click());
      await address.press("Enter");
      await form.evaluate(el => el.requestSubmit());
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(sent.length,n,scope + "：" + label + "按钮/回车/原生提交均不能发送");
    }
    async function labelAndRecord(locale, type, id) {
      const label = (await button.innerText()).trim();
      // 只替换数字，保留语种措辞及 RTL 中独立包裹数字的方向字符。
      const number = label.match(/\u2068(\p{Decimal_Number}+)\u2069/u);
      assert(number,scope+"：等待按钮必须显示可辨认的剩余秒数");
      assert.equal(label.replace(number[0],"{}"),labels[locale],scope+"：等待文案须跟随当前页面语种");
      if (locale === "ar") assert(/^[٠-٩]+$/.test(number[1]));
      const [record, durable] = await p.evaluate(item => [JSON.parse(sessionStorage.getItem(item)),localStorage.getItem(item)], waitStorageItem);
      assert.equal(durable,null); assert.equal(record.scope,type); assert(Number.isSafeInteger(record.until));
      assert.deepEqual(Object.keys(record).sort(), type === "form" ? ["scope","until"] : ["id","locale","scope","until"],
        scope+"：临时等待记录不得包含客户资料");
      if (id) { assert.equal(record.id,id); assert.equal(record.locale,locale); }
    }
    async function reloadWithAdvance(ms = 0) {
      await p.evaluate(delta => sessionStorage.setItem("qaCooldownAdvance",
        String(Number(sessionStorage.getItem("qaCooldownAdvance") || 0) + delta)), ms);
      await p.reload({waitUntil:"domcontentloaded"}); await ready();
    }

    await p.goto(base+path(lang),{waitUntil:"domcontentloaded"}); await ready(); await enabled();
    await item.fill(product); await address.fill(contact);
    const rate = await send(429, "60"); await blocked("429收到新验证码");
    await labelAndRecord(lang,"form");
    await item.fill(product+" B"); await blocked("429编辑业务");
    await reloadWithAdvance(20000); await blocked("429同语刷新");
    const other = langs[(index+1)%langs.length];
    await p.locator(".site-footer-language-select").selectOption(other);
    await p.waitForURL(url => url.pathname === path(other)); await ready();
    assert.equal(await item.inputValue(),product+" B"); assert.equal(await address.inputValue(),contact);
    await blocked("429同标签页换语");
    await labelAndRecord(other,"form");
    await reloadWithAdvance(41000); await enabled();
    assert.equal(sent.length,1,scope+"：刷新、换语及等待到期均不应自动重投");

    const pending = await send(409,"60"); assert.notEqual(rate.id,pending.id);
    await labelAndRecord(other,"request",pending.id);
    await item.dispatchEvent("change"); await blocked("409原值失焦");
    await reloadWithAdvance(); await blocked("409同笔刷新");
    assert.equal(await item.inputValue(),product+" B");
    if (index === 0 && width === 390) {
      // 暂时查看另一种语言不是撤销原提交；不在那一页发送、不改内容，返回仍应受原等待约束。
      await p.locator(".site-footer-language-select").selectOption(lang);
      await p.waitForURL(url => url.pathname === path(lang)); await ready(); await enabled();
      await p.locator(".site-footer-language-select").selectOption(other);
      await p.waitForURL(url => url.pathname === path(other)); await ready();
      await blocked("409暂时换语后返回"); await labelAndRecord(other,"request",pending.id);
    }
    await reloadWithAdvance(61000); await enabled();
    assert.equal(sent.length,2,scope+"：同笔刷新并等到截止后也不可自动发送");
    const same = await send(409,"60"); assert.equal(same.id,pending.id,scope+"：同语刷新不可改变未完成的原提交编号");
    await item.fill(product+" C"); await enabled();
    const short = await send(409,"1",false); assert.notEqual(short.id,pending.id,scope+"：改变业务内容应是新提交");
    await blocked("409短等待");
    // 探测真实期限之后的状态；没有验证码也不能因到期而解锁。
    await p.waitForTimeout(Math.max(0,short.at+1200-Date.now()));
    assert(await button.isDisabled()); assert.equal(sent.length,4);
    await p.evaluate(() => window.cooldownFixture.issue()); await enabled();

    const malformed = await send(index % 2 ? 409 : 429, invalidHeaders[index % invalidHeaders.length]);
    assert.equal(malformed.id,short.id,scope+"：同一笔到期重试应复用提交键");
    assert.notEqual(malformed.token,short.token);
    await enabled();
    const start = Date.now(), stamp = await p.evaluate(() => Date.now());
    const header = index % 2 ? "2" : new Date(stamp+3500).toUTCString();
    const clock = await send(429,header); await blocked("429真实短等待");
    const deadline = index % 2 ? clock.at+2000 : start+(Date.parse(header)-stamp);
    await enabled(); assert(Date.now() >= deadline-50,scope+"：真实等待不能提前结束");
    assert.equal(sent.length,6,scope+"：到期只能解锁，不能自动提交");
    const confirmed = await send(201,null); assert.equal(confirmed.id,clock.id);
    assert.equal(await form.locator(".inquiry-status-reference bdi").textContent(),reply.body.requestId);
    assert.deepEqual(writes,[],scope); assert.deepEqual(errors,[],scope);
  } finally { await ctx.close(); }
}

await Promise.all([chromium,webkit].map(async engine => {
  const browser = await engine.launch();
  try {
    for (const width of [390,1280]) {
      for (const [i,lang] of langs.entries()) await verify(browser,width,lang,i);
      console.log("%s %dpx：十语限流、同笔等待、换语/刷新、到期与手动重试通过",engine.name(),width);
    }
  } finally { await browser.close(); }
}));
