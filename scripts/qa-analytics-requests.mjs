import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

// 页面已插入脚本时，Playwright 的两个拦截回调可能还没到达 Node。
// 等本次实际请求，不重试点击，也不依赖供应商响应（含主动拦截失败场景）。
const providers = ["https://www.googletagmanager.com/gtag/js?", "https://www.clarity.ms/tag/"];

export async function waitForAnalyticsRequests(requests, label, start = 0) {
  const deadline = performance.now() + 3500;
  const missing = () => providers.filter(prefix => !requests.slice(start).some(url => url.startsWith(prefix)));
  while (missing().length && performance.now() < deadline) await delay(20);
  assert.deepEqual(missing(), [], `${label}：授权后未观测到两家统计服务的脚本请求`);
}
