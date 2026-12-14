import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright";

const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const langs = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const pathFor = code => origin + (code === "zh" ? "" : "/" + code);
const first = "https://example.org/item?target=https://example.org/2";
const second = "https://www.example.com/b";

async function paste(locator, text) {
  await locator.evaluate((input, value) => {
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { getData: () => value } });
    input.dispatchEvent(paste);
  }, text);
}
async function fits(p, lang) {
  assert(await p.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1 &&
    Array.from(document.querySelectorAll(".inquiry-product-row input,.inquiry-product-row button,.order-analyzer__template > :is(button,select),.inquiry-receipt-photos"))
      .every(el => {
        const r = el.getBoundingClientRect();
        return r.left >= -1 && r.right <= innerWidth + 1 && r.height >= 43;
      })
  ), lang + "：清单或模板控件被截断或触控目标过小");
}

async function checkForm(p, lang, id) {
  await p.goto(pathFor(lang) + "/inquiry/");
  const form = p.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
  await form.waitFor();
  const field = name => form.locator("[name=" + name + "]");
  const add = form.locator(".inquiry-product-add");
  const rows = form.locator(".inquiry-product-row");
  const rowInput = (n, key) => rows.nth(n).locator("[data-item-field=" + key + "]");
  const send = form.locator(".js-inquiry-direct");
  await field("product").fill("Cup");
  await field("contact").fill("Buyer (buyer@example.com)");
  const fold = form.locator(".inquiry-reference-details");
  if (await fold.count()) await fold.locator("summary").click();
  await paste(field("referenceUrl"), first + "\nwww.example.com/b\nhttps://example.org/c");
  assert.equal(await field("referenceUrl").inputValue(), first);
  assert.equal(await rows.count(), 2);
  assert.equal(await rowInput(0,"referenceUrl").inputValue(), second);
  await field("quantity").fill("4 boxes");
  await rowInput(0,"product").fill("Bottle");
  await rowInput(0,"quantity").fill("36 pcs");
  await rows.last().locator("button").click();
  assert.equal(await rows.count(), 1);
  await p.reload();
  await form.waitFor();
  assert.equal(await field("quantity").inputValue(), "4 boxes");
  assert.equal(await rowInput(0,"quantity").inputValue(), "36 pcs");
  const next = langs[(langs.indexOf(lang) + 1) % langs.length];
  await p.goto(pathFor(next) + "/inquiry/");
  await form.waitFor();
  assert.equal(await rowInput(0,"product").inputValue(), "Bottle");
  assert.equal(await rowInput(0,"referenceUrl").inputValue(), second);
  await p.goto(pathFor(lang) + "/inquiry/");
  await form.waitFor();
  await add.click();
  await rowInput(1,"quantity").fill("2 kg");
  await send.click();
  assert.equal(await rowInput(1,"product").getAttribute("aria-invalid"), "true");
  await rowInput(1,"referenceUrl").fill("https://example.org/3 https://example.org/4");
  await send.click();
  assert.equal(await rowInput(1,"referenceUrl").getAttribute("aria-invalid"), "true");
  assert.equal(await p.evaluate(() => window.localRequests.length), 0);
  await rowInput(1,"referenceUrl").fill("");
  const links = Array.from({ length: 9 }, (_, i) => "https://example.org/" + (i + 3));
  await paste(rowInput(1,"referenceUrl"), links.join("\n"));
  assert.equal(await rows.count(), 2, "溢出不能静默截断并导入部分数据");
  assert.equal(await rowInput(1,"referenceUrl").inputValue(), "");
  await paste(rowInput(1,"referenceUrl"), links.slice(0,8).join("\n"));
  assert.equal(await rows.count(), 9);
  assert(await add.isDisabled());
  await fits(p, lang);
  await send.click();
  const supplement = form.locator(".inquiry-receipt-photos");
  await supplement.waitFor();
  const [request] = await p.evaluate(() => window.localRequests);
  assert.equal(await p.evaluate(() => window.localRequests.length), 1);
  assert.match(request.type, /profile=items-v1/);
  assert.equal(request.body.referenceUrl, first);
  assert.equal(request.body.quantity, "4 boxes");
  assert.equal(request.body.additionalProducts.length, 9);
  assert.deepEqual(request.body.additionalProducts[0], { product:"Bottle", quantity:"36 pcs", referenceUrl:second });
  assert.deepEqual(request.body.additionalProducts.map(x => x.referenceUrl), [second, ...links.slice(0,8)]);
  assert.equal(request.body.additionalProducts[1].quantity, "2 kg");
  assert.equal(await form.locator(".inquiry-status-reference bdi").textContent(), id);
  assert.equal(await supplement.getAttribute("href"), "https://wa.me/8618658925544?text=" + id);
  assert.equal(await rows.count(), 0);
  assert(await add.isEnabled());
  await fits(p, lang);
}

