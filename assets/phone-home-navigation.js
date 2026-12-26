(function () {
  "use strict";
  const header = document.querySelector(".home-page header.site-nav");
  const rail = header?.querySelector(".phone-chapters");
  if (!rail) return;
  const links = [...rail.querySelectorAll("a[href^='#']")];
  const chapters = links.map(link => [link, document.getElementById(link.hash.slice(1))])
    .filter(([, section]) => section);
  if (!chapters.length) return;
  const media = window.jabbarReadingEntry?.phone || matchMedia("(max-width: 767px)");
  let frame = 0, observer, current = null, swipeTimer;
  const reading = [...document.querySelectorAll("#services,#store-network,#how-it-works,#reviews,#faq,#social-accounts,.site-footer")].reverse();
  let seeking, side;
  const distance = () => seeking.getBoundingClientRect().top - parseFloat(getComputedStyle(seeking).scrollMarginTop);
  function aim(hash) {
    seeking = document.getElementById(hash.slice(1));
    side = seeking && Math.sign(distance());
  }
  aim(location.hash);
  window.addEventListener("click", e => {
    const a = e.target.closest?.("a[href^='#']");
    if (a) aim(a.hash);
  }, true);
  const menu=header.querySelector(".site-nav-language");
  function dismiss() {
    if (media.matches && menu?.open) {
      menu.open=false;
      if(menu.contains(document.activeElement))menu.querySelector("summary").focus({preventScroll:true});
    }
  }
  for (const type of ["scrollend","touchmove","wheel"]) window.addEventListener(type, e => {
    if (type === "touchmove" && rail.contains(e.target)) {
      rail.toggleAttribute("data-swipe", true);
      clearTimeout(swipeTimer);
      swipeTimer = setTimeout(() => rail.removeAttribute("data-swipe"), 650);
    }
    if (e.target.closest?.("header.site-nav")) return;
    seeking = null;
    if (type !== "scrollend") dismiss();
  }, {passive:true});
  window.addEventListener("keydown",e=>{
    const pageKey=/^(Page|Arrow)(Up|Down)$|^(Home|End)$/.test(e.key) ||
      e.key===" " && e.target.matches?.("body,html");
    if (pageKey && !e.target.closest?.(".language-options")) dismiss();
  });
  window.jabbarHomeReading = function () {
    const id = location.hash.slice(1);
    if (seeking?.id === id && side * distance() > 4) return id;
    if (window.jabbarMapReading?.()) return "store-network";
    if (!media.matches) return id === "store-network" ? "" : id;
    const top = header.getBoundingClientRect().bottom, line = top + Math.min(90, innerHeight / 5);
    const title = id && id !== "team" && document.getElementById(id)?.getBoundingClientRect().top;
    if (title >= top && title <= innerHeight * .45) return id;
    const section = scrollY > 1 && reading.find(el => el.getBoundingClientRect().top <= line);
    return section ? section.id || "contact" : id === "team" ? id : "";
  };

  function reveal(link) {
    const item = link.getBoundingClientRect(), edge = rail.getBoundingClientRect();
    if (item.left < edge.left) rail.scrollLeft += item.left - edge.left;
    else if (item.right > edge.right) rail.scrollLeft += item.right - edge.right;
  }
  rail.addEventListener("focusin", e => reveal(e.target));

  function setCurrent(link) {
    if (link === current) return;
    if (current) current.removeAttribute("aria-current");
    current = link;
    if (!link) return;
    link.setAttribute("aria-current", "location");
    if (rail.contains(document.activeElement) && document.activeElement !== link) return;
    reveal(link);
  }

  function update() {
    frame = 0;
    if (seeking && side * distance() <= 4) seeking = null;
    const nav = header.getBoundingClientRect();
    const margin = Math.ceil(nav.height) + 16 + "px";
    if (document.body.style.getPropertyValue("--phone-home-anchor") !== margin) {
      document.body.style.setProperty("--phone-home-anchor", margin);
    }
    const line = nav.bottom + 18;
    let match = chapters.find(([, section]) => {
      const box = section.getBoundingClientRect();
      return box.top <= line && box.bottom > line;
    });
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 2) {
      let lowest = -Infinity;
      for (const chapter of chapters) {
        const box = chapter[1].getBoundingClientRect();
        if (box.bottom > line && box.top < window.innerHeight && box.top > lowest) {
          match = chapter;
          lowest = box.top;
        }
      }
    }
    setCurrent(match ? match[0] : null);

    const edge = rail.getBoundingClientRect();
    const first = links[0].getBoundingClientRect(), last = links[links.length - 1].getBoundingClientRect();
    rail.toggleAttribute("data-more-left", Math.min(first.left, last.left) < edge.left - 1);
    rail.toggleAttribute("data-more-right", Math.max(first.right, last.right) > edge.right + 1);
  }
  function schedule() {
    if (media.matches && !frame) frame = requestAnimationFrame(update);
  }
  function syncViewport() {
    if (media.matches) {
      update();
      for (const type of ["scroll","resize","pageshow","hashchange"]) window.addEventListener(type, schedule, { passive: true });
      rail.addEventListener("scroll", schedule, { passive: true });
      if ("ResizeObserver" in window) {
        observer = new ResizeObserver(schedule);
        [header, rail, document.body, ...links].forEach(el => observer.observe(el));
      }
    } else {
      for (const type of ["scroll","resize","pageshow","hashchange"]) window.removeEventListener(type, schedule);
      rail.removeEventListener("scroll", schedule);
      observer?.disconnect(); observer = null;
      cancelAnimationFrame(frame); frame = 0;
      document.body.style.removeProperty("--phone-home-anchor");
      rail.removeAttribute("data-more-left");
      rail.removeAttribute("data-more-right");
      setCurrent(null);
    }
  }
  if (media.addEventListener) media.addEventListener("change", syncViewport);
  else media.addListener(syncViewport);
  if (media.matches) syncViewport();
}());
