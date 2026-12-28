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
  const line = el => {
    const top = header.getBoundingClientRect().bottom;
    return el?.id === "store-network" ? (top + innerHeight) / 2 : top + 12;
  };

  memo.followHome = (pick) => {
    let view = layout(), enabled = active(), anchor, frame, moving, fixed, entry;

    function record() {
      if (!entry) return;
      entry.view = view;
      entry.anchor = anchor?.el.matches("#services,#how-it-works,#reviews,#social-accounts,#contact,#store-network,.sourcing-gallery,.site-footer") ? anchor : null;
    }
    function bind(next) {
      entry = next;
      record();
    }
    const pending = () => anchor?.until > performance.now();
    if (window.jabbarMapReading) window.jabbarMapReading.pending = () => pending() || current()?.id === "store-network";
    function moved() {
      if (fixed == null || Math.abs(scrollY - fixed) <= 1) return false;
      // WebKit 回填旧坐标，标题被挡才继续对齐。
      if (!moving || !anchor.el.matches(".faq-item[open]:not([hidden])")) return true;
      const title = anchor.el.querySelector("summary").getBoundingClientRect();
      const top = header.getBoundingClientRect().bottom;
      return title.top >= top || title.bottom <= top;
    }
    function choose(el) {
      stop();
      const panel = document.querySelector("#jabbar-analytics-consent[hidden]");
      anchor = {el, panel, until:performance.now() + 1600};
    }
    function snapshot() {
      anchor = null;
      record();
      if (!enabled || !scrollY || document.querySelector("dialog[open], .contact-modal.is-open")) return;
      let y = line();
      let el;
      if (window.jabbarMapReading?.()) {
        el = document.querySelector(".locator-viewport");
        const rect = el.getBoundingClientRect(), mid = rect.top + rect.height / 2;
        if (mid >= header.getBoundingClientRect().bottom + 8 && mid < innerHeight) {
          if (entry) entry.anchor = {el, map:true};
          return;
        }
        el = el.closest("#store-network");
        y = line(el);
      } else el = pick();
      if (!el || el.id === "services" && el.getBoundingClientRect().bottom <= y) {
        el = document.querySelector(".sourcing-gallery");
        if (el?.getBoundingClientRect().top > (innerHeight + y) / 2) return;
      }
      if (!el || el.id === "team") return;
      const rect = el.getBoundingClientRect();
      if (rect.bottom <= y || rect.top >= innerHeight) return;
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
        const dy = rect.top + rect.height * progress - line(el);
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
      if (pending() && anchor.panel && !anchor.panel.hidden) {
        anchor.panel = null;
        if (location.hash === "#" + anchor.el.id) anchor.el.scrollIntoView({behavior:"instant"});
      }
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
