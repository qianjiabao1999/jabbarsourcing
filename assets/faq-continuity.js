/* 手机 FAQ 的阅读位置；跨语种只传公开主题编号，不存买家资料。 */
(() => {
  "use strict";
  const faq = document.querySelector("#faq");
  const items = [...(faq?.querySelectorAll(".faq-item[id]") || [])];
  const read = window.jabbarHomeReading;
  if (!items.length || !read) return;
  const header = document.querySelector("header.site-nav");
  const memo = window.jabbarReadingEntry;
  if (!memo) return;
  const key = "jabbarFaqReading", opened = () => items.find(el => el.open && !el.hidden);
  const getItem = id => items.find(el => el.id === id);
  const top = () => header.getBoundingClientRect().bottom;
  const inView = el => el && el.getBoundingClientRect().bottom > top() && el.getBoundingClientRect().top < innerHeight;
  const isFaq = id => id === "faq" || !!getItem(id);
  function pick() {
    const focus = document.activeElement;
    if (focus?.matches("input,textarea,select") && inView(focus)) return focus;
    const id = read(true);
    if (id === "contact") return document.querySelector(".site-footer");
    if (!isFaq(id)) return document.getElementById(id);
    if (!inView(faq)) return;
    const item = opened();
    return inView(item) ? item : faq.getBoundingClientRect().top >= top() - 8 ? faq :
      [...faq.querySelectorAll(".faq-quick-tag")].find(inView) || faq;
  }
  const follow = memo.followHome?.(pick);
  window.jabbarHomeReading = () => {
    const moving = follow?.current();
    if (moving?.matches(".site-footer")) return "contact";
    const active = follow?.active() ?? memo.phone.matches;
    const id = moving?.id || read(active);
    return active && (moving ? faq.contains(moving) : isFaq(id)) ? opened()?.id || "faq" : id;
  };
  function save() {
    const item = opened();
    const data = {id:item?.id, reading:(follow?.active() ?? memo.phone.matches) && isFaq(window.jabbarHomeReading()) && inView(item)};
    memo(data);
    try { history.replaceState({...history.state, [key]: data}, ""); } catch (_) {}
  }
  const savedReading = () => history.state?.[key] || memo();
  addEventListener("pagehide", save);
  document.addEventListener("click", e => {
    const a = e.target.closest?.("a[href]");
    if (!a) return;
    save();
    if (!follow?.active() || !a.matches("a[href^='#']") || e.defaultPrevented ||
        e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const el = document.getElementById(a.hash.slice(1));
    if (el?.matches("#services,#how-it-works,#reviews,#faq,#social-accounts,#contact")) follow.choose(el);
  }, true);
  function reveal(el) {
    for (const item of items) {
      item.hidden = item !== el;
      item.open = item === el;
    }
  }
  function arrive(restored) {
    const state = restored && savedReading();
    const target = getItem(state ? state.id : location.hash.slice(1));
    if (target) {
      reveal(target);
      if (!state || state.reading) follow?.align(target);
    }
    follow?.refresh();
  }
  const entries = new Map();
  let sequence = performance.timeOrigin;
  function bindEntry(restore) {
    if (!follow?.bind || !follow.active()) return;
    let entry = entries.get(history.state?.jabbarChapter);
    if (!entry) {
      const id = ++sequence;
      try { history.replaceState({...history.state, jabbarChapter:id}, ""); } catch { return; }
      entry = {};
      entries.set(id, entry);
      if (entries.size > 32) entries.delete(entries.keys().next().value);
    }
    const at = entry.anchor;
    if (restore && at?.el.isConnected && entry.view !== follow.layout()) {
      if (at.map) at.el.scrollIntoView({block:"center", behavior:"instant"});
      else follow.align(at.el, at.progress, at.bottom);
    }
    follow.bind(entry);
  }
  // 浏览器恢复旧坐标之前，先断开上一条阅读记录。
  addEventListener("popstate", () => follow?.bind?.());
  addEventListener("hashchange", () => {
    if (follow?.current(true)?.id !== location.hash.slice(1)) follow?.stop();
    arrive(false);
    bindEntry(true);
  });
  addEventListener("pageshow", event => {
    const mode = performance.getEntriesByType("navigation")[0]?.type;
    arrive(event.persisted || mode === "back_forward" || mode === "reload");
    bindEntry(false);
  });
  // 在浏览器处理初始片段前先展开目标，使原生滚动也识别正确高度。
  const saved = savedReading();
  const first = getItem(saved ? saved.id : location.hash.slice(1));
  if (first) reveal(first);
  if (memo.phone.matches) items.forEach(item => { item.style.scrollMarginTop = "var(--phone-home-anchor, 108px)"; });
  follow?.sample();
})();
