import assert from "node:assert/strict";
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
  "cn-ah": ["guangde"],
  "cn-zj": ["yiwu"],
  "cn-hb": ["hanchuan", "qichun"],
  "cn-js": ["yancheng"],
  "cn-jx": ["jian"],
  "cn-sh": ["songjiang"],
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
  const { language, t, lists, version } = JSON.parse(part.match(/class="locator-data">([^<]*)<\/script>/)[1]);
  assert.equal(language, locale);
  assert.deepEqual(
    lists.map((list) => list.length),
    [3, 7],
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
      assert(
        local ? lon > 113 && lon < 122 && lat > 26 && lat < 34 : lon > 8 && lon < 45 && lat > -9 && lat < 42,
      );
    }
  }
  const branches = Object.fromEntries(lists.flat().map((row) => [row.id, row.path]));
  assert.deepEqual(branches.qichun, [t.china, t["cn-hb"], t.huanggang, t.qichun]);
  assert.deepEqual(branches.hanchuan, [t.china, t["cn-hb"], t.xiaogan, t.hanchuan]);
  assert.deepEqual(branches.tbilisi, [t.ge, t.tbilisi, t.capital]);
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