async function checkNumbers(p,lang) {
  await p.goto(pathFor(lang) + "/calculator/");
  const field = p.locator("#length");
  const form = p.locator("#cbm-calculator");
  const box = p.locator(".calculator-number-choice");
  for (const [k,v] of Object.entries({width:"40",height:"20",qty:"100",length:"12,5"})) await p.locator("#"+k).fill(v);
  assert.equal(await field.evaluate(e => e.form.cbmText(e)), "12.5");
  await field.fill("1,234");
  assert(!(await box.isHidden()));
  assert(await field.evaluate(e => !e.validity.valid && e.form.cbmText(e) === null));
  const next=langs[(langs.indexOf(lang)+1)%langs.length];
  await p.locator(".site-footer-language-select").selectOption(next);
  await p.waitForURL(pathFor(next) + "/calculator/");
  await box.waitFor();
  assert.equal(await field.inputValue(), "1,234");
  assert.deepEqual(await box.locator("button").allTextContents(), ["1.234","1234"]);
  await box.locator("button").first().click();
  assert.equal(await field.inputValue(), "1.234");
  assert(await box.isHidden());
  await field.fill("١٢٫٥");
  assert.equal(await field.evaluate(e=>e.form.cbmText(e)),"12.5");
  await field.fill("１２，５");
  assert.equal(await field.evaluate(e=>e.form.cbmText(e)),"12.5");
  assert(await form.evaluate(f=>f.checkValidity()));
}

async function checkTemplate(p, lang) {
  await p.goto(pathFor(lang) + "/calculator/");
  await p.locator('[data-calculator-mode="excel"]').click();
  if (await p.locator("[data-order-load]").count()) await p.locator("[data-order-load]").click();
  const template = p.locator(".order-analyzer__template");
  await template.waitFor();
  await fits(p, lang);
  for (const kind of ["carton","item"]) {
    await template.locator("select").selectOption(kind);
    const [download] = await Promise.all([p.waitForEvent("download"), template.locator("button").click()]);
    const name = "Jabbar-" + kind + "-" + lang + ".xlsx";
    assert.equal(download.suggestedFilename(), name);
    const wb = XLSX.read(await readFile(await download.path()), { type:"buffer" });
    const [title, guide] = wb.SheetNames;
    const sheet = wb.Sheets[title];
    const rows = XLSX.utils.sheet_to_json(sheet, { header:1 });
    assert.equal(rows.length, 1, "填写页不得含示例数据");
    const fields = XLSX.utils.sheet_to_json(wb.Sheets[guide], {header:1}).slice(1, rows[0].length + 1);
    assert.deepEqual(rows[0], fields.map(([field]) => field));
    XLSX.utils.sheet_add_aoa(sheet, [fields.map(([,v]) => Number(v) || v)], { origin:"A2" });
    await p.locator("[data-order-file]").setInputFiles({
      name, mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer:Buffer.from(XLSX.write(wb,{type:"base64",bookType:"xlsx"}), "base64")
    });
    await p.waitForFunction(n => window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.fileName === n &&
      document.querySelector("[data-order-analyzer]").getAttribute("aria-busy") === "false", name);
    const r = await p.evaluate(() => document.querySelector("[data-order-analyzer]").__jabbarOrderAnalyzer.payload.result);
    assert(!Object.values(r.pending).some(Boolean), JSON.stringify(r.pending));
    assert.equal(r.metrics.quantity,240);
    assert.equal(r.metrics.weight,kind === "carton" ? 120 : 108);
    assert(Math.abs(r.metrics.volume - (kind === "carton" ? 0.72 : 0.288)) < 0.000001);
    assert.deepEqual(r.metrics.amounts,[{currency:"USD",value:480}]);
  }
}

for (const [engine, width, height] of [[webkit,375,667],[chromium,1366,768]]) {
  const browser = await engine.launch();
  try {
    for (const lang of langs) {
      const context = await browser.newContext({
        viewport:{width,height}, isMobile:width < 600, hasTouch:width < 600, reducedMotion:"reduce",
        serviceWorkers:"block", acceptDownloads:true
      });
      const errors = [], id = randomUUID();
      try {
        await context.route("**/*", route => {
          const req = route.request();
          if (!["GET","HEAD"].includes(req.method())) {
            errors.push(req.method());
            return route.abort();
          }
          return new URL(req.url()).origin === origin ? route.continue() : route.abort();
        });
        // 请求不出浏览器；上面的路由同时拦截所有意外写入。
        await context.addInitScript(reference => {
          let callback;
          const issue = () => setTimeout(() => callback("local-form-test"),0);
          window.turnstile = { render(_, opts) { callback = opts.callback; issue(); return "local"; }, reset:issue };
          window.localRequests = [];
          const native = window.fetch;
          window.fetch = function (input, options) {
            if (options?.method === "POST" && new URL(input,location.href).href === "https://inquiry-api.jabbarsourcing.com/inquiry") {
              window.localRequests.push({ body:JSON.parse(options.body), type:options.headers["Content-Type"] });
              return Promise.resolve(new Response(JSON.stringify({ok:true, requestId:reference}),{
                status:201, headers:{ "Content-Type":"application/json" }
              }));
            }
            return native.apply(this, arguments);
          };
        }, id);
        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on("pageerror", err => errors.push(err.message));
        await checkForm(page, lang, id);
        await checkNumbers(page, lang);
        await checkTemplate(page, lang);
        assert.deepEqual(errors, []);
        console.log("%s %d %s：多商品草稿、十行提交、编号补图与两类本地 Excel 模板通过",engine.name(),width,lang);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
