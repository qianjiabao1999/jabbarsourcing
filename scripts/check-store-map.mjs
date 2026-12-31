import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (file) => readFileSync(file, "utf8");
const locales = ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"];
const dir = "assets/store-map/";
const images = dir + "overviews/";
const files = [
  "LICENSES.txt",
  "ao.svg",
  "ge.svg",
  "mg.svg",
  "ng.svg",
  "maplibre-gl-5.15.0.js",
  "rtl-0.3.0.js",
  "map.min.css",
  "locator.js",
  "style.js",
];
const groups = {
  ao: ["luanda"],
  ng: ["kano"],
  ge: ["tbilisi"],
  mg: ["antananarivo"],
  "cn-ah": ["guangde"],
  "cn-zj": ["yiwu"],
  "cn-hb": ["hanchuan", "qichun"],
  "cn-js": ["yancheng"],
  "cn-jx": ["jian"],
  "cn-sh": ["songjiang"],
  "cn-fj": ["shunchang"],
  "cn-sd": ["linyi", "dongying"],
  "cn-xj": ["urumqi"],
  "cn-ha": ["luoyang"],
};
// 城市级参考点（联合国地名专家组城市目录 2214、1997、2411、2233），不是门店详细地址。
const additions = {
  linyi: [118.35, 35.05], dongying: [118.65, 37.43],
  urumqi: [87.6, 43.78], luoyang: [112.38, 34.67],
};
const expected = Object.values(groups).flat();
const credits = [
  "https://openfreemap.org/",
  "https://www.openmaptiles.org/",
  "https://www.openstreetmap.org/copyright",
];
assert.deepEqual(readdirSync(dir).sort(), [...files, "overviews"].sort());
for (const file of files) assert(read(dir + file).length > 100, file);
assert.equal(readdirSync(images).length, 4 * locales.length);
assert(!read(dir + "locator.js").includes("navigator.geolocation"));
assert.deepEqual(
  [...new Set([...read(dir + "style.js").matchAll(/https:\/\/([^\/"]+)/g)].map((m) => m[1]))],
  ["tiles.openfreemap.org"],
);
for (const locale of locales) {
  const path = locale === "zh" ? "." : locale;
  const html = read(join(path, "index.html"));
  const part = html.split("<!-- store-map:start -->")[1]?.split("<!-- store-map:end -->")[0];
  assert(part, locale);
  assert.match(
    html,
    /class="sourcing-gallery container-wide"[\s\S]*?<\/section>\s*<!-- store-map:start -->[\s\S]*?<!-- store-map:end -->\s*<section class="work-process container-wide"/,
  );
  assert.equal(html.split('id="store-network"').length, 2, locale);
  assert(!/@@\w+@@/.test(part));
  assert(
    !/<(?:link|script|img)[^>]+(?:src|href)="[^"]*(?:maplibre|openfreemap|overviews)/i.test(html),
    "不在页面初载预取地图引擎或详细地图",
  );
  const { language, t, lists, version, counts } = JSON.parse(part.match(/class="locator-data">([^<]*)<\/script>/)[1]);
  assert.equal(language, locale);
  assert.deepEqual(counts, {
    1: t.single, 2: t.pair, 4: t.stores.replace("{n}", 4),
    12: locale === "ar" ? "12 متجرًا" : t.stores.replace("{n}", 12),
  });
  assert.deepEqual(
    lists.map((list) => list.length),
    [4, 12],
  );
  assert.deepEqual(
    lists.flat().map((row) => row.id),
    expected,
  );
  assert.equal(part.match(/<li>/g).length, expected.length, "静态目录");
  for (const [key, ids] of Object.entries(groups)) {
    const local = key.startsWith("cn-");
    const rows = lists[Number(local)].filter((row) => row.group === key);
    assert.deepEqual(
      rows.map((row) => row.id),
      ids,
    );
    for (const row of rows) {
      assert.equal(row.path[Number(local)], t[key]);
      assert(row.path.includes(t[row.id]));
      assert(part.includes("<li>" + row.path.join(" · ") + "</li>"));
      if (local) assert.equal(row.path[0], t.china);
      assert(row.at.every(Number.isFinite) && row.at.length === 2);
      const [lon, lat] = row.at;
      if (key === "mg") assert.deepEqual(row.at, [47.53343, -18.90124], "塔那那利佛城市级坐标");
      else if (key === "cn-fj") assert.deepEqual(row.at, [117.805, 26.797], "顺昌县城级坐标");
      else if (additions[row.id]) {
        assert.deepEqual(row.at, additions[row.id], row.id + " 城市级坐标");
        assert.deepEqual(row.path, [t.china, t[key], t[row.id]]);
      } else assert(
        local ? lon > 113 && lon < 122 && lat > 26 && lat < 34 : lon > 8 && lon < 45 && lat > -9 && lat < 42,
      );
    }
  }
  const branches = Object.fromEntries(lists.flat().map((row) => [row.id, row.path]));
  assert.deepEqual(branches.qichun, [t.china, t["cn-hb"], t.huanggang, t.qichun]);
  assert.deepEqual(branches.shunchang, [t.china, t["cn-fj"], t.nanping, t.shunchang]);
  if (locale === "zh") assert.deepEqual(branches.shunchang, ["中国", "福建省", "南平市", "顺昌县"]);
  if (locale === "zh") {
    assert.deepEqual(branches.linyi, ["中国", "山东省", "临沂市"]);
    assert.deepEqual(branches.dongying, ["中国", "山东省", "东营市"]);
    assert.deepEqual(branches.urumqi, ["中国", "新疆维吾尔自治区", "乌鲁木齐市"]);
    assert.deepEqual(branches.luoyang, ["中国", "河南省", "洛阳市"]);
  }
  assert.deepEqual(branches.hanchuan, [t.china, t["cn-hb"], t.xiaogan, t.hanchuan]);
  assert.deepEqual(branches.tbilisi, [t.ge, t.tbilisi, t.capital]);
  assert.deepEqual(branches.antananarivo, [t.mg, t.analamanga, t.antananarivo, t.capital]);
  assert.equal(part.split("/" + dir + "mg.svg?v=" + version).length, 3, "门店目录与图钉均显示马达加斯加国旗");
  for (const credit of credits)
    assert(part.includes('href="' + credit + '"') && part.match(/rel="noopener" target="_blank"/g).length === 3);
  for (const file of ["map.min.css", "locator.js"])
    assert.equal(html.split("/" + dir + file + "?v=" + version).length, 2);
  for (const sibling of ["inquiry", "calculator", "store-planner"])
    assert(!read(join(path, sibling, "index.html")).includes(dir));
  for (const [scope, budget] of [
    ["world", 95],
    ["world-s", 42],
    ["cn", 400],
    ["cn-s", 125],
  ]) {
    const file = images + scope + "-" + locale + ".webp";
    const src = readFileSync(file);
    assert.equal(src.toString("ascii", 8, 12), "WEBP");
    assert(src.length > 10000 && src.length < budget * 1024, file);
  }
}
console.log("门店地图：十语首页位置、分级目录、国旗、署名、40 张概览和资源版本通过。");

// 直接执行发布用的事件处理逻辑。邻区始终能画出道路，不能把它当成目标城市已加载的证据。
const { clearControls, prepareMap } = await import("data:text/javascript;base64," + Buffer.from(read(dir + "style.js")).toString("base64"));
// 复现缩小后点中“查看全部”、放大、缩小。未受挡的镜头不应被主动拉回。
const reset = { offsetLeft:8, offsetWidth:102, offsetTop:9, offsetHeight:44 };
const zoom = { offsetLeft:221, offsetTop:282 };
for (const [x, y] of [[95, 29], [232, 303], [242, 349]]) {
  const points = [{x, y}, {x:136, y:200}];
  const [dx, dy] = clearControls(points, 274, 380, reset, zoom);
  const moved = points.map(p => ({x:p.x + dx, y:p.y + dy}));
  assert(moved.every(p => p.x >= 0 && p.x < 274 && p.y >= 0 && p.y < 380));
  assert.equal(clearControls(moved, 274, 380, reset, zoom), undefined);
  assert.deepEqual(points[0], {x, y});
}
assert.equal(clearControls([{x:136, y:200}], 274, 380, reset, zoom), undefined);
const city = [47.53343, -18.90124];
const center = [47.45, -18.9];
const cityTile = { z: 10, x: 647, y: 566 };
const centerTile = { z: 10, x: 646, y: 566 };
class TestMap extends EventEmitter {
  touchZoomRotate = { disableRotation() {} };
  zoom = 10.75;
  visible = true;
  loaded = true;
  getCanvas() { return {}; }
  getZoom() { return this.zoom; }
  getCenter() { return center; }
  getBounds() { return { contains: () => this.visible }; }
  isSourceLoaded(id) { return id === "openmaptiles" && this.loaded; }
  queryRenderedFeatures() { return [{ source: "openmaptiles", sourceLayer: "transportation" }]; }
}
const MercatorCoordinate = {
  fromLngLat([lon, lat]) {
    return { x: (lon + 180) / 360, y: (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 };
  },
};
const createMap = await prepareMap({ Map: TestMap, MercatorCoordinate }, "zh", { map: "地图", moveHint: "双指移动" });
function checkTiles(label, simulate, expected) {
  const results = [];
  const map = createMap({}, center, () => results.push("ready"), () => results.push("fail"), () => city);
  const error = (canonical, sourceId = "openmaptiles", name = "Error") =>
    map.emit("error", { sourceId, error: { name }, tile: { state: "errored", tileID: { canonical } } });
  const data = (canonical, state = "loaded", sourceId = "openmaptiles") =>
    map.emit("sourcedata", { sourceId, tile: { state, tileID: { canonical: { ...canonical } } } });
  simulate(map, error, data);
  assert.deepEqual(results, [], label + "：图块仍在加载，不应提前判定");
  map.emit("idle");
  assert.deepEqual(results, [expected], label);
}
checkTiles("塔那那利佛门店图块缺失", (map, error, data) => {
  error(cityTile);
  data(centerTile);
  data(cityTile, "loading");
  data(cityTile, "loaded", "ne2_shaded");
  map.loaded = false;
  map.emit("idle");
  map.loaded = true;
}, "fail");
checkTiles("视野中心图块缺失", (map, error) => error(centerTile), "fail");
checkTiles("非目标的边缘图块缺失", (map, error) => error({ ...cityTile, y: 567 }), "ready");
checkTiles("所选门店已移出视野", (map, error) => {
  error(cityTile);
  map.visible = false;
}, "ready");
checkTiles("背景图错误", (map, error) => error(cityTile, "ne2_shaded"), "ready");
checkTiles("取消请求", (map, error) => {
  error(cityTile, "openmaptiles", "AbortError");
  map.emit("error", { error: { name: "AbortError" } });
}, "ready");
checkTiles("缩放前的旧图层", (map, error) => {
  map.zoom = 9;
  error({ z: 9, x: 323, y: 283 });
  map.zoom = 10.75;
}, "ready");
checkTiles("门店和中心图块均已补齐", (map, error, data) => {
  error(cityTile);
  error(centerTile);
  data(cityTile);
  data(centerTile);
}, "ready");
console.log("门店地图：部分矢量图块失败、视野变化、取消、背景图和补载恢复通过。");
