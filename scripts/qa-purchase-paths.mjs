import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { chromium, webkit } from "playwright";
import { activateStableTarget, waitForStableTarget } from "./qa-stable-target.mjs";

const XLSX = createRequire(import.meta.url)("../assets/vendor/xlsx.full.min.js");
const origin = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const langs = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const pathFor = code => origin + (code === "zh" ? "" : "/" + code);
const first = "https://example.org/item?target=https://example.org/2";
const second = "https://www.example.com/b";
const [studioLangs,...studioWords]=(await readFile(new URL("./store-planner/messages.tsv",import.meta.url),"utf8"))
  .trim().split("\n").map(line=>line.split("\t"));

async function checkStockReview(p,lang) {
  const t=Object.fromEntries(studioWords.map(row=>[row[0],row[studioLangs.indexOf(lang)]]));
  const wb=XLSX.utils.book_new();
  const page=XLSX.utils.aoa_to_sheet([
    ["Jabbar Sourcing  /  "+t.stockSummary],["QA"],[t.stockComment],
    [t.modelCode,t.stockGoods,t.stockRackCount,t.stockSample,t.stockOrder,t.stockNotes],
    ["USD","Money",1,12,{t:"n",z:'"$"0.00',v:10}],
    [{t:"e",v:23},"Error",1,30,50,{t:"e",v:7}],
    ["V","Saved",1,40,{t:"n",v:30,f:"E6*2"}],
    ["OK","Glass",1,50,12],
    ["-","计划采购量合计（件）",null,null,42],
    ["B","Boxes",1,20,{t:"n",z:'0"箱"',v:50}],
    ["P","Amount",1,30,{t:"n",z:'0.00" руб."',v:50}],
  ]);
  XLSX.utils.book_append_sheet(wb,page,"Goods");
  await p.goto(pathFor(lang)+"/calculator/");
  await p.click("[data-calculator-mode=excel]");
  if(await p.locator("[data-order-load]").count())await p.click("[data-order-load]");
  await p.setInputFiles("[data-order-file]",{name:"check.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer:Buffer.from(XLSX.write(wb,{type:"base64",cellStyles:true}),"base64")});
  const saved=p.locator("[data-stock-choice=saved]");
  await saved.waitFor();
  const issues=await p.locator(".stock-check").last().innerText();
  for(const v of ["A6","#REF!","F6","#DIV/0!","E5","$10.00","E7","30","E10","50箱","E11","50.00 руб."])assert(issues.includes(v),lang+" "+v+" "+issues);
  assert.doesNotMatch(issues,/undefined|\bE9\b/);
  assert(!await saved.isChecked());
  assert(!await p.locator("[data-order-items]").isVisible() || await p.locator("[data-order-items]").isDisabled());
  if(lang!=="zh")await saved.check();
  await p.check("[data-stock-choice=exclude]");
  await p.click("[data-order-apply]");await p.click("[data-order-items]");
  const lines=p.locator(".order-item-line:has(input:checked)");
  assert.equal(await lines.count(),lang==="zh"?1:2);
  assert.match(await lines.last().innerText(),/Glass/);
  if(lang!=="zh")assert.match(await lines.first().innerText(),/E7/);
  await fits(p,lang);
}

async function checkWorkbookDecisions(p,lang) {
  const t=Object.fromEntries(studioWords.map(row=>[row[0],row[studioLangs.indexOf(lang)]]));
  const workbook=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
    ["Jabbar Sourcing  /  "+t.stockSummary],["QA"],[t.stockComment],
    [t.modelCode,t.stockGoods,t.stockRackCount,t.stockSample,t.stockOrder,t.stockNotes,t.stockNotes],
    ["A","Cup",1,12,10,"Red","No logo"],["B","Bowl",1,30,50,"Blue","No print"]
  ]),"Goods");
  const buffer=Buffer.from(XLSX.write(workbook,{type:"base64"}),"base64");
  const file=(name,bytes=buffer)=>({name,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",buffer:bytes});
  await p.goto(pathFor(lang)+"/calculator/");
  await p.click("[data-calculator-mode=excel]");
  if(await p.locator("[data-order-load]").count())await p.click("[data-order-load]");
  const apply=p.locator("[data-order-apply]"), open=p.locator("[data-order-items]");
  const choose=p.locator("[data-stock-choice=memo]");
  const confirm=async n=>{
    await choose.nth(n).check();
    await apply.click();
  };
  const repacked=Buffer.from(XLSX.write(workbook,{type:"base64",compression:true,Props:{Author:"QA"}}),"base64");
  assert(!repacked.equals(buffer));
  await p.setInputFiles("[data-order-file]",[file("A.xlsx"),file("A-2.xlsx",langs.indexOf(lang)%2 ? repacked : buffer)]);
  await choose.first().waitFor();
  assert.equal(await choose.count(),3);
  assert.equal(await p.locator("[data-stock-choice=memo]:checked").count(),0);
  assert.match(await choose.first().locator("..").innerText(),/F.*Red/s);
  assert.match(await choose.nth(1).locator("..").innerText(),/G.*No logo/s);
  await confirm(1);
  await p.waitForSelector("[data-stock-choice=memo]:not(:checked):not(:disabled)");
  await confirm(2);
  const copies=p.locator("[data-copy-review] input");
  await p.waitForSelector("[data-copy-review] input:enabled");
  assert(!await copies.isChecked() && !await open.isVisible());
  assert(await p.locator("[data-order-export]").isDisabled());
  await copies.check();
  assert(await open.isVisible());
  await open.click();
  assert.equal(await p.locator(".order-item-line:has(input:checked)").count(),4);
  await copies.uncheck();
  assert(!await open.isVisible() && !await p.locator("[data-order-import]").count());
  await p.locator("[data-order-file-remove]").last().click();
  await open.click();
  assert.equal(await p.locator("[data-copy-review]").count(),0);
  assert.equal(await p.locator(".order-item-line:has(input:checked)").count(),2);
  await p.check("[data-stock-notes]");
  await p.click("[data-order-import]");
  await p.waitForSelector("[data-direct-inquiry-ready]");
  const note=await p.inputValue("[name=note]");
  assert.match(note,/No logo[\s\S]+No print/);
  assert.doesNotMatch(note,/Red|Blue/);
  assert.match(await p.inputValue("[name=quantity]"),/^10 \S/);
  await fits(p,lang);
  assert.equal(await p.evaluate(()=>window.localRequests.length),0);
}

async function checkFixtureBridge(p,lang) {
  const t=Object.fromEntries(studioWords.map(row=>[row[0],row[studioLangs.indexOf(lang)]]));
  const sections=[[1000,32],[1200,4],[800,1]];
  const title=lang==="ar"?t.hookWall:"Wall";
  const rows=[["Jabbar Sourcing  /  "+t.stockFixtures],["QA"],[t.stockComment],
    [t.modelCode,t.modelType,t.dimensions+" (mm)",t.plannedQty,t.stockReview,t.stockOrder,t.stockNotes],
    ...sections.map(([size,n])=>["CAD-MIXED-WALL",title,size+" × 375 × 2180",n,"",n]),
    ["—",t.reserveTill,"—",1,"",1],["RESERVED-CHECKOUT","Reserved","—",1,"",1],
    ["—","Total",null,null,null,37]];
  const wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet(rows),"Fixtures");
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([
    ["Jabbar Sourcing  /  "+t.stockSummary],["QA"],[t.stockComment],
    [t.modelCode,t.stockGoods,t.stockRackCount,t.stockSample,t.stockOrder,t.stockNotes],
    ["MUG","Mug",8,100,null,null]
  ]),"Goods");
  await p.goto(pathFor(lang)+"/calculator/");
  await p.click("[data-calculator-mode=excel]");
  if(await p.locator("[data-order-load]").count())await p.click("[data-order-load]");
  await p.setInputFiles("[data-order-file]",{name:"fixtures.xlsx",mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer:Buffer.from(XLSX.write(wb,{type:"base64",bookType:"xlsx"}),"base64")});
  await p.locator(".stock-sheets button").first().waitFor();
  await p.click("[data-order-apply]");await p.click("[data-order-items]");
  const selected=p.locator(".order-item-line:has(input:checked)");
  assert.equal(await selected.count(),3);
  const selection=p.locator(".order-item-primary .stock-selection");
  const counts=async()=>((await selection.locator(".order-item-count").innerText())
    .replace(/[٠-٩]/g,c=>String("٠١٢٣٤٥٦٧٨٩".indexOf(c))).match(/\d+/g)||[]).map(Number);
  assert.deepEqual(await counts(),[3,37,2],lang+"：导入前显示款数、同单位采购数和排除行数");
  const box=p.locator(".order-item-line input").first();
  await box.uncheck();
  assert.deepEqual(await counts(),[2,5,2],lang+"：取消勾选不应增加异常排除行数");
  await box.check();
  assert.deepEqual(await counts(),[3,37,2]);
  const filter=p.locator(".stock-selected-only");
  await filter.click();
  const focusedSize=()=>p.locator(".order-item-line:has(input:focus) .stock-dimensions").innerText();
  await selected.nth(1).locator("input").press("Space");
  assert.match(await focusedSize(),/^800/,lang+"：取消中间一款转到下一款");
  await p.keyboard.press("Space");
  assert.match(await focusedSize(),/^1000/,lang+"：取消末款转到上一款");
  await p.keyboard.press("Space");
  assert.equal(await filter.getAttribute("aria-pressed"),"false");
  assert.match(await focusedSize(),/^1000/,lang+"：取消唯一款时回原行");
  for (const control of (await p.locator(".order-item-line input").all()).slice(0,3)) await control.check();
  assert.deepEqual(await counts(),[3,37,2]);
  assert(!await selection.locator(".stock-excluded").isVisible());
  assert(!/F8|F9/.test(await p.locator(".order-item-picker > p").innerText()));
  await selection.locator("summary").click();
  assert.match(await selection.locator(".stock-excluded").innerText(),/F8, F9/);
  assert((await p.locator("body").innerText()).includes("F8, F9"),"必须提醒已排除的预留格");
  await selection.locator("summary").click();
  const unit=["节","fixtures","muebles","وحدة رفوف","meubles","móveis","секц.","Regale","scaffali","raf"][langs.indexOf(lang)];
  const expected=sections.map(([size,n])=>[title+" · "+(lang==="ar"?"W×D×H: ":"")+size+"×375×2180 mm · CAD-MIXED-WALL",n+" "+unit]);
  await p.evaluate(()=>document.fonts.ready);
  for(const [i,[name]] of expected.entries()){
    const parts=selected.nth(i).locator(".stock-name,.stock-measure,.stock-sku");
    assert.equal((await parts.allInnerTexts()).map(s=>s.replace(/\s+/g," ").trim()).join(" · "),name,lang+"：分行预览须完整还原原始名称、尺寸和货号");
    assert(await parts.evaluateAll(([title,size,sku])=>{
      const a=title.getBoundingClientRect(),b=size.getBoundingClientRect(),c=sku.getBoundingClientRect();
      const text=size.querySelector(".stock-dimensions").firstChild,range=document.createRange();
      range.setStart(text,text.data.indexOf("2180"));range.setEnd(text,text.data.length);
      return a.bottom<=b.top+1 && b.bottom<=c.top+1 && c.height>0 && size.scrollWidth<=size.clientWidth+1 &&
        sku.scrollWidth<=sku.clientWidth+1 && range.getClientRects().length===1;
    }),lang+"：名称、规格及货号分行，末轴与 mm 同行且无溢出");
  }
  await fits(p,lang);
  if(lang==="ar") {
    // 仅验证字符串无法发现阿语货架名把宽、高的屏幕位置对调。
    const positions=await selected.first().locator("span > bdi").first().evaluate(node=>{
      const text=node.firstChild,range=document.createRange();
      return ["1000","375","2180"].map(value=>{
        const offset=text.data.indexOf(value);
        range.setStart(text,offset);range.setEnd(text,offset+value.length);
        const r=range.getBoundingClientRect();
        return {x:r.x,y:r.y,w:r.width};
      });
    });
    assert(positions.every((r,i)=>r.w>0&&(!i||r.y>positions[i-1].y+1||
      (Math.abs(r.y-positions[i-1].y)<=1&&r.x>positions[i-1].x))),"阿语尺寸按宽深高显示");
  }
  await p.click("[data-order-import]");
  for(const step of ["进入询价","恢复草稿"]){
    await p.waitForSelector("[data-direct-inquiry-ready]");
    const fields=await p.locator("[name=product],[name=quantity],[data-item-field=product],[data-item-field=quantity]").evaluateAll(list=>list.map(el=>el.value));
    assert.deepEqual(fields,expected.flat(),lang+" "+step);
    if(step==="进入询价"){
      for (const [contact,valid] of [
        ["x",false],["qa@example.org/+1 202 555 0131",true],["sales/eu@example.org/ +1 202 555 0131",true],
        ["+12025550131/qa@example.org",true],["qa@example.org／+12025550131",true]
      ]) {
        await p.fill("[name=contact]",contact);
        assert.equal(await p.locator("[name=contact]").evaluate(el=>el.validity.valid),valid);
      }
      await p.reload();
    }
  }
  await p.click(".js-inquiry-direct");await p.waitForSelector(".inquiry-status.is-success");
  const [payload]=await p.evaluate(()=>window.localRequests.map(x=>x.body));
  assert.equal(payload.contact,"qa@example.org,+12025550131");
  assert.deepEqual([payload,...payload.additionalProducts].map(x=>[x.product,x.quantity]),expected,"模拟请求保留各款规格和数量");
}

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
  const undo = form.locator(".inquiry-item-undo");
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
  assert(await undo.isVisible(),lang+" 有内容的行可撤销删除");
  await p.reload();
  await form.waitFor();
  assert.equal(await undo.count(),0,lang+" 删除记录不跨刷新");
  assert.equal(await rows.count(),1);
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
  const alert = rows.nth(1).locator(".inquiry-paste-alert");
  assert(await alert.isVisible(), "超限错误必须在发起粘贴的商品中");
  await send.click();
  assert.equal(await p.evaluate(() => window.localRequests.length),0,"粘贴失败时不能直接发送原清单");
  assert.equal(await rows.count(), 2, "溢出不能静默截断并导入部分数据");
  assert.equal(await rowInput(1,"referenceUrl").inputValue(), "");
  await paste(rowInput(1,"referenceUrl"), links.slice(0,8).join("\n"));
  assert.equal(await rows.count(), 9);
  assert(await add.isDisabled());
  // 删去第一条追加行，插入空行填满上限。腾出空位后恢复，但不覆盖其他商品。
  const originalLabel = await rows.first().locator(".inquiry-item-label").innerText();
  await rows.first().locator(".inquiry-item-remove").click();
  assert.equal(await rows.count(),8);
  assert((await undo.innerText()).endsWith(" · "+originalLabel));
  assert(await undo.evaluate(b=>b.type==="button" && b.getBoundingClientRect().height>=43 && b.scrollWidth<=b.clientWidth+1));
  assert(!(await p.evaluate(()=>sessionStorage.getItem("jabbarInquiryDraftV1"))).includes("Bottle"),lang+" 删除内容不可留在草稿");
  await add.click();
  assert(await add.isDisabled());
  assert(await undo.isHidden(),lang+" 满额不可超限恢复");
  await rows.last().locator(".inquiry-item-remove").click();
  assert(await undo.isVisible());
  if (p.viewportSize().width<600) await undo.tap();
  else await undo.press("Enter");
  assert.equal(await rows.count(),9);
  assert(await rowInput(0,"product").evaluate(el=>document.activeElement===el && el.value==="Bottle"));
  assert.equal(await rowInput(0,"quantity").inputValue(),"36 pcs");
  assert.equal(await rowInput(0,"referenceUrl").inputValue(),second);
  assert.equal(await undo.count(),0);
  assert(await add.isDisabled());
  await fits(p, lang);
  // 点击发生在刚编辑完链接的失焦过程中，WebKit 不应吞掉第一次轻触。
  await rowInput(8,"referenceUrl").focus();
  const collapse = form.locator(".inquiry-items-collapse");
  if (p.viewportSize().width < 600) await collapse.tap();
  else await collapse.click();
  assert.equal(await form.locator(".inquiry-product-row[open]").count(),0);
  await collapse.click();
  assert.equal(await form.locator(".inquiry-product-row[open]").count(),9);
  // 九行重新展开会移动提交按钮。确认滚动停稳后只触发一次真实点击，并保持一次请求的断言。
  await activateStableTarget(send, lang + "：整单确认", p.viewportSize().width < 600);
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
  await p.reload();
  const previous = form.locator(".inquiry-last-receipt details");
  await previous.locator("summary").click();
  assert.equal(await previous.locator("a").getAttribute("href"), "https://wa.me/8618658925544?text=" + id);
  const history = await p.evaluate(() => JSON.parse(sessionStorage.getItem("jabbarLastReceiptV1")));
  assert.deepEqual(Object.keys(history).sort(),["at","id"]);
  await previous.locator("button").click();
  assert.equal(await p.evaluate(() => sessionStorage.getItem("jabbarLastReceiptV1")),null);
  await field("product").fill("Spoon");
  await field("contact").fill("buyer@example.com");
  await form.locator(".inquiry-additional-summary").click();
  await field("quantity").fill("1000 pcs");
  await add.click();
  await rowInput(0,"product").fill("Fork");
  await rowInput(0,"quantity").fill("400 pcs");
  await p.reload();
  await form.waitFor();
  assert.equal(await field("quantity").inputValue(),"");
  assert.equal(await form.locator("#inquiry-overall-quantity").inputValue(),"1000 pcs");
  await rowInput(0,"referenceUrl").fill("https://example.org/1 shop.example.com/2");
  await send.click();
  assert.equal(await p.evaluate(() => window.localRequests.length),0);
  await rowInput(0,"referenceUrl").fill("");
  await add.click();
  await rowInput(1,"product").fill("Do not send");
  await rows.last().locator(".inquiry-item-remove").click();
  assert(await undo.isVisible());
  await send.click();
  await supplement.waitFor();
  assert.equal(await undo.count(),0,lang+" 成功后不得撤销上一单删除");
  const [split] = await p.evaluate(() => window.localRequests);
  assert.equal(split.body.additionalProducts.length,1);
  assert.equal(split.body.overallQuantity,"1000 pcs");
  assert.equal(split.body.quantity,"");
  assert.equal(split.body.additionalProducts[0].quantity,"400 pcs");
}

