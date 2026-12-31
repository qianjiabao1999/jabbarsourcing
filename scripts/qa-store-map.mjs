import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = new URL(process.env.BASE_URL || "http://127.0.0.1:4173").origin;
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const views = ["world", "cn"];
const settle = (page) =>
  page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });

async function geometry(page, scope, label) {
  await settle(page);
  const result = await page.locator("#store-network").evaluate((root) => {
    const view = root.querySelector(".locator-viewport").getBoundingClientRect();
    const visible = (el) => el.getBoundingClientRect().width > 0;
    const tags = [...root.querySelectorAll(".locator-tag")].filter(visible);
    const controls = [...root.querySelectorAll(".locator-reset,.locator-source,.locator-zoom")];
    const issues = [];
    for (const button of root.querySelectorAll(".locator-reset,.locator-zoom button")) {
      const { width, height } = button.getBoundingClientRect();
      if (width < 44 || height < 44) issues.push(["地图按钮触控范围过小", width, height]);
    }
    const overlap = (a, b) =>
      Math.min(a.right, b.right) > Math.max(a.left, b.left) + 1 &&
      Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) + 1;
    for (const [index, tag] of tags.entries()) {
      const r = tag.getBoundingClientRect();
      const name = tag.parentElement.dataset.store;
      if (r.x < view.x - 1 || r.y < view.y - 1 || r.right > view.right + 1 || r.bottom > view.bottom + 1)
        issues.push(name + " clipped");
      for (const other of [...controls, ...tags.slice(index + 1)]) {
        if (overlap(r, other.getBoundingClientRect()))
          issues.push([name, other.parentElement.dataset.store || other.className]);
      }
    }
    for (const node of root.querySelectorAll("button,.locator-route,.locator-groups,.locator-source")) {
      if (visible(node) && node.scrollWidth > node.clientWidth + 2) issues.push(node.className + " overflow");
    }
    if (document.documentElement.scrollWidth > innerWidth + 1) issues.push("page overflow");
    return { tags: tags.length, issues };
  });
  assert.equal(result.tags, scope ? 12 : 4, label);
  assert.deepEqual(result.issues, [], label);
}

async function pinTargets(root, label) {
  const misses = await root.locator(".locator-viewport").evaluate(view => {
    view.scrollIntoView({ block: "center", behavior: "instant" });
    const targets = [...view.querySelectorAll(".locator-spot,.locator-tag")];
    const missed = targets.filter(button => {
      const box = button.getBoundingClientRect();
      const target = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return !box.width || !box.height || !button.parentElement.contains(target);
    });
    return { count: targets.length, ids: missed.map(b => b.parentElement.dataset.store + " " + b.className) };
  });
  assert.deepEqual(misses, { count: 24, ids: [] }, label + " 每个点位及标签中心必须命中本店");
}

