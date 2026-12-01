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
  const phone = memo.phone;
  const key = "jabbarFaqReading", opened = () => items.find(el => el.open && !el.hidden);
  const getItem = id => items.find(el => el.id === id);
  const top = () => header.getBoundingClientRect().bottom;
  const inView = el => el && el.getBoundingClientRect().bottom > top() && el.getBoundingClientRect().top < innerHeight;
  function inFaq() {
    const id = read();
    return id === "faq" || !!getItem(id);
  }
  let width = innerWidth, anchor, moving, frame, generation = 0;
  window.jabbarHomeReading = () => {
    if (!moving && innerWidth === width) snapshot();
    return phone.matches && (moving ? faq.contains(moving) : inFaq()) ? opened()?.id || "faq" : read();
  };
  function snapshot() {
    anchor = null;
    if (!phone.matches) return;
    if (!inFaq()) {
      // 即使地址还是旧 FAQ，主动读到另一章节的标题也不应被带回。
      const section = location.hash.startsWith("#faq") && document.getElementById(read());
      if (inView(section) && section.getBoundingClientRect().top >= top()-8) anchor = section;
      return;
    }
    if (!inView(faq)) return;
    const item = opened();
    anchor = inView(item) ? item : faq.getBoundingClientRect().top >= top() - 8 ? faq :
      [...faq.querySelectorAll(".faq-quick-tag")].find(inView) || faq;
  }
  function stop() { generation++; moving = false; anchor = null; }
  function align(el) {
    const token = ++generation;
    moving = el;
    // 断点切换会分帧重排图库和吸顶栏；若买家先滚动，立即交还控制。
    const until = performance.now() + 360;
    function place() {
      if (generation !== token) return;
      const dy = el.getBoundingClientRect().top - top() - 12;
      if (Math.abs(dy) > 1) scrollTo({top: scrollY + dy, behavior: "instant"});
      if (performance.now() < until) requestAnimationFrame(place);
      else { moving = false; snapshot(); }
    }
    place();
  }
  function sample() {
    frame = 0;
    if (innerWidth !== width) {
      width = innerWidth;
      if (phone.matches && anchor?.isConnected) return align(anchor);
    }
    if (!moving) snapshot();
  }
  function schedule() { if (!frame) frame = requestAnimationFrame(sample); }
  addEventListener("resize", schedule);
  addEventListener("scroll", () => { if (innerWidth === width && !moving) snapshot(); else schedule(); }, {passive:true});
  for (const event of ["touchstart", "wheel", "pointerdown", "keydown"]) addEventListener(event, e => {
    if (!e.target.closest?.(".phone-quote,.site-nav-language")) stop();
  }, {passive:true, capture:true});
  function save() {
    const item = opened();
    const data = {id:item?.id, reading:phone.matches && inFaq() && inView(item)};
    memo(data);
    try { history.replaceState({...history.state, [key]: data}, ""); } catch (_) {}
  }
  const savedReading = () => history.state?.[key] || memo();
  addEventListener("pagehide", save);
  document.addEventListener("click", e => { if (e.target.closest?.("a[href]")) save(); }, true);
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
      if (!state || state.reading) align(target);
    }
    if (!moving) snapshot();
    schedule();
  }
  addEventListener("hashchange", () => { stop(); arrive(false); });
  addEventListener("pageshow", event => {
    const mode = performance.getEntriesByType("navigation")[0]?.type;
    arrive(event.persisted || mode === "back_forward" || mode === "reload");
  });
  // 在浏览器处理初始片段前先展开目标，使原生滚动也识别正确高度。
  const saved = savedReading();
  const first = getItem(saved ? saved.id : location.hash.slice(1));
  if (first) reveal(first);
  if (phone.matches) items.forEach(item => { item.style.scrollMarginTop = "var(--phone-home-anchor, 108px)"; });
  sample();
  if (!anchor && location.hash === "#faq" && !scrollY) anchor = faq;
})();