async function checkEmptyRow(p,lang) {
  await p.goto(pathFor(lang)+"/inquiry/");
  const form = p.locator('.js-inquiry-form[data-direct-inquiry-ready="true"]');
  const field = name => form.locator("[name=" + name + "]");
  const add = form.locator(".inquiry-product-add");
  const rows = form.locator(".inquiry-product-row");
  // 先拆分再填首款数量，空白占位行不随草稿恢复，但首款数量不能因此变成整单总量。
  await form.waitFor();
  await field("product").fill("Example");
  await add.click();
  await field("quantity").fill("20");
  await p.reload();
  await form.waitFor();
  assert.equal(await rows.count(),0);
  await add.click();
  assert.equal(await field("quantity").inputValue(),"20");
  assert.equal(await form.locator("#inquiry-overall-quantity").inputValue(),"");
  // 失焦才出现的错误提示不能把“新增”挤出落点；一次轻触或左键只能新增一行。
  for (const [key,value] of [["quantity","44"],["referenceUrl","not-a-valid-link"]]) {
    const index=await rows.count()-1;
    const row=rows.nth(index);
    await row.locator("[data-item-field="+key+"]").fill(value);
    if(p.viewportSize().width<600) await add.tap();
    else await add.click();
    assert.equal(await rows.count(),index+2,lang+" 失焦校验后应一次新增成功");
    assert(await row.locator(".inquiry-list-error").isVisible());
    assert.equal(await row.locator("[data-item-field="+key+"]").inputValue(),value);
    assert(await rows.last().locator("[data-item-field=product]").evaluate(n=>document.activeElement===n));
  }
  // 清空第 2 款后，第 3 款在核对清单中排第二，但不能被改称第 2 款。
  await rows.first().locator("[data-item-field=quantity]").fill("");
  const third = rows.nth(1);
  const label = await third.locator(".inquiry-item-label").innerText();
  const review = p.locator(".inquiry-review");
  if (!await review.evaluate(el => el.open)) await review.locator("summary").first().click();
  const entries = review.locator("ol > li:not(.inquiry-review-total)");
  const edit = entries.last().locator(".inquiry-review-edit");
  for (const [key, value] of [["quantity","250"], ["referenceUrl",second]]) {
    await third.locator("[data-item-field=referenceUrl]").fill("");
    await third.locator("[data-item-field=quantity]").fill("");
    await third.locator("[data-item-field="+key+"]").fill(value);
    assert.equal(await entries.count(),2,lang+" 空白商品不应显示在核对清单中");
    assert.equal(await entries.last().locator(":scope > bdi").innerText(),label,lang+" 未命名商品应显示表单行号");
    assert((await edit.getAttribute("aria-label")).endsWith(" · "+label),lang+" 编辑按钮应朗读表单行号");
    if (key==="referenceUrl") assert.equal(await entries.last().locator(".inquiry-review-url > bdi").textContent(),second);
    await edit.click();
    assert(await third.locator("[data-item-field=product]").evaluate(el=>document.activeElement===el),lang+" 编辑应聚焦真实的第 3 款");
  }
  const undo = form.locator(".inquiry-item-undo");
  await rows.last().locator(".inquiry-item-remove").click();
  assert.equal(await undo.count(),0,lang+" 删除空白占位不产生撤销");
  await third.locator(".inquiry-item-remove").click();
  assert(await undo.isVisible());
  assert((await undo.innerText()).endsWith(label));
  const earlier=await rows.first().locator(".inquiry-item-label").innerText();
  await rows.first().locator(".inquiry-item-remove").click();
  assert((await undo.innerText()).endsWith(earlier),lang+" 删掉前面的空行后应提示实际恢复位置");
  await form.locator(".inquiry-draft-clear").click();
  await form.locator(".inquiry-clear-confirm").click();
  assert.equal(await undo.count(),0,lang+" 清空草稿后不恢复已删除商品");
}