async function run(browser, engine, phone, lang) {
  const id = engine + " " + lang + (phone ? " 手机" : " 电脑");
  const width = phone ? 390 : 1440;
  const page = await browser.newPage({
    viewport: { width, height: phone ? 844 : 920 },
    isMobile: phone,
    hasTouch: phone,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const errors = [],
    downloads = [],
    external = [];
  page.setDefaultTimeout(8500);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().startsWith(base + "/assets/store-map/")) errors.push(r.status());
  });
  await page.route("**/*", (route) => {
    const r = route.request(),
      url = new URL(r.url());
    if (["blob:", "data:"].includes(url.protocol)) return route.continue();
    if (r.method() !== "GET" || url.origin !== base) {
      if (url.hostname.includes("openfreemap.org")) external.push(url.hostname);
      return route.abort();
    }
    if (url.pathname === "/api/consent-region")
      return route.fulfill({ json: { policy: "quiet-denied", gpc: true } });
    if (url.pathname.startsWith("/assets/store-map/")) {
      downloads.push(url.pathname);
      // 在 CI 主动模拟运行库不可达，目录和本地概览必须始终可用。
      if (url.pathname.includes("maplibre-gl-")) return route.abort();
    }
    return route.continue();
  });
  try {
    const response = await page.goto(base + (lang === "zh" ? "/" : "/" + lang + "/"), {
      waitUntil: "domcontentloaded",
    });
    assert.equal(response.status(), 200, id);
    const root = page.locator("#store-network");
    await root.locator(".locator-card").waitFor();
    const { language, t, lists, counts } = await root
      .locator(".locator-data")
      .evaluate((el) => JSON.parse(el.textContent));
    assert.equal(language, lang, id);
    assert.equal(await root.evaluate((el) => getComputedStyle(el).direction), lang === "ar" ? "rtl" : "ltr", id);
    const overviewReady = async () => {
      await page.waitForFunction(() => {
        const img = document.querySelector(".locator-overview img");
        return img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
      });
      await root.locator(".locator-overview img").evaluate((img) => img.decode());
    };
    const checkTab = async (scope) => {
      const tab = root.locator("[data-view=" + views[scope] + "]");
      await tab.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      if (phone) await tab.tap();
      else await tab.click();
      assert.equal(await tab.getAttribute("aria-pressed"), "true", id);
      assert.equal(await tab.locator("span").textContent(), scope ? "12" : "4", id);
      assert.equal(await root.locator(".locator-head").count(), scope ? 10 : 4, id);
      assert.equal(await root.locator(".locator-leaf").count(), scope ? 12 : 4, id);
      await root
        .locator(".locator-viewport")
        .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await overviewReady();
      assert.equal(await root.locator(".loc-flag").count(), scope ? 0 : 8, id);
      if (!scope) {
        for (const code of ["ao", "ng", "ge", "mg"]) {
          for (const area of [".locator-head", ".locator-tag"]) {
            const flag = root.locator(area + ' .loc-flag[src*="/' + code + '.svg"]');
            assert.equal(await flag.count(), 1, id);
            await flag.evaluate((img) => img.decode());
          }
        }
      }
      await geometry(page, scope, id + " " + views[scope]);
    };
    await settle(page);
    const top = await root.evaluate((el) => el.getBoundingClientRect().top - innerHeight);
    if (top > 480) assert(!downloads.some((s) => s.includes("/overviews/")), id + " 首屏不抢载门店概览");
    await root
      .locator(".locator-viewport")
      .evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await overviewReady();
    assert.deepEqual(
      downloads.filter((s) => s.includes("/overviews/")),
      ["/assets/store-map/overviews/world" + (phone ? "-s" : "") + "-" + lang + ".webp"],
      id,
    );
    await checkTab(1);
    await checkTab(0);
    assert(!downloads.some((s) => /maplibre|rtl-|style\.js/.test(s)), id + " 仅查看概览不应请求交互运行库");
    const reset = root.locator(".locator-reset");
    for (const [scope, rows] of lists.entries()) {
      if (scope) await checkTab(scope);
      for (const w of phone ? [320, 360, 390, 430] : [768, 1024, 1280, 1440]) {
        await page.setViewportSize({ width: w, height: phone ? 844 : 920 });
        await geometry(page, scope, id + " " + views[scope] + " " + w);
        if (phone && scope) await pinTargets(root, id + " " + w);
      }
      // 检查大屏触摸、横屏以及首尾两城；在短横屏滚动至选中门店后的实际命中另测。
      if (phone && scope) {
        for (const [w, h] of [[667, 375], [844, 390], [768, 1024], [820, 1180]]) {
          await page.setViewportSize({ width: w, height: h });
          await geometry(page, scope, id + " " + w + "×" + h);
          if (h > w) await pinTargets(root, id + " " + w);
        }
      }
      // Linux 与 macOS 的系统字宽不同。复现第八家店加入后蕲春、顺昌相撞的宽度，
      // 同时保留上方原站字体、全部语种和下方逐店点击的验收。
      if (phone && scope && lang === "en") {
        const font = await page.addStyleTag({ content: "#store-network *{font-family:Arial,sans-serif!important}" });
        for (const w of [320, 359, 360, 361, 375]) {
          await page.setViewportSize({ width: w, height: 844 });
          await geometry(page, scope, id + " cn Arial " + w);
          await pinTargets(root, id + " Arial " + w);
        }
        await font.evaluate(el => el.remove());
      }
      await page.setViewportSize({ width, height: phone ? 844 : 920 });
      for (const [i, row] of rows.entries()) {
        const marker = root.locator('.locator-pin[data-store="' + row.id + '"] .locator-tag');
        const group = root.locator('[data-group="' + row.group + '"]');
        const leaf = root.locator('.locator-leaf[data-store="' + row.id + '"]');
        const verify = async () => {
          assert.equal(await marker.getAttribute("aria-pressed"), "true", id + row.id);
          assert.equal(await group.getAttribute("aria-expanded"), "true", id + row.id);
          assert.equal(await leaf.getAttribute("aria-pressed"), "true", id + row.id);
          assert.equal(
            await root.locator(".locator-route span").textContent(),
            row.path.join(lang === "ar" ? "‹" : "›"),
            id + row.id,
          );
          assert.equal(
            await root.locator(".locator-leaf:visible").count(),
            ["cn-hb", "cn-sd"].includes(row.group) ? 2 : 1,
            id + row.id,
          );
        };
        if (i === 0) {
          await marker.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
          if (phone) await marker.tap();
          else await marker.click();
          await root.locator(".locator-loading button").waitFor();
          assert.equal(await root.locator(".locator-loading button").textContent(), t.retry, id);
          if (phone) {
            await page.setViewportSize({width: 320, height: 568});
            await geometry(page, scope, id + " 详图失败提示不能挤住标记");
            await page.setViewportSize({width, height: 844});
          }
        } else if (["antananarivo", "shunchang", "linyi", "dongying", "urumqi", "luoyang"].includes(row.id)) {
          if (phone) await marker.tap();
          else await marker.click();
        } else await marker.evaluate((el) => el.click());
        await verify();
        if (row.id === "antananarivo" && phone) {
          await page.setViewportSize({ width: 320, height: 568 });
          await geometry(page, scope, id + " 塔那那利佛四级路径");
          const city = root.locator(".locator-route bdi").nth(2);
          assert.equal(await city.evaluate(el => {
            const range = document.createRange();
            range.selectNodeContents(el.lastChild);
            return range.getClientRects().length;
          }), 1, id + " 城市名不可从中间断行");
          await page.setViewportSize({ width, height: 844 });
        }
        await reset.evaluate((el) => el.click());
        assert.equal(await root.locator(".locator-leaf:visible").count(), 0, id);
        const summary = root.locator(".locator-route small");
        assert.equal(await summary.textContent(), counts[rows.length] + " · " + t.cityOnly, id);
        await group.evaluate((el) => el.click());
        assert(await leaf.isVisible(), id + row.id);
        const size = rows.filter(r => r.group === row.group).length;
        assert.equal(await summary.textContent(), counts[size] + " · " + t.cityOnly, id + row.group);
        if (phone && row.id === "shunchang") {
          // 从目录选择最南端的门店；详图不可用时，提示条不得挤掉概览上的目标。
          for (const [w, h] of [[568, 320], [812, 375]]) {
            await page.setViewportSize({width: w, height: h});
            await geometry(page, scope, id + " 横屏 " + w);
            await leaf.tap();
            await root.locator(".locator-loading button").waitFor();
            await page.waitForFunction(() => {
              const pin = document.querySelector('.locator-pin[data-store="shunchang"]');
              return [".locator-tag", ".locator-spot"].every(s => {
                const el = pin.querySelector(s), r = el.getBoundingClientRect();
                return r.width > 0 && el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
              });
            }, null, {timeout: 3000});
            await verify();
          }
          await page.setViewportSize({width, height: 844});
        } else await leaf.evaluate((el) => el.click());
        await verify();
        await reset.evaluate((el) => el.click());
      }
    }
    assert(
      downloads.some((s) => s.includes("maplibre-gl-")),
      id,
    );
    const tab = (scope) => root.locator("[data-view=" + scope + "]").click();
    const city = async (store) => {
      const row = root.locator('.locator-leaf[data-store="' + store + '"]');
      await row.waitFor();
      assert.equal(await row.getAttribute("aria-pressed"), "true", id + store);
      assert.equal(await root.locator(".locator-pin[data-active=true]").getAttribute("data-store"), store, id);
    };
    const center = () => root.locator(".locator-viewport").evaluate((el) =>
      el.scrollIntoView({ block: "center", behavior: "instant" }));
    const pick = async (store) => {
      await center();
      await root.locator('.locator-pin[data-store="' + store + '"] .locator-tag').click();
      await city(store);
    };
    await pick("songjiang");
    await tab("world");
    await pick("kano");
    await tab("cn");
    await city("songjiang");
    await tab("world");
    await tab("world");
    await city("kano");
    await reset.click();
    assert.equal(await root.locator(".locator-leaf[aria-pressed=true]").count(), 0, id);
    await pick("tbilisi");
    await tab("cn");
    await pick("qichun");
    await center();
    const home = new URL(page.url());
    await page.locator('header.site-nav a[href="inquiry/"]:visible').click();
    await page.waitForURL(new URL("inquiry/", home).href);
    if (phone) {
      const back = page.locator("a.site-nav-mobile-return-home:visible");
      assert.equal(await back.getAttribute("href"), "../#store-network", id);
      await back.click();
      await page.waitForURL(home.href + "#store-network");
    } else await page.goBack();
    await city("qichun");
    await page.waitForFunction(() => window.jabbarHomeReading() === "store-network");
    await tab("world");
    await city("tbilisi");
    await center();
    await page.locator(".site-nav-language:visible summary").click();
    const target = (lang === "zh" ? "/en/" : "/") + "#store-network";
    await page.locator('.site-nav-language:visible a[href="' + target + '"]').click();
    await page.waitForURL(base + target);
    await city("tbilisi");
    await tab("cn");
    await city("qichun");
    // 双重后退时，即使浏览器没有恢复 history.state，不同页面也不能复用最后一个城市。
    if (lang === "zh" || lang === "ar") {
      await pick("songjiang");
      await center();
      await page.locator('header.site-nav a[href="inquiry/"]:visible').click();
      await page.waitForURL(new URL("inquiry/", base + target).href);
      await page.goBack();
      await city("songjiang");
      await page.goBack();
      await city("tbilisi");
      await page.goForward();
      await city("songjiang");
    }
    assert.deepEqual(external, [], id);
    assert.deepEqual(errors, [], id);
  } finally {
    await page.close();
  }
}

