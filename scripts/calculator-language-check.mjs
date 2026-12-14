import assert from "node:assert/strict";

export async function checkCalculatorLanguage(context, base) {
  const page = await context.newPage();
  const prefix = (locale) => locale === "zh" ? "" : locale + "/";
  const url = (locale) => base + "/" + prefix(locale) + "calculator/";
  const locales = ["zh","en","es","ar","fr","pt","ru","de","it","tr"];
  async function change(locale, footer) {
    if (footer) await page.locator(".site-footer-language-select").selectOption(locale);
    else {
      await page.locator(".site-nav-language > summary").click();
      await page.locator(`.site-nav-language a[href="/${prefix(locale)}calculator/"]`).click();
    }
    await page.waitForURL(url(locale));
    await page.waitForFunction(() => !document.getElementById("unit").disabled);
    assert.equal(await page.evaluate(() => sessionStorage.getItem("jabbarCalcLanguageV1")), null);
  }
  const results = page.locator(".calculator-results");
  try {
    await page.addInitScript(() => {
      // 模拟 WebKit 在加载阶段快速跳转：源文档可能没有可用的 pagehide。
      window.addEventListener("pagehide", e => {
        if (window.__qaNoCalculatorPagehide) e.stopImmediatePropagation();
      }, true);
    });
    await page.setViewportSize({ width:390, height:844 });
    await page.goto(url("zh"));
    await page.locator(".calculator-optional-summary").click();
    for (const [field,value] of Object.entries({ product:"Private fixture",note:"Private fixture",length:"50",width:"30",height:"15",qty:"3",weight:"2.5" })) await page.locator("#"+field).fill(value);
    // 晚于交接的监听器取消普通点击，并立即打开带 opener 的新标签。
    await page.locator(".site-nav-language > summary").click();
    await page.evaluate(() => window.addEventListener("click", function (e) {
      e.preventDefault();
      window.open(e.target.closest("a").href, "_blank");
    },{once:true}));
    const [child] = await Promise.all([page.waitForEvent("popup"),page.locator('.site-nav-language a[lang="en"]').click()]);
    try {
      await child.waitForURL(url("en"));
      await child.waitForFunction(()=>!document.getElementById("unit").disabled);
      assert(await child.evaluate(()=>Boolean(window.opener)),"必须模拟保留 opener 的新窗口");
      assert.equal(await child.locator("#length").inputValue(),"","新标签不得采用克隆的箱规");
      assert.equal(await child.locator("#qty").inputValue(),"1");
      await page.waitForFunction(()=>sessionStorage.getItem("jabbarCalcLanguageV1")===null);
      const laterPromise = page.waitForEvent("popup");
      await page.evaluate(href=>{window.open(href,"_blank");},url("en"));
      const later = await laterPromise;
      try {
        await later.waitForURL(url("en"));
        await later.waitForFunction(()=>!document.getElementById("unit").disabled);
        assert.equal(await later.locator("#length").inputValue(),"","稍后打开也不应携入数值");
      } finally {await later.close();}
      // 有 opener 不等于不能换语：新窗口自己的数值应在其内部交接。
      await child.locator("#length").fill("9");
      await child.locator(".site-nav-language > summary").click();
      await child.locator('.site-nav-language a[lang="fr"]').click();
      await child.waitForURL(url("fr"));
      await child.waitForFunction(()=>!document.getElementById("unit").disabled);
      assert.equal(await child.locator("#length").inputValue(),"9");
    } finally {await child.close();}
    const menu=page.locator(".site-nav-language");
    if (await menu.evaluate(d=>d.open)) await menu.locator("summary").click();
    await page.locator("#unit").selectOption("in");
    await page.locator("[data-unit-action=convert]").click();
    const dims = await page.locator("#length,#width,#height").evaluateAll(fs => fs.map(f=>f.value));
    for (let i=1; i<=locales.length; i++) {
      const locale=locales[i%locales.length];
      await page.evaluate(() => { window.__qaNoCalculatorPagehide = true; });
      await change(locale, i%2 === 0);
      assert.equal(await page.locator("#unit").inputValue(),"in");
      assert.deepEqual(await page.locator("[data-dimension-unit]").allTextContents(),["in","in","in"]);
      assert.deepEqual(await page.locator("#length,#width,#height").evaluateAll(fs => fs.map(f=>f.value)),dims);
      assert.equal(await page.locator("#qty").inputValue(),"3");
      assert.equal(await page.locator("#weight").inputValue(),"2.5");
      assert.equal(await page.locator("#product").inputValue(),"");
      assert.equal(await page.locator("#note").inputValue(),"");
      assert.equal(await results.getAttribute("data-result-state"),"ready");
      const [per,total] = await page.evaluate(() => [0.023,0.068].map(n=>n.toLocaleString(document.documentElement.lang,{minimumFractionDigits:3,maximumFractionDigits:3})+" m³"));
      assert.equal(await page.locator("[data-per-cbm]").innerText(),per); // 不能用舍入后的英寸计算。
      assert.equal(await page.locator("[data-total-cbm]").innerText(),total);
      assert(await page.locator(".calculator-inquiry-cta").isVisible());
    }
    await page.locator("#unit").selectOption("cm");
    await change("de",false);
    assert(await page.locator("[data-unit-action=keep]").isVisible(),"换语必须继续询问未确认的单位选择");
    assert.equal(await page.locator("[data-copy-result]").isDisabled(),true);
    await page.locator("[data-unit-action=convert]").click();
    assert.deepEqual(await page.locator("#length,#width,#height").evaluateAll(fs => fs.map(f=>f.value)),["50","30","15"]);
    await page.locator("#qty").fill("0.5");
    await page.locator("#cbm-calculator button[type=submit]").click();
    await change("ar",true);
    assert.equal(await page.locator("#qty").inputValue(),"0.5");
    assert.equal(await page.locator("#qty").getAttribute("aria-invalid"),"true");
    assert.equal(await results.getAttribute("data-result-state"),"invalid");
    assert(await page.locator(".calculator-inquiry-cta").isHidden());
    await page.locator("#qty").fill("25");
    assert.equal(await results.getAttribute("data-result-state"),"ready");
    await page.locator("#length").fill("1e308");
    await change("fr",false);
    assert.equal(await page.locator("#length").inputValue(),"1e308","越界场景仍可修改原值");
    assert.equal(await results.getAttribute("data-result-state"),"invalid");
    assert(await page.locator(".calculator-inquiry-cta").isHidden(),"换语不能让越界估算进入询价");
    await page.locator("#length").fill("50");
    await page.locator(".calculator-optional-summary").click();
    await page.locator("#weight").fill("");
    await page.locator("#weight").press("-");
    assert(await page.locator("#weight").evaluate(f=>f.type==="number" ? f.validity.badInput :
      f.value==="-" && f.form.cbmText(f)===null && f.validity.customError && !f.validity.valid),"该浏览器必须真实产生未完成的数字");
    await change("tr",false);
    assert.equal(await results.getAttribute("data-result-state"),"invalid");
    await page.reload();
    await page.waitForFunction(()=>!document.querySelector("#unit").disabled && document.querySelector("#weight").getAttribute("aria-invalid")==="true");
    assert(await page.locator(".calculator-inquiry-cta").isHidden(),"换语后重载不能把未完成的重量当有效留空");
    if (!await page.locator("#weight").isVisible()) await page.locator(".calculator-optional-summary").click();
    await page.locator("#weight").press("Backspace");
    assert.equal(await results.getAttribute("data-result-state"),"ready","可选重量允许明确留空");
    await page.goto(url("en"));
    assert.equal(await page.locator("#length").inputValue(),"","直接打开不得恢复上一语种或上次估算");
    assert.equal(await page.locator("#qty").inputValue(),"1");
    await page.evaluate(() => { sessionStorage.setItem("jabbarCalcLanguageV1", '{"from":"/en/calculator/","to":"/ar/calculator/","at":0,"values":[]}'); });
    await page.goto(url("ar"));
    assert.equal(await page.locator("#length").inputValue(),"","过期/畸形记录不应恢复");
    await page.locator("#length").fill("9");
    await page.evaluate(() => {
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function (key,value) {
        if (key==="jabbarCalcLanguageV1") throw new DOMException("不可用","QuotaExceededError");
        return write.call(this,key,value);
      };
    });
    await change("en",true);
    assert.equal(await page.locator("#length").inputValue(),"","禁用存储仍可换语，不凭空提供结果");
  } finally { await page.close(); }
}