async function checkSheetMemos(p,lang) {
  await p.goto(pathFor(lang)+"/inquiry/");
  const note=p.locator("[name=note]");
  async function decide(target, accept) {
    // 取消会聚焦留言并触发滚动。要求真实点击一次命中且确有对话框，避免未点击也被视为取消。
    let count=0;
    const answer=async dialog=>{
      count++;
      if(accept)await dialog.accept();
      else await dialog.dismiss();
    };
    p.on("dialog",answer);
    try { await activateStableTarget(target,lang+"：复核表格备注"); }
    finally { p.off("dialog",answer); }
    assert.equal(count,1);
  }
  const item=(product,quantity,memo)=>({product,quantity,referenceUrl:"",memo});
  async function incoming(items) {
    await p.evaluate(rows=>sessionStorage.setItem("jabbarCalcResult",JSON.stringify({
      kind:"excel-items-v1",savedAt:Date.now(),items:rows
    })),items);
    await p.reload();
    await p.waitForSelector("[data-direct-inquiry-ready]");
  }
  const personal="Buyer: keep my message\nTotal: for review";
  await incoming([item("MUG-A","100","Blue only"),item("BOX","20","Print logo\nTop side")]);
  await p.fill("[name=contact]","qa@example.invalid");
  const old=await note.inputValue();
  assert.equal(old,"MUG-A: Blue only\nBOX: Print logo\nTop side");
  await note.fill(personal+"\n"+old);
  const last=p.locator(".inquiry-product-row").last();
  if(!await last.evaluate(el=>el.open))await last.locator("summary").click();
  await last.locator(".inquiry-item-remove").click();
  assert.equal(await note.inputValue(),personal+"\nMUG-A: Blue only");
  await p.click(".inquiry-item-undo");
  assert.equal(await note.inputValue(),personal+"\n"+old);
  await p.fill("[name=product]","Plate: C");
  await last.locator("[data-item-field=product]").fill("Dish · $&");
  const renamed = personal+"\nPlate: C: Blue only\nDish · $&: Print logo\nTop side";
  assert.equal(await note.inputValue(),renamed,lang+"：改名不得覆盖手写行或误解析冒号和替换符");
  await p.reload();
  await p.waitForSelector("[data-direct-inquiry-ready]");
  assert.equal(await note.inputValue(),renamed);
  await incoming([item("MUG-A","90","Red only")]);
  assert.match(await p.innerText("[data-memo-preview]"),/Blue only/);
  const keep=p.locator("[data-keep-sheet-notes]");
  await keep.check();
  if(!await last.evaluate(el=>el.open))await last.locator("summary").click();
  await last.locator(".inquiry-item-remove").click();
  assert.equal(await p.locator("[data-memo-preview] li").count(),1);
  assert.doesNotMatch(await p.innerText("[data-memo-preview]"),/Dish|Print logo/);
  await p.click(".inquiry-item-undo");
  assert.equal(await p.locator("[data-memo-preview] li").count(),2);
  assert.equal(await note.inputValue(),renamed);
  assert(await keep.isChecked());
  await keep.uncheck();
  await p.click("[data-import-replace]");
  await p.reload();
  assert.equal(await note.inputValue(),personal+"\nMUG-A: Red only");
  assert.equal(await p.inputValue("[name=quantity]"),"90");
  assert.equal(await p.inputValue("[name=contact]"),"qa@example.invalid");
  const changed=personal+"\nMUG-A: Customer edit";
  await note.fill(changed);
  await p.fill("[name=product]","Cup");
  assert.equal(await note.inputValue(),changed);
  assert(await p.locator("[data-sheet-review]").isVisible());
  await p.fill("[name=product]","MUG-A");
  assert.equal(await p.locator("[data-sheet-review]").count(),0);
  await incoming([item("BAG","7","White")]);
  await decide(p.locator("[data-import-replace]"),false);
  assert.equal(await p.inputValue("[name=product]"),"MUG-A");
  assert.equal(await note.inputValue(),changed);
  await decide(p.locator("[data-import-replace]"),true);
  assert.equal(await note.inputValue(),changed+"\nBAG: White");
  await incoming([item("BAG","6",undefined)]);
  await p.click("[data-import-replace]");
  assert.equal(await note.inputValue(),changed);
  await incoming([item("A","1","Red"),item("B","2","Green\nMark cap")]);
  await p.click("[data-import-replace]");
  await incoming([item("C","3","Black")]);
  await p.click("[data-import-append]");
  const middle=p.locator(".inquiry-product-row").first();
  const merged=changed+"\nA: Red\nB: Green\nMark cap\nC: Black";
  assert.equal(await note.inputValue(),merged);
  if(!await middle.evaluate(el=>el.open))await middle.locator("summary").click();
  await middle.locator(".inquiry-item-remove").click();
  await p.click(".inquiry-item-undo");
  assert.equal(await note.inputValue(),merged,lang+"：撤销中间一款须恢复多行备注原位");
  await middle.locator("[data-item-field=quantity]").fill("");
  assert.equal(await note.inputValue(),merged,lang+"：只清空数量不应移除备注");
  await middle.locator("[data-item-field=product]").fill("");
  await p.reload();
  await p.waitForSelector("[data-direct-inquiry-ready]");
  assert.equal(await note.inputValue(),changed+"\nA: Red\nC: Black",lang+"：清空整款后留言不应残留");
  await incoming([item("D","4",undefined)]);
  await p.click("[data-import-replace]");
  assert.equal(await note.inputValue(),changed);
  await incoming([item("MUG","12","Old engraving"),item("BAG","2","Keep straps")]);
  await p.click("[data-import-replace]");
  await p.evaluate(()=>sessionStorage.setItem("jabbarCalcResult",JSON.stringify({
    savedAt:Date.now(),product:"Lamp",note:"Lamp: 1.80 m³"
  })));
  await p.reload();
  await p.click(".inquiry-estimate-use");
  assert.equal(await p.inputValue("[name=product]"),"Lamp");
  assert.equal(await note.inputValue(),changed+"\nBAG: Keep straps",lang+"：手算改首款时只移除首款旧表备注");
  await p.reload();
  assert.equal(await note.inputValue(),changed+"\nBAG: Keep straps");
  await incoming([item("Cup","10","Red\nBowl: Blue"),item("Bowl","2","Blue")]);
  await p.click("[data-import-replace]");
  const nested=changed+"\nCup: Red\nBowl: Blue\nBowl: Blue - written";
  await note.fill(nested);
  if(!await last.evaluate(el=>el.open))await last.locator("summary").click();
  await decide(last.locator(".inquiry-item-remove"),false);
  assert.equal(await last.count(),1,lang+"：不能把其他商品的嵌套备注当作已编辑的待删除行");
  assert.equal(await note.inputValue(),nested);
  await decide(last.locator(".inquiry-item-remove"),true);
  assert.equal(await last.count(),0);
  assert.equal(await note.inputValue(),nested,lang+"：保留有歧义的多行备注");
  assert.equal(await p.evaluate(()=>window.localRequests.length),0);
}

