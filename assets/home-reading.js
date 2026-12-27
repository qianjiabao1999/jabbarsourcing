// 首页章节切屏；普通读图仍由地图自己对齐。
(() => {
  "use strict";
  const memo = window.jabbarReadingEntry;
  if (!memo || !window.jabbarHomeReading) return;
  const book = matchMedia("(horizontal-viewport-segments: 2)");
  const table = matchMedia("(vertical-viewport-segments: 2)");
  const touch = matchMedia("(pointer: coarse)");
  const layout = () => innerWidth + "/" + book.matches + "/" + table.matches;
  const active = () => memo.phone.matches || touch.matches || book.matches || table.matches;
  const header = document.querySelector("header.site-nav");
  const line = () => header.getBoundingClientRect().bottom + 12;

  memo.followHome = (pick) => {
    let view = layout(), enabled = active(), anchor, frame, moving, fixed;
    // 历史条目仅跟踪公开章节。手动离开后更新内存，不改网址。
    let entry;
    function record() {
      if (!entry) return;
      entry.view = view;
      entry.anchor = anchor?.el.matches("#services,#how-it-works,#reviews,#social-accounts,#contact,.site-footer") ? anchor : null;
    }
    function bind(next) {
      entry = next;
      record();
    }
    const pending = () => anchor?.until > performance.now();
    if (window.jabbarMapReading) window.jabbarMapReading.pending = pending;
    const moved = () => fixed != null && Math.abs(scrollY - fixed) > 1;
    function choose(el) {
      stop();
      anchor = {el, until:performance.now() + 1600};
    }
    function snapshot() {
      anchor = null;
      record();
      if (!enabled || !scrollY || document.querySelector("dialog[open], .contact-modal.is-open")) return;
      if (window.jabbarMapReading?.()) {
        const el = document.querySelector(".locator-viewport");
        const rect = el.getBoundingClientRect(), mid = rect.top + rect.height / 2;
        if (entry && mid >= line() && mid < innerHeight) entry.anchor = {el, map:true};
        return;
      }
      const el = pick();
      if (!el || el.id === "team") return;
      const rect = el.getBoundingClientRect(), y = line();
      if (rect.bottom <= y || rect.top >= innerHeight) return;
      // 保留长章节内进度。
      const progress = rect.top < y - 20 && !el.closest("#faq") ? (y - rect.top) / rect.height : 0;
      const bottom = el.matches(".site-footer") ? document.documentElement.scrollHeight - innerHeight - scrollY : null;
      anchor = { el, progress, bottom };
      record();
    }
    function stop() {
      cancelAnimationFrame(moving);
      moving = 0;
      fixed = null;
      anchor = null;
    }
    function align(el, progress = 0, bottom = null) {
      stop();
      anchor = { el, progress, bottom };
      record();
      const until = performance.now() + 360;
      function place() {
        if (view !== layout()) return schedule();
        if (moved()) return refresh();
        const rect = el.getBoundingClientRect();
        const dy = rect.top + rect.height * progress - line();
        const limit = document.documentElement.scrollHeight - innerHeight;
        const to = Math.max(0, Math.min(limit, bottom === null ? scrollY + dy : limit - bottom));
        if (Math.abs(to - scrollY) > 1) scrollTo({top:to, behavior:"instant"});
        fixed = scrollY;
        if (performance.now() < until) moving = requestAnimationFrame(place);
        else moving = 0;
      }
      place();
    }
    function sample() {
      frame = 0;
      if (view !== layout()) {
        view = layout();
        const wasActive = enabled;
        enabled = active();
        if ((wasActive || enabled) && anchor?.el.isConnected) return align(anchor.el, anchor.progress, anchor.bottom);
      }
      refresh();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(sample);
    }
    addEventListener("resize", schedule);
    for (const query of [book, table]) query.addEventListener?.("change", schedule);
    function refresh() {
      if (layout() !== view) return schedule();
      if (moved()) stop();
      if (fixed == null && !pending()) snapshot();
    }
    addEventListener("scroll", refresh, {passive:true});
    addEventListener("focusin", e => {
      if (e.target.matches?.("input,textarea,select")) {
        stop();
        schedule();
      }
    });
    for (const event of ["touchstart","touchmove","wheel","pointerdown","keydown","pagehide"]) {
      addEventListener(event, e => {
        if ((event === "pointerdown" || event === "touchstart") && e.target.closest?.(".phone-quote,.site-nav-language,a[href^='#']")) return;
        stop();
        // 手势后只采样，不滚回。
        if (event !== "pagehide") schedule();
      }, {passive:true, capture:true});
    }
    function current(includeTarget) {
      if (moved()) return null;
      return fixed != null || (includeTarget && pending()) ? anchor?.el : null;
    }
    return { active, stop, align, sample, refresh, choose, current, bind, layout };
  };
})();