// 验证同一标签页内的重试：首次样式、首次阿拉伯语插件分别失败。
// 在 WebGL 初始化之前停下，不依赖公开瓦片服务或 CI 的 GPU。
async function retryModules(browser) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    reducedMotion: "reduce",
    serviceWorkers: "block",
  });
  const urls = [];
  let styles = 0,
    plugin = 0;
  try {
    await page.route("**/*", (r) => {
      const url = new URL(r.request().url());
      if (url.protocol === "blob:") return r.continue();
      if (url.origin !== base || r.request().method() !== "GET") return r.abort();
      if (url.pathname === "/api/consent-region")
        return r.fulfill({ json: { policy: "quiet-denied", gpc: true } });
      if (url.pathname === "/assets/store-map/style.js") {
        urls.push(url.href);
        if (++styles === 1) return r.abort();
      }
      if (url.pathname.endsWith("/rtl-0.3.0.js") && ++plugin === 1) return r.abort();
      return r.continue();
    });
    await page.addInitScript(() => {
      window.maplibregl = {
        setRTLTextPlugin: async (url) => {
          if (!url.startsWith("blob:")) throw Error("未先读完本地插件");
          window.rtlBytes = (await (await fetch(url)).blob()).size;
        },
        Map: class {
          constructor() {
            window.attempted = true;
            throw Error("WebGL unavailable");
          }
        },
      };
    });
    await page.goto(base + "/ar/#store-network", { waitUntil: "domcontentloaded" });
    const root = page.locator("#store-network");
    await root.locator(".locator-pin[data-store=kano] .locator-tag").evaluate((el) => el.click());
    const retry = root.locator(".locator-loading button");
    for (const stage of [1, 2]) {
      await retry.waitFor({ timeout: 9000 });
      assert.equal(styles, stage);
      assert.equal(plugin, stage - 1);
      await retry.evaluate((el) => el.click());
    }
    await page.waitForFunction(() => window.attempted, null, { timeout: 9000 });
    assert.notEqual(urls[0], urls[1]);
    assert.equal(plugin, 2);
    assert(await page.evaluate(() => window.rtlBytes > 100000));
    assert.equal(await root.locator(".locator-leaf[aria-pressed=true]").getAttribute("data-store"), "kano");
    assert.equal(await root.locator(".locator-tag:visible").count(), 4);
  } finally {
    await page.close();
  }
}

