// 只有当前模式的有效结果才提供选择；打开选择框不写草稿或跨页数据。
(() => {
  "use strict";
  const box = document.querySelector(".calculator-quote-choice");
  if (!box) return;
  let opener, background = [];
  const attach = box.querySelector("[data-quote-attach]");
  const summary = document.createElement("p");
  summary.id = "quote-contents";
  box.setAttribute("aria-describedby", summary.id);
  box.querySelector("h2").after(summary);
  function describe(result) {
    const get = selector => document.querySelector(selector);
    window.jabbarCalculatorTransfer?.describe(box);
    const order = result.closest("[data-order-analyzer]")?.__jabbarOrderAnalyzer;
    box.querySelector("[data-order-choice]")?.toggleAttribute("hidden", !order);
    const details = order ? order.quotePreview() :
      [get('label[for="qty"]').textContent + ": " + get("#qty").value, get("[data-total-cbm]").textContent];
    const source = get('.calculator-mode-tab[aria-selected="true"]')?.textContent;
    summary.replaceChildren(...[source, ...details].filter(Boolean).map(text => {
      const item = document.createElement("span");
      item.textContent = text;
      return item;
    }));
  }
  const ordinary = (e,a) => !e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey &&
    !e.shiftKey && !e.altKey && (!a.target || a.target === "_self") && !a.hasAttribute("download");
  if (!window.jabbarCalculatorTransfer || !window.jabbarQuoteHandoff) {
    document.addEventListener("click", e => {
      const a = e.target.closest?.("a.calculator-inquiry-cta,[data-quote-plain],[data-quote-keep],[data-order-plain]");
      if (!a || !ordinary(e,a)) return;
      e.preventDefault();
      close();
      const alert = document.getElementById("calculator-load-error");
      alert.hidden = false;
      alert.focus();
    },true);
  }
  function current() {
    const quick = document.querySelector('.calculator-results:not([hidden])[data-result-state="ready"] .calculator-inquiry-cta:not([hidden])');
    if (quick) return quick;
    const order = document.querySelector('#calculator-mode-excel:not([hidden]) [data-order-analyzer]:not([aria-busy="true"]) [data-order-results]:not([hidden])');
    return order?.querySelector("[data-order-export]:enabled") && order.querySelector("[data-order-inquiry][href]:not([hidden])");
  }
  function close() {
    if (!box.hasAttribute("open")) return;
    if (!box.hasAttribute("data-fallback")) { box.close(); return; }
    box.removeAttribute("open"); box.removeAttribute("data-fallback"); box.removeAttribute("aria-modal");
    document.body.classList.remove("calc-quote-choice-open");
    for(const [el,prior] of background) {
      if(prior===null)el.removeAttribute("aria-hidden");else el.setAttribute("aria-hidden",prior);
    }
    background=[];
    document.removeEventListener("click", guard, true);
    document.removeEventListener("focusin", guard, true);
    opener?.focus();
  }
  function guard(e) {
    if(box.contains(e.target))return;
    e.preventDefault();e.stopPropagation();attach.focus();
  }
  function fallback(){
    document.body.append(box);
    box.setAttribute("data-fallback","");box.setAttribute("role","dialog");box.setAttribute("aria-modal","true");
    document.body.classList.add("calc-quote-choice-open");box.setAttribute("open","");attach.focus();
    background=Array.from(document.body.children).filter(el=>el!==box && !["SCRIPT","STYLE"].includes(el.tagName))
      .map(el=>[el,el.getAttribute("aria-hidden")]);
    for(const [el] of background)el.setAttribute("aria-hidden","true");
    document.addEventListener("click", guard, true);document.addEventListener("focusin", guard, true);
  }
  for (const link of document.querySelectorAll("header.site-nav a.site-nav-quote")) {
    link.addEventListener("click", e => {
      const result = current();
      if (!ordinary(e,link) || !result) return;
      e.preventDefault();
      describe(result);
      opener = link;
      if (typeof box.showModal === "function") box.showModal();
      else fallback();
    });
  }
  attach.addEventListener("click", () => {
    const result = current();
    close();
    // 复用结果区的链接，仍由原交接逻辑检查来源、写入和撤销。
    if (result) result.click();
  });
  document.addEventListener("click", e => {
    const link=e.target.closest?.("[data-quote-plain],[data-order-plain],[data-quote-keep]");
    if (!link || !ordinary(e,link)) return;
    close();
    const inDialog = box.contains(link);
    const saved = window.jabbarCalculatorTransfer?.save(e,"jabbarCalcResult",{
      savedAt: Date.now(), withoutEstimate: true, keepPrevious: link.hasAttribute("data-quote-keep")
    },inDialog ? current() || link : link);
    if (!saved) e.preventDefault();
  });
  box.querySelector("[data-quote-cancel]").addEventListener("click", close);
  box.addEventListener("keydown", e => {
    if(!box.hasAttribute("data-fallback"))return;
    const last=box.querySelector("[data-quote-cancel]");
    if(e.key==="Escape"){e.preventDefault();close();}
    if(e.key==="Tab" && (e.shiftKey?document.activeElement===attach:document.activeElement===last)){
      e.preventDefault();(e.shiftKey?last:attach).focus();
    }
  });
  window.addEventListener("pagehide",close);
})();
