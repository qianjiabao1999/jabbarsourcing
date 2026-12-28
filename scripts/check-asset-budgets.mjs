#!/usr/bin/env node

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gzipSync, constants } from "node:zlib";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const BUDGETS = {
  "assets/store-map/locator.js": 7 * 1024,
  "assets/store-map/map.min.css": 4 * 1024,
  "assets/site-enhancements.js": 15 * 1024,
  "assets/fold-focus.js": 1024,
  "assets/phone-home-navigation.js": 2 * 1024,
  "assets/phone-chapter-controls.js": 2 * 1024,
  "assets/calculator-numbers.js": 2 * 1024,
  "assets/calculator-purchase-template.js": 4 * 1024,
  "assets/faq-continuity.js": 2 * 1024,
  "assets/home-reading.js": 2 * 1024,
  "assets/quote-return.js": 3 * 1024,
  "assets/guide-quote-return.js": 2304,
  "assets/guide-language.js": 1536,
  "assets/order-volume.js": 4 * 1024,
  "assets/order-subtotals.js": 2 * 1024,
  "assets/estimate-report.js": 5 * 1024,
  "assets/calculator-language.js": 2 * 1024,
  "assets/container-visual.js": 4 * 1024,
  "assets/calculator-controls.js": 4 * 1024,
  "assets/calculator-focus.js": 1024,
  "assets/calculator-quote-choice.js": 2 * 1024,
  "assets/calculator-handoff.js": 2 * 1024,
  "assets/site-home-enhancements.js": 4 * 1024,
  "assets/site-footer-tools.js": 3 * 1024,
};

const IMAGE_BUDGETS = {
  "assets/container-40hq-shell-20260722.webp": 180 * 1024,
  "assets/container-cargo-stack-20260722e.webp": 320 * 1024,
};
const RESPONSIVE_IMAGE_BUDGETS = {
  "assets/jabbar-sourcing-mark-72.webp": 5 * 1024,
  "assets/jabbar-sourcing-mark-256.webp": 28 * 1024,
  "assets/container-cargo-stack-640.webp": 36 * 1024,
  "assets/container-cargo-stack-960.webp": 64 * 1024,
};

const results = [];
for (const [file, budget] of Object.entries(BUDGETS)) {
  const source = await readFile(resolve(ROOT, file));
  const gzipBytes = gzipSync(source, { level: constants.Z_BEST_COMPRESSION }).byteLength;
  assert(
    gzipBytes <= budget,
    `${file} is ${gzipBytes} gzip bytes; budget is ${budget}. Split page-specific behavior before raising the budget.`,
  );
  results.push(`${file} ${gzipBytes}/${budget}`);
}

for (const [file, budget] of Object.entries(IMAGE_BUDGETS)) {
  const source = await readFile(resolve(ROOT, file));
  assert(source.byteLength >= 20 * 1024, `${file} is unexpectedly empty`);
  assert(source.byteLength <= budget, `${file} is ${source.byteLength} bytes; budget is ${budget}.`);
  results.push(`${file} ${source.byteLength}/${budget}`);
}

for (const [file, budget] of Object.entries(RESPONSIVE_IMAGE_BUDGETS)) {
  const source = await readFile(resolve(ROOT, file));
  assert(source.byteLength > 1024 && source.byteLength <= budget, `${file}: responsive image budget exceeded or file empty`);
  assert.equal(source.toString("ascii", 8, 12), "WEBP", `${file}: not a WebP image`);
  results.push(`${file} ${source.byteLength}/${budget}`);
}
console.log(`Asset budgets passed: ${results.join(", ")}.`);