// 不取外网瓦片。主动延后详图模块，验证首个镜头、累计缩放及非地图位置刷新。
async function delayedZoom(browser,phone) {
  const page=await browser.newPage({viewport:{width:phone?390:1440,height:phone?844:900},reducedMotion:"reduce"});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  let resume;
  const ready=new Promise(resolve=>{resume=resolve});
  try {
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==base||route.request().method()!=="GET")return route.abort();
      if(url.pathname==="/api/consent-region")return route.fulfill({json:{policy:"quiet-denied",gpc:true}});
      if(url.pathname==="/assets/store-map/style.js")await ready;
      return route.continue();
    });
    await page.addInitScript(()=>{
      window.maplibregl={Map:class {
        on(type, fn){if(type === "error") window.failMap = () => fn({error:new Error("模拟详图中断")})}
        resize(){} remove(){}
        touchZoomRotate={disableRotation(){}};
        getCanvas(){return document.createElement("canvas")}
        getCenter(){return {toArray:()=>window.camera.center}}
        getZoom(){return window.camera.zoom}
        jumpTo(pose){window.camera=pose}
      }};
    });
    await page.goto(base+"/",{waitUntil:"domcontentloaded"});
    const root=page.locator("#store-network"),city=phone?"qichun":"tbilisi";
    await root.locator(".locator-viewport").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    if(phone)await root.locator('[data-view="cn"]').click();
    const marker=root.locator('.locator-pin[data-store="'+city+'"] .locator-tag');
    await marker.click();
    const plus=root.locator(".locator-zoom button").first();
    await plus.click();await plus.click();
    // 引擎还没就绪时离开当前图层，切回后仍要执行两次缩放，而且只能执行一次。
    const scope=value=>root.locator('[data-view="'+value+'"]').click();
    await scope(phone?"world":"cn");
    await scope(phone?"cn":"world");
    assert.equal(await marker.getAttribute("aria-pressed"),"true",city+" 延迟加载切换范围时保留城市");
    resume();
    await page.waitForFunction(()=>!!window.camera);
    const {lists}=await root.locator(".locator-data").evaluate(n=>JSON.parse(n.textContent));
    const camera=await page.evaluate(()=>window.camera);
    assert.deepEqual(camera.center,lists.flat().find(r=>r.id===city).at,city+" 提前放大不应落在总览");
    assert.equal(camera.zoom,phone?10.05:11,city+" 两次缩放均须生效");
    await page.evaluate(() => { window.failMap(); window.camera = null; });
    await root.locator(".locator-loading button").click();
    await page.waitForFunction(() => !!window.camera);
    assert.deepEqual(await page.evaluate(() => window.camera), camera, city + " 重试须保留中心及已应用的缩放");
    assert.equal(await marker.getAttribute("aria-pressed"), "true", city + " 重试须保持标记选中");
    await page.waitForFunction(()=>history.state?.jabbarStoreMapV1?.reading);
    await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
    await settle(page);
    assert.equal(await page.evaluate(()=>scrollY),0,city+" 刷新前确认已回到顶部");
    await page.reload();
    await settle(page);
    assert.equal(await marker.getAttribute("aria-pressed"),"true",city+" 刷新保留所选门店");
    assert.equal(await page.evaluate(()=>scrollY),0,city+" 已返回顶部，刷新不应跳回地图");
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(()=>[scrollY,history.scrollRestoration]),[0,"auto"],
      city+" 原生恢复结束后仍在顶部，正常历史滚动必须交还浏览器");
    // 如果点击后的延迟保存落在回顶之后，历史条目中的 reading 已经为 false。
    await root.locator(".locator-viewport").evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
    await settle(page);
    await root.evaluate(el=>{
      el.click();
      scrollTo({top:0,behavior:"instant"});
    });
    await page.waitForFunction(()=>history.state?.jabbarStoreMapV1?.reading === false);
    assert.equal(await page.evaluate(()=>scrollY),0,city+" 延迟保存后应在页首");
    await page.reload();
    await settle(page);
    assert.equal(await page.evaluate(()=>scrollY),0,city+" 回顶后才保存也不能跳回地图");
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(()=>[scrollY,history.scrollRestoration]),[0,"auto"]);
    assert.equal(await marker.getAttribute("aria-pressed"),"true",city+" 延迟保存后保留选择");
    assert.deepEqual(errors,[]);
  } finally {resume();await page.close()}
}

