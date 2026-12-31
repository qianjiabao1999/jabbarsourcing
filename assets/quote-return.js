(() => {
  "use strict";
  const key = "jabbarQuoteOriginV1";
  const slot = "jabbarQuoteNumbersV1", report = "jabbarCalcResult";
  const stamp = window[key] = crypto.getRandomValues(new Uint32Array(2)).join("-");
  const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
  const chapters = ["services", "store-network", "how-it-works", "reviews", "faq", "social-accounts", "contact"];
  const places = ["home", "calculator", ...chapters, ...Array.from({length:9},(_,i)=> "faq-item-"+(i+1))];
  const media = matchMedia("(max-width: 767px), (max-width: 1024px) and (max-height: 500px) and (orientation: landscape) and (pointer: coarse)");
  const memo = window.jabbarReadingEntry = value => {
    try {
      const id = window.navigation?.currentEntry?.key;
      if (!id) return;
      const old = JSON.parse(sessionStorage.jabbarReading || "[]");
      if (value === undefined) return old.find(row => row[0] === id)?.[1];
      sessionStorage.jabbarReading = JSON.stringify([[id,value],...old.filter(row => row[0] !== id)].slice(0,24));
    } catch (_) {}
  };
  memo.phone = media;
  const route = path => path.replace(/index\.html$/, "");
  const page = route(location.pathname);
  const localeRoot = page.match(/^\/(?:en\/|es\/|ar\/|fr\/|pt\/|ru\/|de\/|it\/|tr\/)?(?=calculator\/$|inquiry\/$|$)/)?.[0];
  if (!localeRoot) return;
  const quote = localeRoot + "inquiry/";
  const back = document.querySelector("a.site-nav-mobile-return-home");
  let originPlace = null, numbers = null, fromCalculator = false, nativeUntil = 0, armed;
  const calc = localeRoot + "calculator/";
  const form = document.getElementById("cbm-calculator");
  const ordinary = (e,a) => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey &&
    !e.shiftKey && !e.altKey && (!a.target || a.target === "_self") && !a.hasAttribute("download") && a.origin === location.origin;
  function numeric(d, at) {
    const list = (xs, n) => Array.isArray(xs) && xs.length === n && xs.every(x =>
      x === null || typeof x === "string" && x.length <= 320 && (x === "" || /^-?[\d.e+-]+$/i.test(x) && Number.isFinite(Number(x)) ||
        n === 5 && /^\+?[\d٠-٩۰-۹０-９]+[.,٫，。．][\d٠-٩۰-۹０-９]+$/.test(x.trim())));
    if (!d || !Number.isFinite(at) || at > Date.now() || Date.now()-at >= 1800000) return null;
    if (d.excel === true) return {at, excel:true};
    if (!["cm","in"].includes(d.unit) ||
        !list(d.values,5) || (d.originals && !list(d.originals,3))) return null;
    return {at,unit:d.unit,values:d.values,originals:d.originals};
  }
  function pending() {
    const p=JSON.parse(sessionStorage.getItem(key));
    sessionStorage.removeItem(key);
    if (!p) return;
    let cloned = opener && history.length < 2;
    try { cloned ||= opener && opener[key] === p.sender; } catch (_) {}
    const ref = document.referrer && new URL(document.referrer);
    const nav = performance.getEntriesByType("navigation")[0];
    const fragmentReload = nav?.type === "reload" && p.anchor && p.from === page &&
      p.anchor === location.hash && history.length === p.depth+1;
    const arrival = (!nav || nav.type === "navigate") && !p.anchor && ref && ref.origin === location.origin && route(ref.pathname) === p.from;
    if (!cloned && (arrival || fragmentReload) &&
        p.to === page && places.includes(p.place) && Date.now() >= p.at && Date.now()-p.at < 90000) return p;
    if (p.withReport) sessionStorage.removeItem(report);
  }

  function saveEntry() {
    try { history.replaceState({ ...history.state, [key]: originPlace, [slot]: numbers }, ""); } catch (_) {}
  }
  if (form) {
    try {
      const p = pending();
      if (p?.from === quote && p.place === "calculator" && (form.cbmLanguageEntry = numeric(p.n,p.n?.at))) {
        document.addEventListener("DOMContentLoaded", () => { delete form.cbmLanguageEntry; },{once:true});
      }
    } catch (_) {}
    window.jabbarQuoteHandoff = e => {
      const a=e.currentTarget;
      if (!ordinary(e,a) || a.pathname !== quote || a.search || a.hash) return false;
      remember(quote, "calculator", e, true);
      return true;
    };
  }
  if (page === quote && back) {
    try {
      const saved = history.state?.[key] || memo();
      if (places.includes(saved)) originPlace = saved;
      const p = pending();
      if (!originPlace && p) {
        originPlace = p.place;
        fromCalculator = p.from === calc && history.length === p.depth + 1;
        if (fromCalculator) nativeUntil=p.at+1800000;
      }
      const d = history.state?.[slot] || p?.n;
      if (originPlace === "calculator") numbers = numeric(d, d?.at);
    } catch (_) {}
    if (originPlace && originPlace !== "home") {
      back.setAttribute("href", originPlace === "calculator" ? "../calculator/" : "../#" + originPlace);
      back.removeAttribute("aria-label");
      saveEntry();
      memo(originPlace);
      if (numbers) setTimeout(() => { numbers = null; saveEntry(); }, Math.max(0,numbers.at+1800000-Date.now()));
      window.addEventListener("hashchange", () => { fromCalculator = false; saveEntry(); });
      if (originPlace === "calculator") back.addEventListener("click", event => {
        if (!media.matches || !ordinary(event,back)) return;
        let safe = fromCalculator;
        const nav = window.navigation;
        if (nav?.currentEntry && nav.entries) {
          const previous = nav.entries()[nav.currentEntry.index - 1];
          const previousURL = previous?.url ? new URL(previous.url) : null;
          safe = previousURL?.origin === location.origin && route(previousURL.pathname) === calc;
        }
        if (safe && (numeric(numbers,numbers?.at) || Date.now()<nativeUntil)) { event.preventDefault(); history.back(); }
        else remember(calc, "calculator", event);
      });
    }
  }
  function remember(to, place, e, withReport, anchor) {
    if (!places.includes(place)) return;
    try {
      const at=Date.now();
      const n=form ? document.querySelector("#calculator-mode-quick")?.hidden
        ? {at,excel:true} : numeric(history.state?.jabbarQuickDimensionsV1,at) : numeric(numbers,numbers?.at);
      const p = armed = {from:page,to,place,depth:history.length,at,n,sender:stamp,withReport,anchor};
      const raw=JSON.stringify(p);
      sessionStorage.setItem(key,raw);
      if (e) setTimeout(() => {
        try { if (e.defaultPrevented && armed===p && sessionStorage.getItem(key)===raw) {
          sessionStorage.removeItem(key); if (withReport) sessionStorage.removeItem(report);
        } } catch (_) {}
      },0);
    } catch (_) {}
  }
  function homePlace(link) {
    const section = chapters.find(id => document.getElementById(id)?.contains(link));
    if (section) return section === "faq" ? document.querySelector("#faq details[open]")?.id || section : section;
    if (window.jabbarHomeReading) {
      const id = window.jabbarHomeReading();
      return places.includes(id) ? id : "home";
    }
    const line = (document.querySelector("header.site-nav")?.getBoundingClientRect().bottom || 0) + 18;
    return chapters.find(id => {
      const box = document.getElementById(id)?.getBoundingClientRect();
      return box && box.top <= line && box.bottom > line;
    }) || "home";
  }
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link || !ordinary(event,link) || link.search || link.hash && !["#contact","#inquiry"].includes(link.hash)) return;
    const to = route(link.pathname);
    if (page === quote && originPlace && to === page && link.hash && link.hash !== location.hash) {
      remember(page,originPlace,event,false,link.hash);
    } else if (page === quote && originPlace && link.closest(".site-nav-language") && to.endsWith("/inquiry/")) {
      remember(to, originPlace, event);
    } else if (to === quote && page !== quote && !link.matches(".calculator-inquiry-cta")) {
      remember(to, page === localeRoot ? homePlace(link) : "calculator", event);
    }
  });
  window.addEventListener("change", event => {
    const select = event.target;
    if (page !== quote || !originPlace || !select.matches?.(".site-footer-language-select") || !locales.includes(select.value)) return;
    remember((select.value === "zh" ? "/" : "/" + select.value + "/") + "inquiry/", originPlace);
  }, true);
})();
