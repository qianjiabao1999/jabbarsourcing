// 换语仅传数字和模式。
(function () {
  "use strict";
  var form = document.getElementById("cbm-calculator");
  if (!form) return;
  var route = /^\/(?:(?:en|es|ar|fr|pt|ru|de|it|tr)\/)?calculator\/$/;
  var here = location.pathname.replace(/\/index\.html$/, "/");
  if (!route.test(here)) return;
  var key = "jabbarCalcLanguageV1", armed = false;
  var sender = window[key] = crypto.getRandomValues(new Uint32Array(2)).join("-");
  var names = ["length", "width", "height", "qty", "weight"];
  var fields = names.map(function (name) { return form.elements.namedItem(name); });
  form.addEventListener("keydown", function (e) {
    if ((e.key === "Backspace" || e.key === "Delete") && e.target.hasAttribute("data-reenter-number")) {
      e.target.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  function numberText(v) {
    return typeof v === "string" && v.length <= 320 && (v === "" ||
      (/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v) && Number.isFinite(Number(v))));
  }
  function compact(v) { return v && v.length > 320 ? String(Number(v)) : v; }
  function destination(url) {
    return url.origin === location.origin && route.test(url.pathname) && url.pathname !== here
      && !url.search && !url.hash ? url.pathname : "";
  }
  document.addEventListener("click", function (e) {
    var next = "";
    var a = e.target.closest && e.target.closest(".site-nav-language a[href]");
    if (a && !e.defaultPrevented && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey &&
        !e.altKey && (!a.target || a.target === "_self") && !a.hasAttribute("download")) {
      if (a.pathname === here) {
        e.preventDefault();
        a.closest("details").open = false;
      }
      next = destination(new URL(a.href));
    }
    var ticket = pass(next);
    if (ticket) setTimeout(function () {
      if (e.defaultPrevented && armed === ticket) pass("");
    }, 0);
  });
  document.addEventListener("change", function (e) {
    var select = e.target;
    if (select.matches(".site-footer-language-select")) {
      pass(destination(new URL((select.value === "zh" ? "" : "/" + select.value) + "/calculator/", location.origin)));
    }
  }, true);
  // WebKit 不能等 pagehide 再写。
  function pass(next) {
    try {
      if (armed) { sessionStorage.removeItem(key); armed = false; }
      if (!next) return;
      var originals = form.cbmOriginals || [];
      var packet = { sender: sender, from: here, to: next, at: Date.now(), unit: form.elements.unit.value,
        excel: !!document.querySelector("#calculator-mode-excel:not([hidden])"),
        values: fields.map(function (f) { return form.cbmNotation?.(f.value) ? f.value : compact(form.cbmText(f)); }), originals: originals.map(compact),
        pending: form.matches("[data-unit-pending]"),
        errors: !!form.querySelector('[aria-invalid="true"]') };
      sessionStorage.setItem(key, JSON.stringify(packet));
      return armed = packet;
    } catch (_) {}
  }
  window.addEventListener("pageshow", function (e) { if (e.persisted) pass(""); });
  try {
    var raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    if (raw.length > 4200) return;
    var data = JSON.parse(raw), source = new URL(document.referrer);
    // 新窗口可能克隆 sessionStorage；不接收它的 opener 刚写的交接。
    if (opener && history.length < 2) return;
    try { if (opener && opener[key] === data.sender) return; } catch (_) {}
    var nav = performance.getEntriesByType("navigation")[0];
    if (nav && nav.type !== "navigate") return;
    if (!data || data.to !== here || data.from === here || !route.test(data.from) ||
        source.origin !== location.origin || source.pathname.replace(/\/index\.html$/, "/") !== data.from ||
        !Number.isFinite(data.at) || data.at > Date.now() || Date.now() - data.at > 120000 ||
        (data.unit !== "cm" && data.unit !== "in") ||
        !Array.isArray(data.values) || data.values.length !== 5 || !data.values.every(function (v) { return v === null || numberText(v) || form.cbmNotation?.(v); }) ||
        !Array.isArray(data.originals) || data.originals.length !== 3 ||
        !data.originals.every(function (v) { return v === null || numberText(v); })) return;
    if (data.excel === true) form.restoreExcel?.();
    if (data.errors) form.setAttribute("data-restore-errors", "");
    form.cbmLanguageEntry = data;
    document.addEventListener("DOMContentLoaded", function () {
      if (data.pending) {
        var unit = form.elements.unit;
        unit.value = data.unit === "in" ? "cm" : "in";
        unit.dispatchEvent(new Event("change", { bubbles: true }));
      }
      delete form.cbmLanguageEntry;
    }, { once: true });
  } catch (_) {}
}());
