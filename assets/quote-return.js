/* 手机询价页的返回来源。只传白名单内的页型／章节，不保存原始 URL 或业务数据。 */
(() => {
  "use strict";
  const key = "jabbarQuoteOriginV1";
  const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
  const chapters = ["services", "how-it-works", "reviews", "faq", "social-accounts", "contact"];
  const places = ["home", "calculator", ...chapters];
  const media = matchMedia("(max-width: 767px)");
  const route = path => path.replace(/index\.html$/, "");
  const page = route(location.pathname);
  const localeRoot = page.match(/^\/(?:en\/|es\/|ar\/|fr\/|pt\/|ru\/|de\/|it\/|tr\/)?(?=calculator\/$|inquiry\/$|$)/)?.[0];
  if (!localeRoot) return;
  const quote = localeRoot + "inquiry/";
  const back = document.querySelector("a.site-nav-mobile-return-home");
  let originPlace = null;
  let fromCalculator = false;

  function saveEntry() {
    try { history.replaceState({ ...history.state, [key]: originPlace }, ""); } catch (_) {}
  }
  if (page === quote && back) {
    try {
      if (places.includes(history.state?.[key])) originPlace = history.state[key];
      const pending = JSON.parse(sessionStorage.getItem(key));
      sessionStorage.removeItem(key);
      if (!originPlace && pending && document.referrer) {
        const ref = new URL(document.referrer);
        const age = Date.now() - pending.at;
        if (ref.origin === location.origin && route(ref.pathname) === pending.from &&
          pending.to === quote && places.includes(pending.place) && age >= 0 && age < 90000) {
          originPlace = pending.place;
          fromCalculator = pending.from === localeRoot + "calculator/" && history.length === pending.depth + 1;
        }
      }
    } catch (_) {}
    if (originPlace && originPlace !== "home") {
      back.setAttribute("href", originPlace === "calculator" ? "../calculator/" : "../#" + originPlace);
      // 可见的本语言短词本来就是「返回」，不再用「返回首页」误称计算器入口。
      back.removeAttribute("aria-label");
      saveEntry();
      window.addEventListener("hashchange", () => { fromCalculator = false; saveEntry(); });
      if (originPlace === "calculator") back.addEventListener("click", event => {
        if (!media.matches || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        // 确认前一条就是本语种工具，才走原生后退，保留它自己的历史条目及箱规。
        let safe = fromCalculator;
        const nav = window.navigation;
        if (nav?.currentEntry && nav.entries) {
          const previous = nav.entries()[nav.currentEntry.index - 1];
          const previousURL = previous?.url ? new URL(previous.url) : null;
          safe = previousURL?.origin === location.origin && route(previousURL.pathname) === localeRoot + "calculator/";
        }
        if (safe) { event.preventDefault(); history.back(); }
      });
    }
  }
  function remember(to, place) {
    if (!places.includes(place)) return;
    try { sessionStorage.setItem(key, JSON.stringify({from: page, to, place, depth: history.length, at: Date.now()})); } catch (_) {}
  }
  function homePlace(link) {
    const section = chapters.find(id => document.getElementById(id)?.contains(link));
    if (section) return section;
    const line = (document.querySelector("header.site-nav")?.getBoundingClientRect().bottom || 0) + 18;
    const current = document.querySelector('.phone-chapters [aria-current="location"]')?.hash.slice(1);
    if (chapters.includes(current)) return current;
    return chapters.find(id => {
      const box = document.getElementById(id)?.getBoundingClientRect();
      return box && box.top <= line && box.bottom > line;
    }) || "home";
  }
  // 普通锚点仍由浏览器处理；不劫持原生后退、新标签页或被校验拦截的跳转。
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey || (link.target && link.target !== "_self") || link.origin !== location.origin) return;
    const to = route(link.pathname);
    if (page === quote && originPlace && link.closest(".site-nav-language") && to.endsWith("/inquiry/")) {
      remember(to, originPlace);
    } else if (media.matches && to === quote && page !== quote) {
      remember(to, page === localeRoot ? homePlace(link) : "calculator");
    }
  });
  window.addEventListener("change", event => {
    const select = event.target;
    if (page !== quote || !originPlace || !select.matches?.(".site-footer-language-select") || !locales.includes(select.value)) return;
    remember((select.value === "zh" ? "/" : "/" + select.value + "/") + "inquiry/", originPlace);
  }, true);
})();