// 新入口会留下锚点。WebKit 刷新后可能在 pageshow 之后才开始原生平滑滚动。
async function anchoredReload(browser,phone) {
  const page=await browser.newPage({
    viewport:phone?{width:390,height:844}:{width:1440,height:900},
    hasTouch:phone,isMobile:phone,reducedMotion:"no-preference",serviceWorkers:"block",
  });
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  try {
    await page.route("**/*",route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.method()!=="GET"||url.origin!==base||url.pathname.includes("maplibre-gl-"))return route.abort();
      if(url.pathname==="/api/consent-region")return route.fulfill({json:{policy:"quiet-denied",gpc:true}});
      return route.continue();
    });
    for(const selectCity of [false,true]){
      await page.goto(base+"/");
      await page.click('.hero-store-links a[href="#store-network"]');
      await page.waitForFunction(()=>location.hash==="#store-network"&&window.jabbarMapReading?.());
      await page.waitForTimeout(700);
      if(selectCity){
        await page.click('.locator-pin[data-store="tbilisi"] .locator-tag');
        await page.waitForFunction(()=>history.state?.jabbarStoreMapV1?.views[0]?.id==="tbilisi");
      }
      await page.evaluate(()=>scrollTo({top:0,behavior:"instant"}));
      await settle(page);
      await page.reload();
      await settle(page);
      // 等待可能迟到的原生锚点滚动结束，避免只断言最初的零位置。
      await page.waitForTimeout(720);
      assert.equal(await page.evaluate(()=>scrollY),0,"离开地图后刷新，不能跟随旧锚点跳回");
      if(selectCity)assert.equal(await page.getAttribute('.locator-leaf[aria-pressed=true]',"data-store"),"tbilisi");
      await page.click(".site-nav-language:visible summary");
      assert.equal(await page.locator('.site-nav-language:visible a[lang^="en"]').evaluate(a=>a.hash),"",
        "页首刷新再切换语言，不能携带已离开的地图锚点");
    }
    assert.deepEqual(errors,[]);
  } finally {await page.close()}
}