async function checkNoteScope(p,lang) {
  const at=code=>studioWords.find(row=>row[0]==="racksOnly")[studioLangs.indexOf(code)];
  const other=lang==="zh"?"ar":"zh";
  await p.goto(pathFor(lang)+"/calculator/");
  await p.evaluate(note=>{
    const plan={product:"QA fixtures",quantity:"3",note};
    const tokens={product:[plan.product],quantity:[plan.quantity],note:[["racksOnly"]]};
    sessionStorage.setItem("jabbarInquiryDraftV1",JSON.stringify({
      version:1,savedAt:Date.now(),storePlan:{...plan,tokens,count:3,picks:[]},
      fields:{...plan,note:note+"\nKeep me",contact:"qa@example.invalid"}
    }));
    sessionStorage.setItem("jabbarCalcResult",JSON.stringify({
      kind:"excel-items-v1",savedAt:Date.now(),
      items:[{product:"MUG-A",quantity:"250",memo:"Print logo",referenceUrl:""}]
    }));
  },at(lang));
  await p.goto(pathFor(lang)+"/inquiry/");
  const action=key=>p.click("[data-scope-action="+key+"]");
  const memo=p.locator("#inquiry-plan-memo");
  await p.click("[data-import-append]");
  assert.equal(await memo.inputValue(),"Keep me\nMUG-A: Print logo");
  await action("rackPark");
  assert.equal(await memo.inputValue(),"Keep me");
  await p.goto(pathFor(other)+"/inquiry/");
  await action("rackRestore");
  assert.equal(await memo.inputValue(),"Keep me\nMUG-A: Print logo");
  assert.equal(await p.inputValue("[name=note]"),at(other)+"\nKeep me\nMUG-A: Print logo");
  await action("rackSkip");
  assert.equal(await memo.inputValue(),"Keep me");
  await action("rackRestore");
  assert.equal(await memo.inputValue(),"Keep me\nMUG-A: Print logo");
  await action("rackSkip");
  await p.reload();
  assert.equal(await p.locator("[data-item-field=product]").count(),0);
  assert.equal(await p.inputValue("[name=note]"),at(other)+"\nKeep me");
  await p.click(".js-inquiry-direct");await p.waitForSelector(".inquiry-status.is-success");
  const [request]=await p.evaluate(()=>window.localRequests);
  assert.equal(request.body.note,at(other)+"\nKeep me");
  assert(!request.body.additionalProducts?.length);
  assert.doesNotMatch(JSON.stringify(request.body),/sheetNote|originPick|MUG-A|Print logo/i);
}

