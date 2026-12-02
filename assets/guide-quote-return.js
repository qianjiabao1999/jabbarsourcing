(() => {
  "use strict";
  const key = "jabbarGuideReturnV1";
  const guides = ["yiwu-sourcing-guide", "quality-inspection", "consolidation-shipping"].map(s => "/en/" + s + ".html");
  const labels = {zh:"返回指南", en:"Back to guide", es:"Volver a la guía", ar:"العودة إلى الدليل",
    fr:"Retour au guide", pt:"Voltar ao guia", ru:"Назад к руководству", de:"Zurück zum Ratgeber",
    it:"Torna alla guida", tr:"Rehbere dön"};
  const clean = path => path.replace(/\/index\.html$/, "/");
  const page = clean(location.pathname);
  const inquiry = path => /^\/(?:(?:en|es|ar|fr|pt|ru|de|it|tr)\/)?inquiry\/$/.test(path);
  const guide = guides.includes(page);
  if (!guide && !inquiry(page)) return;
  const valid = p => p && guides.includes(p.path) && typeof p.id === "string" && /^[a-z\d-]{0,40}$/.test(p.id) &&
    Number.isFinite(p.y) && p.y >= 0 && p.y < 100000 && Number.isFinite(p.width);
  const ref = document.referrer ? new URL(document.referrer) : null;
  const from = ref?.origin === location.origin ? clean(ref.pathname) : "";
  function remember(to, point) {
    try {
      sessionStorage.setItem(key, JSON.stringify({ from:page, to, point, at:Date.now(), depth:history.length }));
      return true;
    } catch (_) {}
  }
  function receive() {
    try {
      const data = JSON.parse(sessionStorage.getItem(key));
      sessionStorage.removeItem(key);
      if (data?.from === from && data.to === page && Date.now() >= data.at && Date.now()-data.at < 90000 &&
          valid(data.point) && performance.getEntriesByType("navigation")[0]?.type === "navigate") return data;
    } catch (_) {}
  }
  const incoming = receive();
  const primary = e => !e.defaultPrevented && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey;
  if (guide) {
    if (incoming?.point.path === page && inquiry(from) && Math.abs(incoming.point.width-innerWidth) <= 10)
      window.addEventListener("pageshow", () => requestAnimationFrame(() => window.scrollTo({top:incoming.point.y, behavior:"instant"})), {once:true});
    document.addEventListener("click", event => {
      const a = event.target.closest?.("a[href]");
      if (!a || !primary(event) || a.origin !== location.origin || a.pathname !== "/en/inquiry/" ||
          a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
      const section = a.closest("article section[id]") || [...document.querySelectorAll("article section[id]")]
        .reverse().find(s => s.getBoundingClientRect().top < innerHeight / 2);
      remember("/en/inquiry/", {path:page,id:section?.id || "", y:Math.max(0,Math.round(scrollY)),width:innerWidth});
    });
    return;
  }
  const saved = history.state?.[key];
  const point = valid(saved) ? saved : incoming?.point || (guides.includes(from) ? {path:from,id:"",y:0,width:0} : null);
  if (!point) return;
  function save() { try { history.replaceState({...history.state,[key]:point}, ""); } catch (_) {} }
  save();
  window.addEventListener("hashchange", save);
  const links = document.querySelectorAll(".site-nav-mobile-return-home,.site-nav-return-home");
  const label = labels[(document.documentElement.lang || "").split("-")[0]] || labels.en;
  const short = document.querySelector(".site-nav-mobile-return-home")?.textContent.trim() || label;
  const quoteURL = location.href;
  const adjacent = guides.includes(from) && incoming?.depth + 1 === history.length;
  links.forEach(a => {
    a.setAttribute("href", point.path + (point.id ? "#" + point.id : ""));
    a.setAttribute("aria-label", label);
    if (a.matches(".site-nav-return-home")) a.textContent = short;
    a.addEventListener("click", event => {
      if (!primary(event)) return;
      const nav = window.navigation;
      const previous = nav?.currentEntry && nav.entries?.()[nav.currentEntry.index - 1]?.url;
      const url = previous ? new URL(previous) : null;
      const sameWidth = Math.abs(innerWidth-point.width)<=10;
      if (sameWidth && (url ? url.origin === location.origin && url.pathname === point.path : adjacent && location.href === quoteURL)) {
        event.preventDefault(); history.back();
      } else if (remember(point.path, point) && sameWidth && point.id) {
        // 避免锚点覆盖原读点。
        event.preventDefault(); location.assign(point.path);
      }
    });
  });
  document.addEventListener("click", event => {
    const a = event.target.closest?.(".site-nav-language a[href]");
    if (a && primary(event) && a.origin === location.origin && inquiry(clean(a.pathname))) remember(clean(a.pathname), point);
  });
  window.addEventListener("change", event => {
    const select = event.target;
    if (select.matches?.(".site-footer-language-select") && Object.prototype.hasOwnProperty.call(labels,select.value))
      remember((select.value === "zh" ? "/" : "/" + select.value + "/") + "inquiry/", point);
  }, true);
})();
