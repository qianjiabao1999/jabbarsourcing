import assert from "node:assert/strict";
import { activateStableTarget } from "./qa-stable-target.mjs";

// 调用方提供本地预览页、模拟验证器和阻止所有写请求的路由。
export async function checkInquiryLimits(page, base, path, scope) {
  await page.goto(base + path, {waitUntil:"domcontentloaded"});
  const product=page.locator('[name=product]'), note=page.locator('[name=note]');
  const more=page.locator(".inquiry-additional-details"), ref=page.locator(".inquiry-reference-details");
  const contact=page.locator('[name=contact]'), send=page.locator(".js-inquiry-direct"), wa=page.locator(".inquiry-status-whatsapp");
  const keep=()=>page.evaluate(()=>sessionStorage.setItem("qaKeepDraftOnce","yes"));
  const productDescription=(await product.getAttribute("aria-describedby")||"").split(/\s+/);
  assert(productDescription.includes("inquiry-product-files") && productDescription.includes("inquiry-product-counter"),scope+": 保留附件说明和独立计数描述");
  for (const v of ["contact@", "buyer@@example.invalid", "---", "123", "微信：", "Email:", "WhatsApp: +", "WhatsApp: 12", "N/A"]) {
    await contact.fill(v);
    await contact.blur();
    assert(await contact.evaluate(e => !e.validity.valid && e.getAttribute("aria-invalid")==="true"));
    assert(await page.locator("#inquiry-contact-error").isVisible(), scope + "：错误联系方式应有就地提示");
  }
  for (const v of ["wx_demo-88", "+44 7700 900123", "收件人@例子.公司", "buyer@example.invalid; 微信：buyer_zh", "Buyer (buyer@example.com)", "WhatsApp: +1 202 555 0124"]) {
    await contact.fill(v);
    assert(await contact.evaluate(e => e.validity.valid && !e.hasAttribute("aria-invalid")), scope + "：纠正后应能继续填写");
  }
  await contact.fill("qa@example.invalid");
  const longEmail="a".repeat(60)+"@"+"b".repeat(50)+"."+"c".repeat(50)+"."+"d".repeat(45)+".invalid";
  assert.equal(longEmail.length,216);
  for (const [field,limit,tail] of [[product,300,"-SKU-BLUE"],[contact,200,""],[note,1500,"-PACK-LAST"]]) {
    const name=await field.getAttribute("name"), error=page.locator("#inquiry-"+name+"-error");
    if(name==="note" && !await more.evaluate(d=>d.open))await more.locator("summary").click();
    const entered=name==="contact"?longEmail:"a".repeat(limit)+tail;
    await field.fill("");await field.focus();await page.keyboard.insertText(entered);
    assert.equal(await field.inputValue(),entered,scope+": 粘贴必须保留末尾");
    assert(await field.evaluate(e=>!e.validity.valid));
    assert(await error.isVisible(),scope+": 超限立即就地报错");
    await keep();await page.reload({waitUntil:"domcontentloaded"});
    await page.locator("[data-direct-inquiry-ready]").waitFor();
    assert.equal(await field.inputValue(),entered,scope+": 草稿不可截断");
    const digits=await field.evaluate(e=>{const f=n=>n.toLocaleString(document.documentElement.lang.startsWith("ar")?"ar-u-nu-arab":document.documentElement.lang,{useGrouping:false});return f(e.value.length)+" / "+f(Number(e.dataset.textLimit));});
    assert.equal(await page.locator("#"+await field.getAttribute("id")+"-counter").innerText(),digits);
    // 通过真实按钮触发原生校验。模拟验证成功，不会用真实令牌。
    await page.waitForFunction(()=>!document.querySelector(".js-inquiry-direct").disabled);
    if(name==="note")await more.locator("summary").click();
    await send.click();await page.waitForFunction(n=>document.activeElement.name===n,name);
    await page.evaluate(()=>window.qaSecurityFailure());
    assert.equal(await wa.getAttribute("href"),"#"+await field.getAttribute("id"));
    // 校验失败会滚到状态提示，收起备注也会改变链接位置。停稳后只点一次并确认真实命中。
    const step=scope+" / "+name+" 超限";
    if(name==="note"){
      await activateStableTarget(more.locator("summary"),step+" / 收起备注");
      assert.equal(await more.evaluate(d=>d.open),false,step+"：备注应已收起");
    }
    await activateStableTarget(wa,step+" / 返回修正");
    if(name==="note")assert.equal(await more.evaluate(d=>d.open),true,step+"：备注应重新展开");
    assert(await field.evaluate(e=>e===document.activeElement),step+"：修正入口应聚焦原字段");
    await field.fill("a".repeat(limit));assert(await field.evaluate(e=>e.validity.valid));
    const text=new URL(await wa.getAttribute("href")).searchParams.get("text");
    assert(text.includes("a".repeat(limit)) && !text.includes("secure form unavailable"),scope+": 正常草稿需为买家口吻");
    const counter=await page.locator("#"+await field.getAttribute("id")+"-counter").innerText();
    assert(!text.includes(counter),scope+": 控件字数不能混进买家的消息");
    if(!path.startsWith("/en/"))assert(!text.startsWith("Hello,") && !text.includes("\nInquiry page:"),scope+": 备用草稿须本地化");
    await field.fill(name==="contact"?"qa@example.invalid":"QA");await keep();await page.reload({waitUntil:"domcontentloaded"});
  }
  if(!await more.evaluate(d=>d.open))await more.locator("summary").click();
  for (const [name,limit] of [["market",120],["budget",120],["company",160]]) {
    const field=page.locator('[name="'+name+'"]');
    const error=page.locator("#inquiry-"+name+"-error");
    const text="a".repeat(limit)+"-END";
    await field.focus();await page.keyboard.insertText(text);
    assert.equal(await field.inputValue(),text,scope+": "+name+" 保留超出部分");
    assert(await error.isVisible());
    await field.fill("QA");
    assert(!await error.isVisible() && await field.evaluate(e=>e.validity.valid));
  }
  await more.locator("summary").click();
  await ref.locator("summary").click();
  await page.locator('[name=referenceUrl]').fill("https://example.invalid/p?sku=blue");
  await ref.locator("summary").click();await keep();await page.reload({waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>!!document.querySelector(".inquiry-reference-details"));
  assert(!await ref.evaluate(e=>e.open),scope+": 合规链接收起后刷新不应展开");
  assert.equal(await page.locator('[name=referenceUrl]').inputValue(),"https://example.invalid/p?sku=blue");
}
