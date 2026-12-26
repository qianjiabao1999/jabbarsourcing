import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (file) => readFileSync(root + file, "utf8");
const version = "locations-20261226b";
const template = read("scripts/store-map/section.html").trim();
const locations = JSON.parse(read("scripts/store-map/locations.json"));
const [header, ...rows] = read("scripts/store-map/labels.tsv")
  .trim()
  .split(/\r?\n/)
  .map((row) => row.split("\t"));
const languages = header.slice(1);
assert.deepEqual(languages, ["zh", "en", "es", "ar", "fr", "pt", "ru", "de", "it", "tr"]);
assert.equal(new Set(rows.map((row) => row[0])).size, rows.length);
assert.equal(new Set(locations.map((row) => row.id)).size, locations.length);
for (const row of rows) {
  assert.equal(row.length, header.length, row[0]);
  assert(row.every(Boolean), row[0]);
}
const escape = (value) =>
  String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
const asset = (file) => "/assets/store-map/" + file + "?v=" + version;

function section(language) {
  const t = Object.fromEntries(rows.map((row) => [row[0], row[header.indexOf(language)]]));
  const label = (key) => {
    assert(Object.hasOwn(t, key), "缺少词条：" + key);
    return t[key];
  };
  // 同一份门店表生成静态目录、互动地图和层级路径；坐标仅到城市/区县。
  const lists = [false, true].map((domestic) =>
    locations
      .filter((r) => r.group.startsWith("cn-") === domestic)
      .map(({ id, group, at, dir, name, city, region, branch }) => {
        const keys = [domestic && "china", group, region, city, id, branch].filter(Boolean);
        const path = keys.map(label);
        return {
          id,
          group,
          at,
          dir,
          name,
          path,
          sub: city || region ? label(city || region) : "",
          branch: branch ? label(branch) : "",
        };
      }),
  );
  const directory = lists
    .map((stores, i) => {
      const items = stores.map((r) => "    <li>" + escape(r.path.join(" · ")) + "</li>");
      return [
        "   <div><strong>" + escape(i ? t.domestic : t.world) + "</strong><ul>",
        ...items,
        "   </ul></div>",
      ].join("\n");
    })
    .join("\n");
  const config = JSON.stringify({ language, version, t, lists }).replaceAll("<", "\\u003c");
  return template.replace(/@@([\w-]+)@@/g, (_, key) => {
    if (key === "directory") return directory;
    if (key === "config") return config;
    return escape(label(key));
  });
}

for (const language of languages) {
  const file = (language === "zh" ? "" : language + "/") + "index.html";
  const original = read(file);
  const css = '    <link rel="stylesheet" href="' + asset("map.min.css") + '" />';
  const js = '    <script src="' + asset("locator.js") + '" defer></script>';
  const block =
    ["<!-- store-map:start -->", section(language), "<!-- store-map:end -->"]
      .join("\n")
      .split("\n")
      .map((line) => (line ? "          " + line : ""))
      .join("\n") + "\n\n";
  const anchor = '          <section class="work-process container-wide"';
  const source = original
    .replace(/^          <!-- store-map:start -->[\s\S]*?<!-- store-map:end -->\n\n/m, "")
    .replace(/^    <(?:link|script) [^\n]*?\/assets\/store-map\/(?:locator\.js|map\.min\.css)[^\n]*\n/gm, "");
  assert.equal(source.split(anchor).length, 2, file);
  assert.equal(source.split("styles.min.css?v=").length, 2, file);
  const html = source
    .replace(/^    <link rel="stylesheet" [^\n]+styles\.min\.css[^\n]+$/m, (line) => [line, css, js].join("\n"))
    .replace(anchor, () => block + anchor);
  assert(html.includes(css) && html.includes(js));
  assert.equal(html.split('id="store-network"').length, 2, file);
  if (original !== html) writeFileSync(root + file, html);
}
await build({
  entryPoints: [root + "scripts/store-map/locator.js"],
  outfile: root + "assets/store-map/locator.js",
  minify: true,
  target: "es2020",
  charset: "utf8",
});
execFileSync(
  root + "node_modules/.bin/lightningcss",
  ["--minify", "--browserslist", "scripts/store-map/map.css", "-o", "assets/store-map/map.min.css"],
  { cwd: root, stdio: "inherit" },
);
console.log("门店地图构建完成：%d 种语言，%d 家门店。", languages.length, locations.length);