// 真实概览、目录和重试交互，不向外网加载瓦片。模拟首图失败、过期回调和交互引擎失败。
async function mapRecovery(browser, phone) {
  const page = await browser.newPage({
    viewport: phone ? {width: 360, height: 640} : {width: 1366, height: 768},
    isMobile: phone, hasTouch: phone, reducedMotion: "reduce", serviceWorkers: "block",
  });
  page.setDefaultTimeout(8500);
  const errors = [], images = [];
  let attempts = 0, release;
  const gate = new Promise(resolve => { release = resolve; });
  page.on("pageerror", e => errors.push(e.message));
  try {
    await page.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== "GET" || url.origin !== base) return route.abort();
      if (url.pathname === "/api/consent-region")
        return route.fulfill({json: {policy: "quiet-denied", gpc: true}});
      if (url.pathname.startsWith("/assets/store-map/overviews/")) {
        images.push(url.href);
        if (images.length === 1 || images.length === 3) return route.abort();
      }
      if (url.pathname.includes("maplibre-gl-")) {
        if (++attempts === 3) await gate;
        return route.abort();
      }
      return route.continue();
    });
    await page.goto(base + "/#store-network");
    const root = page.locator("#store-network");
    const empty = root.locator(".locator-empty button");
    const detail = root.locator(".locator-loading button");
    const ready = () => page.waitForFunction(() => {
      const img = document.querySelector(".locator-overview img");
      return img?.naturalWidth && !img.hidden && !img.parentElement.hidden;
    });
    await empty.waitFor();
    assert.equal(await root.locator(".locator-tag:visible").count(), 0, "概览失败时不可留下悬空标记");
    assert.equal(attempts, 0, "概览失败不能自动下载详图");
    await empty.click();
    await ready();
    assert.equal(images.length, 2);
    assert.notEqual(images[0], images[1], "概览失败后须绕过旧的失败缓存");
    assert.equal(attempts, 0, "重试概览不能触发交互引擎");
    await root.evaluate(el => { window.oldMapImage = el.querySelector(".locator-overview img"); });
    await root.locator('[data-view="cn"]').click();
    await empty.waitFor();
    await page.evaluate(() => window.oldMapImage.dispatchEvent(new Event("load")));
    assert(await empty.isVisible(), "旧图加载完成不能掩盖当前图的失败");
    const selected = root.locator('.locator-leaf[data-store="qichun"]');
    await root.locator('[data-group="cn-hb"]').click();
    await detail.waitFor();
    await selected.click();
    await detail.waitFor();
    assert.equal(await selected.getAttribute("aria-pressed"), "true", "底图失败仍可用目录选择门店");
    await empty.click();
    await ready();
    await page.evaluate(() => window.oldMapImage.dispatchEvent(new Event("error")));
    assert.equal(await empty.isVisible(), false, "旧图的迟到错误不能遮住当前图");
    assert.equal(attempts, 2, "概览重试不得再次请求详图");
    assert.equal(images.length, 4);
    await geometry(page, 1, "详图降级后标记与控件");
    assert.equal(await selected.getAttribute("aria-pressed"), "true");
    assert(await detail.evaluate(button => {
      const r = button.getBoundingClientRect(), box = button.closest(".locator-viewport")?.getBoundingClientRect();
      return box && r.top >= box.top && r.bottom <= box.bottom && r.height >= 44 &&
        r.top >= document.querySelector("header.site-nav").getBoundingClientRect().bottom &&
        r.bottom <= innerHeight && button.contains(document.elementFromPoint((r.left + r.right)/2, (r.top + r.bottom)/2));
    }), "详图失败重试须位于屏内地图中且可点");
    await detail.evaluate(button => { button.click(); button.click(); });
    await root.locator(".locator-loading button").waitFor({state: "hidden"});
    release();
    await detail.waitFor();
    assert.equal(attempts, 3, "连按重试不重复加载引擎");
    assert.equal(await selected.getAttribute("aria-pressed"), "true", "重试不能重置所选城市");
    assert.deepEqual(errors, []);
  } finally {
    release();
    await page.close();
  }
}