async function checkUndoPlan(p,lang) {
  // 本机模拟已调整过的 3D 选柜行，原柜号和模型来源不能由用户改过的商品名称推断。
  await p.clock.install();
  await p.evaluate(() => {
    const pick={key:"mug",product:"Mug · #1, #3",quantity:"18",racks:[1,3]};
    const basic={product:"QA plan",quantity:"3",note:"QA plan"};
    const tokens={product:[basic.product],quantity:[basic.quantity],note:[basic.note]};
    sessionStorage.setItem("jabbarInquiryDraftV1",JSON.stringify({
      version:1,savedAt:Date.now(),storePlan:{...basic,tokens,count:3,picks:[pick]},
      fields:{...basic,additionalProducts:[{product:"Edited",quantity:"22",referenceUrl:"https://example.org/1",originPick:pick}]}
    }));
  });
  await p.reload();
  const row=p.locator(".inquiry-product-row"), undo=p.locator(".inquiry-item-undo");
  await row.waitFor();
  if (!await row.evaluate(el=>el.open)) await row.locator("summary").click();
  await row.locator(".inquiry-item-remove").click();
  assert.equal(await row.count(),0);
  await undo.click();
  const restored=await p.evaluate(()=>JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1")).fields.additionalProducts[0]);
  assert.deepEqual([restored.product,restored.quantity,restored.referenceUrl],["Edited","22","https://example.org/1"]);
  assert.deepEqual([restored.originPick.key,restored.originPick.quantity,restored.originPick.racks],["mug","18",[1,3]],lang+" 保留 3D 来源");
  await row.locator(".inquiry-item-remove").click();
  assert(await undo.isVisible());
  await undo.focus();
  assert(await undo.locator(".undo-countdown").isVisible());
  await p.clock.fastForward(31000);
  assert(await p.locator(".inquiry-product-add").evaluate(el=>document.activeElement===el),lang+" 撤销过期后键盘焦点可继续添加");
  assert.equal(await undo.count(),0,lang+" 撤销时限到期后移除入口");
  assert.equal(await row.count(),0);
  assert.equal(await p.evaluate(()=>window.localRequests.length),0);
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

  const qty = p.locator("#qty");
  const result = p.locator(".calculator-results");
  const quote = result.locator(".calculator-inquiry-cta");
  await qty.fill("1.000");
  const savedQty = () => qty.evaluate(() => history.state?.jabbarQuickDimensionsV1?.values?.[3]);
  assert.equal(await savedQty(), "1.000", lang + "：立即刷新前应已保存待确认的箱数原文");
  await p.reload();
  await box.waitFor();
  for (const text of ["1.000","１，０００","+1.000"]) {
    if (text !== "1.000") await qty.fill(text);
    assert.deepEqual(await box.locator("button").allTextContents(), ["1","1000"], lang + "：箱数不能默认取 1 或 1000");
    assert(await quote.isHidden());
  }
  await box.locator("button").last().click();
  assert.equal(await qty.inputValue(), "1000");
  assert.equal(await savedQty(), "1000", lang + "：选择后应立即保存已确认的箱数");
  const volume = await p.locator("[data-total-cbm]").textContent();
  for (const text of ["1 000","١٬٠٠٠","1e3"]) {
    await qty.fill(text);
    assert.equal(await p.locator("[data-total-cbm]").textContent(), volume);
  }
  await qty.fill("2.0000000000000001");
  assert(await quote.isHidden(),lang + "：小数箱不能舍入成整数箱");
  await qty.fill("1.234");
  assert.deepEqual(await box.locator("button").allTextContents(), ["1234"]);
  await qty.fill("1000");
  await p.locator("#unit").selectOption("in");
  await p.reload();
  const notice = p.locator("[data-unit-retained]");
  await notice.waitFor();
  assert.equal(await notice.locator("bdi").textContent(),"cm");
  await qty.focus();
  const previousY = await qty.evaluate(el=>el.getBoundingClientRect().top + scrollY);
  await qty.fill("12");
  assert(await notice.isVisible(),lang + "：编辑时不要突然移除单位提示");
  assert(Math.abs(await qty.evaluate(el=>el.getBoundingClientRect().top + scrollY) - previousY) <= 1,
    lang + "：刷新后输入箱数不应导致表单跳动");
  await qty.fill("1000");
  assert.equal(await p.locator("#unit").inputValue(),"cm");
  assert.equal(await p.locator("[data-total-cbm]").textContent(),volume);
  await p.locator("#unit").selectOption("in");
  assert(await notice.isHidden());
  assert(await form.locator("button[type=submit]").isDisabled());
  assert(await p.locator("[data-copy-result]").isDisabled());
  assert(await quote.isHidden(),lang + "：待确认单位不能带入询价");
  await p.locator("[data-unit-action=convert]").click();
  assert.equal(await p.locator("#unit").inputValue(),"in");
  assert.equal(await p.locator("[data-total-cbm]").textContent(),volume);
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

async function checkItemBridge(p,lang) {
  const upload = async (count, price, links) => {
    if (await p.locator("[data-order-clear]").isVisible()) await p.locator("[data-order-clear]").click();
    const workbook = XLSX.utils.book_new();
    const rows = [["Product","SKU","Quantity (pcs)","Unit price (USD)","Product link"]];
    for (let i=1;i<=count;i++) rows.push(["Cup "+i,"X-"+i,12*i,price,links ? links[i-1] : "https://example.org/sku/"+i]);
    XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet(rows),"Order");
    const name = "items-"+count+".xlsx";
    await p.locator("[data-order-file]").setInputFiles({
      name,mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer:Buffer.from(XLSX.write(workbook,{type:"base64",bookType:"xlsx"}),"base64")
    });
    await p.waitForFunction(file=>window.JABBAR_ORDER_ANALYZER_QA?.lastResult?.fileName===file &&
      document.querySelector("[data-order-analyzer]").getAttribute("aria-busy")==="false",name);
  };
  const preview = p.locator("[data-order-items]");
  const action = p.locator("[data-order-import]");
  const checks = p.locator(".order-item-line input");
  await upload(2,{t:"n",v:0.1,z:"0%"});
  assert(await preview.isHidden() && await p.locator("[data-order-export]").isDisabled());
  assert(await p.locator("[data-order-plain]").isVisible());
  await upload(11,2);
  const table = p.locator(".order-analyzer__table-wrap");
  const hint = p.locator(".order-table-hint");
  const title = p.locator(".order-table-heading h4");
  const switcher = p.locator(".order-view-toggle");
  if (p.viewportSize().width < 768) {
    const first = table.locator("tbody tr").first();
    assert(await first.locator(".order-card-toggle").isVisible());
    await first.locator(".order-card-toggle").click();
    assert.equal(await first.locator(".order-card-url").textContent(),"https://example.org/sku/1");
    await first.locator(".order-card-toggle").click();
    await switcher.click();
    assert(await table.evaluate(el => el.classList.contains("is-full")));
  } else assert(await switcher.isHidden());
  const horizontal = await table.evaluate(el => el.scrollWidth > el.clientWidth + 1);
  assert.equal(await hint.isVisible(), horizontal, lang + "：只在宽表溢出时显示滚动提示");
  assert(await title.evaluate(el => el.textContent.includes("items-11.xlsx") && el.scrollWidth <= el.clientWidth + 1),
    lang + "：文件名必须在表格滚动区外完整显示");
  if (horizontal) {
    assert.equal(await table.getAttribute("aria-describedby"), await hint.getAttribute("id"));
    assert.equal(await table.getAttribute("tabindex"), "0", lang + "：宽表必须支持键盘操作");
    await table.press(lang === "ar" ? "ArrowLeft" : "ArrowRight");
    assert(await table.evaluate(el => Math.abs(el.scrollLeft) > 1), lang + "：方向键无法浏览宽表");
    await table.press(lang === "ar" ? "ArrowRight" : "ArrowLeft");
    assert(await table.evaluate(el => Math.abs(el.scrollLeft) <= 1), lang + "：方向键无法返回首列");
  }
  if (await switcher.isVisible()) {
    await switcher.click();
    assert(await table.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  const label = await preview.innerText();
  await preview.click();
  assert.equal(await preview.innerText(), await p.locator(".order-item-actions button").innerText(), lang + "：预览展开后应提示关闭");
  await preview.click();
  assert.equal(await preview.innerText(),label);
  await preview.click();
  assert.equal(await checks.count(),10);
  assert.equal(await action.getAttribute("href"),null,"不能默认提交前十款");
  await checks.nth(1).check();
  assert.equal(await p.locator("[data-order-import-end]").innerText(),await action.innerText(),lang+"：长页头尾按钮保持一致");
  await p.locator(".order-item-pages button").last().click();
  await checks.first().check();
  const countText = await action.innerText();
  assert.match(countText,/2|٢/);
  if (p.viewportSize().width < 600) {
    // 翻到最后一页再勾选时，应能直接点到两项操作。先检查原始落点，禁止靠自动滚动或强制点击过关。
    await waitForStableTarget(preview,lang+"：翻页后的预览位置");
    const blocked = await p.evaluate(() => {
      const top = document.querySelector(".site-nav").getBoundingClientRect().bottom;
      return ["[data-order-items]", "[data-order-import]"].filter(sel => {
        const el = document.querySelector(sel);
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
        return r.top < top || r.bottom > innerHeight || !hit || !el.contains(hit);
      });
    });
    assert.deepEqual(blocked,[],lang+"：翻页选品后，关闭预览与导入必须避开吸顶导航并可点击");
  }
  await preview.click();
  await preview.click();
  assert.equal(await checks.count(),1);
  assert(await checks.first().isChecked());
  assert.equal(await action.innerText(),countText);
  assert.equal(await p.locator("[data-order-import-end]").count(),0,lang+"：短页只保留一个导入按钮");
  await fits(p,lang);
  await action.click();
  await p.waitForURL(pathFor(lang)+"/inquiry/");
  const form = p.locator('[data-direct-inquiry-ready="true"]');
  await form.waitFor();
  assert.equal(await form.locator("[name=product]").inputValue(),"Cup 2 · SKU: X-2");
  assert.equal(await form.locator("[name=referenceUrl]").inputValue(),"https://example.org/sku/2");
  assert.match(await form.locator("[name=quantity]").inputValue(),/^24 \S/);
  assert.equal(await form.locator("[data-item-field=product]").inputValue(),"Cup 11 · SKU: X-11");
  assert.deepEqual(await form.locator(".inquiry-product-row input").evaluateAll(inputs=>inputs.map(x=>x.dataset.itemField)),["product","quantity","referenceUrl"]);
  assert.equal(await form.locator(".inquiry-estimate").count(),0);
  assert.equal(await p.evaluate(()=>window.localRequests.length),0);
  await form.locator(".inquiry-row-fields .item-product input").fill("Cup Eleven");
  await form.locator(".inquiry-product-row summary").click();
  assert((await form.locator(".inquiry-row-brief").innerText()).includes("Cup Eleven"));
  const review = p.locator(".inquiry-review");
  assert.equal(await review.count(),1);
  assert(await review.evaluate(el=>el.open && (innerWidth>=1024 ? el.closest(".inquiry-copy") : el.closest("form")) !== null));
  assert.match(await review.innerText(),/Cup Eleven/);
  const heading = review.locator(":scope > summary");
  await heading.click();
  assert.equal(await review.evaluate(el=>el.open),false);
  await heading.click();
  assert.equal(await review.locator("li").count(),2);
  await review.locator(".inquiry-review-url summary").first().click();
  assert.equal(await review.locator(".inquiry-review-url[open] > bdi").textContent(),"https://example.org/sku/2");
  await review.locator(".inquiry-review-edit").last().click();
  assert(await form.locator("[data-item-field=product]").evaluate(el=>document.activeElement===el));
  await form.locator("[name=contact]").fill("buyer@example.org");
  await p.reload();
  await form.waitFor();
  await form.locator(".js-inquiry-direct").click();
  await form.locator(".inquiry-status.is-success").waitFor();
  const [request] = await p.evaluate(()=>window.localRequests);
  assert.equal(request.body.estimate, undefined);
  assert.equal(request.body.overallQuantity, undefined);
  assert.equal(request.body.additionalProducts.length,1);
  assert.equal(request.body.additionalProducts[0].product,"Cup Eleven");
  assert.match(request.body.additionalProducts[0].quantity,/^132 \S/);
  assert.equal(request.body.additionalProducts[0].referenceUrl,"https://example.org/sku/11");

  await p.goto(pathFor(lang)+"/calculator/");
  await p.locator('[data-calculator-mode="excel"]').click();
  if (await p.locator("[data-order-load]").count()) await p.locator("[data-order-load]").click();
  await p.locator("[data-order-file]").waitFor({state:"attached"});
  const one = "https://example.org/1";
  const links = [first,one+","+second,one+"；www.example.com/b",one+second,one+"/./".repeat(170),
    "www.example.com/b","HTTPS://example.org/2",one+"%20shop.example.com"];
  await upload(links.length,2,links);
  await preview.click();
  assert.deepEqual(await checks.evaluateAll(nodes=>nodes.map(n=>n.checked && !n.disabled)),
    [true,false,false,false,false,true,true,false],lang+"：只可勾选询价页能接收的链接");
  assert.equal(await p.locator(".order-item-line .order-item-error").count(),5);
  await action.click();
  await p.waitForURL(pathFor(lang)+"/inquiry/");
  await form.waitFor();
  assert.equal(await form.locator("[name=referenceUrl]").inputValue(),first);
  assert.deepEqual(await form.locator("[data-item-field=referenceUrl]").evaluateAll(nodes=>nodes.map(n=>n.value)),
    [second,"https://example.org/2"],lang+"：单行链接问题不能让有效商品整批丢失");
  assert.equal(await p.evaluate(()=>window.localRequests.length),0);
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
        await checkItemBridge(page, lang);
        const fresh = await context.newPage();
        fresh.on("pageerror",err=>errors.push(err.message));
        await checkEmptyRow(fresh,lang);
        if (lang==="zh" || lang==="ar") await checkUndoPlan(fresh,lang);
        const notes=await context.newPage();
        notes.on("pageerror",err=>errors.push(err.message));
        notes.setDefaultTimeout(15000);
        await checkSheetMemos(notes,lang);
        await checkNoteScope(notes,lang);
        await notes.close();
        const fixtures=await context.newPage();
        fixtures.on("pageerror",err=>errors.push(err.message));
        fixtures.setDefaultTimeout(15000);
        await checkStockReview(fixtures,lang);
        await checkFixtureBridge(fixtures,lang);
        await checkWorkbookDecisions(fixtures,lang);
        assert.deepEqual(errors, []);
        console.log("%s %d %s：整单总量、超限粘贴、回执、两类模板和跨页勾选明细导入通过",engine.name(),width,lang);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
}