// 只跟随键盘可见焦点；切屏时手动滚走后不得抢回目录。
async function foldDirectory(browser) {
  const spread = {width: 788, height: 835}, cover = {width: 318, height: 720};
  const page = await browser.newPage({
    viewport: spread, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block",
  });
  page.setDefaultTimeout(6500);
  try {
    await page.route("**/*", route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() !== "GET" || url.origin !== base || url.pathname.includes("maplibre-gl-")) return route.abort();
      if (url.pathname === "/api/consent-region")
        return route.fulfill({json: {policy: "quiet-denied", gpc: true}});
      return route.continue();
    });
    await page.goto(base + "/");
    const root = page.locator("#store-network");
    await root.locator(".locator-card").evaluate(el => el.scrollIntoView({block: "center", behavior: "instant"}));
    await root.locator('[data-view="cn"]').tap();
    const row = root.locator('[data-group="cn-sh"]');
    await root.locator('[data-group="cn-jx"]').focus();
    await page.keyboard.press(browser.browserType() === webkit && process.platform === "darwin" ? "Alt+Tab" : "Tab");
    const visibleFocus = () => row.evaluate(el => {
      const r = el.getBoundingClientRect();
      return el.matches(":focus-visible") && r.top >= document.querySelector("header.site-nav").getBoundingClientRect().bottom &&
        r.bottom <= innerHeight && el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    await settle(page);
    assert(await visibleFocus(), "展开状态下 Tab 应命中上海目录按钮");
    await page.setViewportSize(cover);
    await page.waitForTimeout(430);
    assert(await visibleFocus(), "折回后同一个键盘焦点必须可见");
    await page.setViewportSize(spread);
    await settle(page);
    // 切屏对齐窗口内主动滚到下一节，再反向折回。
    await page.evaluate(() => {
      window.dispatchEvent(new WheelEvent("wheel", {deltaY: 700}));
      document.querySelector("#how-it-works").scrollIntoView({block: "start", behavior: "instant"});
    });
    await page.waitForTimeout(420);
    await page.setViewportSize(cover);
    await page.waitForTimeout(420);
    assert.equal(await page.evaluate(() => window.jabbarHomeReading()), "how-it-works");
    assert.equal(await visibleFocus(), false, "已手动离开目录时不得抢回焦点");
  } finally {
    await page.close();
  }
}

const group = process.env.MAP_VIEW || "all";
assert(["phone", "desktop", "all"].includes(group));
const devices = group === "all" ? [true, false] : [group === "phone"];
for (const type of [chromium, webkit]) {
  const browser = await type.launch();
  try {
    await retryModules(browser);
    for (const phone of devices) await mapRecovery(browser, phone);
    if (devices.includes(true)) await foldDirectory(browser);
    for(const phone of devices)await delayedZoom(browser,phone);
    for(const phone of devices)await anchoredReload(browser,phone);
    for (const lang of locales) {
      for (const phone of devices) await run(browser, type.name(), phone, lang);
      console.log(
        "门店地图通过：%s %s %s",
        type.name(),
        lang,
        { phone: "手机", desktop: "电脑", all: "手机和电脑" }[group],
      );
    }
  } finally {
    await browser.close();
  }
}
