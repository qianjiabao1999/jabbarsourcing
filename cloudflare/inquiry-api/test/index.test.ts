import {
  SELF,
  env as testEnv,
  reset,
  runDurableObjectAlarm,
  runInDurableObject,
} from "cloudflare:test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleRequest, type InquiryIdempotency } from "../src/index";
import { readInquiryAttachment } from "./read-inquiry-attachment";

const ALLOWED_ORIGIN = "https://www.jabbarsourcing.com";
const RECIPIENT = "qianjiabao1999@gmail.com";
const SENDER = "inquiry@jabbarsourcing.com";
const CLIENT_IP = "203.0.113.10";

interface MockOptions {
  turnstileResult?: Record<string, unknown>;
  turnstileStatus?: number;
  turnstileRawBody?: string;
  turnstileError?: Error;
  edgeRateLimitSuccess?: boolean;
  contactRateLimitSuccess?: boolean;
  emailFailures?: number;
  emailError?: Error & { code?: string };
}

interface TurnstileCall {
  url: string;
  method: string;
  contentType: string | null;
  body: Record<string, unknown>;
}

class MockRateLimit implements RateLimit {
  readonly keys: string[] = [];

  constructor(
    private readonly label: "edge" | "contact",
    private readonly success: boolean,
    private readonly trace: string[],
  ) {}

  async limit(options: RateLimitOptions): Promise<RateLimitOutcome> {
    this.trace.push(this.label);
    this.keys.push(options.key);
    return { success: this.success };
  }
}

class MockEmailBinding implements SendEmail {
  readonly sent: EmailMessageBuilder[] = [];
  attempts = 0;

  constructor(
    private failuresRemaining: number,
    private readonly failure: Error,
    private readonly trace: string[],
  ) {}

  send(message: EmailMessage): Promise<EmailSendResult>;
  send(message: EmailMessageBuilder): Promise<EmailSendResult>;
  async send(message: EmailMessage | EmailMessageBuilder): Promise<EmailSendResult> {
    this.trace.push("email");
    this.attempts += 1;
    if (this.failuresRemaining > 0) {
      this.failuresRemaining -= 1;
      throw this.failure;
    }
    if ("subject" in message) this.sent.push(message);
    return { messageId: `test-message-${this.attempts}` };
  }
}

function createEnv(options: MockOptions = {}): {
  env: Env;
  email: MockEmailBinding;
  edgeRateLimit: MockRateLimit;
  contactRateLimit: MockRateLimit;
  trace: string[];
  turnstileCalls: TurnstileCall[];
} {
  const trace: string[] = [];
  const turnstileCalls: TurnstileCall[] = [];
  const emailFailure =
    options.emailError ??
    Object.assign(new Error("delivery failed"), {
      code: "E_DELIVERY_FAILED",
    });
  const email = new MockEmailBinding(options.emailFailures ?? 0, emailFailure, trace);
  const edgeRateLimit = new MockRateLimit(
    "edge",
    options.edgeRateLimitSuccess ?? true,
    trace,
  );
  const contactRateLimit = new MockRateLimit(
    "contact",
    options.contactRateLimitSuccess ?? true,
    trace,
  );

  const turnstileService: Fetcher = {
    async fetch(input, init) {
      trace.push("turnstile");
      if (options.turnstileError) throw options.turnstileError;

      const bodyText = typeof init?.body === "string" ? init.body : "{}";
      turnstileCalls.push({
        url: input instanceof Request ? input.url : String(input),
        method: init?.method ?? (input instanceof Request ? input.method : "GET"),
        contentType: new Headers(init?.headers).get("Content-Type"),
        body: JSON.parse(bodyText) as Record<string, unknown>,
      });

      if (options.turnstileRawBody !== undefined) {
        return new Response(options.turnstileRawBody, {
          status: options.turnstileStatus ?? 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      return Response.json(
        options.turnstileResult ?? {
          success: true,
          action: "turnstile-spin-v1",
          hostname: "www.jabbarsourcing.com",
          "error-codes": [],
        },
        { status: options.turnstileStatus ?? 200 },
      );
    },
    connect() {
      throw new Error("connect is not used by this test");
    },
  };

  const env = {
    TURNSTILE_SITEVERIFY: turnstileService,
    INQUIRY_EMAIL: email,
    INQUIRY_EDGE_RATE_LIMIT: edgeRateLimit,
    INQUIRY_CONTACT_RATE_LIMIT: contactRateLimit,
    INQUIRY_IDEMPOTENCY: testEnv.INQUIRY_IDEMPOTENCY,
    ALLOWED_ORIGINS: "https://www.jabbarsourcing.com,https://jabbarsourcing.com",
    ALLOWED_HOSTNAMES: "www.jabbarsourcing.com,jabbarsourcing.com",
    INQUIRY_RECIPIENT: RECIPIENT,
    INQUIRY_FROM: SENDER,
    PRIVACY_VERSION: "2026-12-02",
  } satisfies Env;

  return {
    env,
    email,
    edgeRateLimit,
    contactRateLimit,
    trace,
    turnstileCalls,
  };
}

function createJulyEnv() {
  const context = createEnv();
  // 历史回归显式使用当时的配置；新版配置从不接受 7/12、7/18 或 7/19。
  Object.assign(context.env, { PRIVACY_VERSION: "2026-07-22" });
  return context;
}

function validPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    product: "Kitchen storage products",
    referenceUrl: "https://www.alibaba.com/product-detail/example-123.html",
    category: "Home and kitchen",
    quantity: "1,000 pcs",
    budget: "USD 5,000",
    market: "United States",
    contact: "buyer@example.com",
    company: "Example Buyer",
    note: "Trial order",
    locale: "en",
    sourcePath: "/en/inquiry/",
    privacyAcknowledged: true,
    privacyVersion: "2026-12-02",
    submissionId: "8f86cdd2-fcb8-4b39-9cc1-04ef23780243",
    turnstileToken: "test-turnstile-token",
    attribution: {
      landing_path: "/en/",
      referrer_host: "www.google.com",
      utm_source: "google",
      utm_medium: "cpc",
      utm_campaign: "summer_wholesale",
      utm_term: "yiwu sourcing",
      utm_content: "quote_cta",
    },
    ...overrides,
  };
}

async function testPayloadFingerprint(payload: Record<string, unknown>): Promise<string> {
  const canonicalPayload = JSON.stringify([
    payload.submissionId,
    payload.product,
    payload.referenceUrl,
    payload.category,
    payload.quantity,
    payload.budget,
    payload.market,
    payload.contact,
    payload.company,
    payload.note,
    payload.locale,
    payload.sourcePath,
    payload.privacyVersion,
    (payload.attribution as Record<string, unknown>).landing_path,
    (payload.attribution as Record<string, unknown>).referrer_host,
    (payload.attribution as Record<string, unknown>).utm_source,
    (payload.attribution as Record<string, unknown>).utm_medium,
    (payload.attribution as Record<string, unknown>).utm_campaign,
    (payload.attribution as Record<string, unknown>).utm_term,
    (payload.attribution as Record<string, unknown>).utm_content,
  ]);
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalPayload)),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

interface RequestOptions {
  origin?: string | null;
  clientIp?: string | null;
  contentType?: string | null;
  contentLength?: string;
}

function rawInquiryRequest(body: BodyInit, options: RequestOptions = {}): Request {
  const headers = new Headers();
  const origin = options.origin === undefined ? ALLOWED_ORIGIN : options.origin;
  const clientIp = options.clientIp === undefined ? CLIENT_IP : options.clientIp;
  const contentType = options.contentType === undefined ? "application/json" : options.contentType;

  if (origin !== null) headers.set("Origin", origin);
  if (clientIp !== null) headers.set("CF-Connecting-IP", clientIp);
  if (contentType !== null) headers.set("Content-Type", contentType);
  if (options.contentLength !== undefined) headers.set("Content-Length", options.contentLength);

  return new Request("https://worker.example/inquiry", {
    method: "POST",
    headers,
    body,
  });
}

function inquiryRequest(
  body: Record<string, unknown>,
  options: RequestOptions = {},
): Request {
  return rawInquiryRequest(JSON.stringify(body), options);
}

afterEach(async () => {
  vi.useRealTimers();
  await reset();
});

describe("询价 Excel 附件", () => {
  it.each([
    ["zh", "绿色收纳盒"], ["en", "Storage boxes"], ["es", "Cajas de almacén"],
    ["ar", "صناديق تخزين"], ["fr", "Boîtes de rangement"], ["pt", "Caixas de arrumação"],
    ["ru", "Ящики для хранения"], ["de", "Grüne Aufbewahrungsboxen"], ["it", "Scatole per l’ordine"],
    ["tr", "Yeşil düzenleme kutuları"],
  ] as const)("%s：一次询价一份可编辑的工作簿，编号与回执、邮件一致", async (locale, name) => {
    const context = createEnv();
    const note = "+00123 < & > \" ' 📦\n第二行\t保留\n" + "n".repeat(1440);
    const estimate = "总体积：65.2 m³\n" + "a".repeat(4080);
    const referenceUrl = "https://example.com/p?x=1&y=" + "r".repeat(471);
    const product = "=1+2 " + name + " _x0041_";
    const payload = validPayload({ locale, sourcePath: locale === "zh" ? "/inquiry/" : "/" + locale + "/inquiry/",
      product, company: name + " & Co.", contact: "+001234567890", category: name, referenceUrl,
      quantity: "000042", budget: "EUR 1.240,00", market: name + " 市场", note, estimate });
    const response = await handleRequest(inquiryRequest(payload), context.env);
    expect(response.status).toBe(201);
    const result = await response.json() as { requestId: string };
    expect(result.requestId).toMatch(/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i);
    expect(result.requestId).not.toBe(payload.submissionId);
    expect(context.email.sent).toHaveLength(1);
    const mail = context.email.sent[0]!;
    expect(mail.to).toBe(RECIPIENT);
    const { fields, sheet } = readInquiryAttachment(mail, result.requestId);
    expect(Object.fromEntries(fields)).toMatchObject({
      客户语言: locale, 姓名或公司: payload.company, 联系方式: payload.contact, 产品: product,
      产品链接: referenceUrl, 产品类别: name, 数量: "000042", 预算: payload.budget, 目标市场: payload.market,
      客户备注: note, 计算器估算: estimate, 负责人: "", 报价: "", 跟进状态: "",
    });
    const received = fields.get("接收时间（UTC）");
    expect(received).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(mail.text).toContain("Received: " + received);
    for (const hidden of [String(payload.submissionId), "test-turnstile-token", "summer_wholesale", CLIENT_IP]) {
      expect(sheet).not.toContain(hidden);
    }
  });

  it("可选项和跟进项未填时是空单元格，不会伪造客户数据", async () => {
    const context = createEnv();
    const optional = ["company", "referenceUrl", "category", "quantity", "budget", "market", "note", "estimate"];
    const payload = validPayload(Object.fromEntries(optional.map(key => [key, ""])));
    const response = await handleRequest(inquiryRequest(payload), context.env);
    expect(response.status).toBe(201);
    const result = await response.json() as { requestId: string };
    const { fields } = readInquiryAttachment(context.email.sent[0]!, result.requestId);
    for (const label of ["姓名或公司", "产品链接", "产品类别", "数量", "预算", "目标市场", "客户备注", "计算器估算", "负责人", "报价", "跟进状态"]) {
      expect(fields.get(label)).toBe("");
    }
  });
});

describe("inquiry Worker security regressions", () => {
  it("serves health and enforces CORS through the real SELF entrypoint", async () => {
    const health = await SELF.fetch("https://worker.example/health");
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({
      ok: true,
      service: "jabbar-sourcing-inquiry-api",
      version: "1.5.0",
    });

    const allowed = await SELF.fetch("https://worker.example/inquiry", {
      method: "OPTIONS",
      headers: { Origin: ALLOWED_ORIGIN },
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("Access-Control-Allow-Origin")).toBe(ALLOWED_ORIGIN);
    expect(allowed.headers.get("Access-Control-Allow-Headers")).toBe("Content-Type");
    expect(allowed.headers.get("Access-Control-Allow-Methods")).toBe("POST, OPTIONS");
    expect(allowed.headers.get("Access-Control-Expose-Headers")).toBe("Retry-After");
    expect(allowed.headers.get("Vary")).toBe("Origin");

    const denied = await SELF.fetch("https://worker.example/inquiry", {
      method: "OPTIONS",
      headers: { Origin: "https://attacker.example" },
    });
    expect(denied.status).toBe(403);
    expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("runs the edge limiter before Turnstile and stops immediately when denied", async () => {
    const context = createEnv({ edgeRateLimitSuccess: false });
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(context.trace).toEqual(["edge"]);
    expect(context.edgeRateLimit.keys).toHaveLength(1);
    expect(context.edgeRateLimit.keys[0]).toMatch(/^edge:[0-9a-f]{32}$/);
    expect(context.contactRateLimit.keys).toHaveLength(0);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it("拒绝明显错误的联系方式，保留国际电话、微信及多个联系渠道", async () => {
    for (const contact of ["---", "123", "buyer@@example.invalid", "contact@", "a@.invalid", "WhatsApp: +", "WhatsApp: 12", "Email:", "微信：", "微信", "N/A", "Tel +58", "واتساب: ١٢"]) {
      const ctx = createEnv();
      const response = await handleRequest(inquiryRequest(validPayload({ contact, submissionId: crypto.randomUUID() })), ctx.env);
      expect(response.status).toBe(400);
      expect(ctx.email.attempts).toBe(0);
    }
    for (const contact of ["wx_buyer-8", "+86 123 4567 8901", "buyer+1@example.invalid", "buyer@example.invalid; 微信：buyer_zh", "测试@例子.公司", "Buyer (buyer@example.com)", "微信：buyer_zh", "WhatsApp: +1 202 555 0124"]) {
      const ctx = createEnv();
      const response = await handleRequest(inquiryRequest(validPayload({ contact, submissionId: crypto.randomUUID() })), ctx.env);
      expect(response.ok).toBe(true);
      expect(ctx.email.attempts).toBe(1);
    }
  });

  it("单独检查每项联系方式，支持中英文分隔符和邮箱地址中的斜线", async () => {
    for (const contact of ["1234／","１２３４＋","buyer＠example","buyer@example.org；bad＠example",
      "+1 202 555 0131 / buyer@","qa@example.org／1234","x"]) {
      const ctx = createEnv();
      const response = await handleRequest(inquiryRequest(validPayload({contact})),ctx.env);
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({error:"invalid_contact"});
      expect(ctx.email.attempts).toBe(0);
    }
    for (const [contact,delivered] of [
      ["sales/eu@example.org／+1 202 555 0131","sales/eu@example.org,+1 202 555 0131"],
      ["buyer@example.org、sales/eu@example.org","buyer@example.org、sales/eu@example.org"],
      ["buyer@example.org|sales/eu@example.org","buyer@example.org|sales/eu@example.org"],
      ["buyer＠example.org；微信：buyer_zh","buyer@example.org；微信：buyer_zh"],
      ["+12025550131/qa@example.org","+12025550131/qa@example.org"]
    ]) {
      const ctx = createEnv();
      const response = await handleRequest(inquiryRequest(validPayload({contact,submissionId:crypto.randomUUID()})),ctx.env);
      expect(response.status).toBe(201);
      expect(ctx.email.sent[0]?.text).toContain(delivered);
    }
  });

  it("跨版本重试沿用全角联系方式的原指纹，仅在投递时将全角符号转正", async () => {
    const ctx = createEnv();
    const raw = validPayload({ contact:"sales/eu＠example.org／+12025550131" });
    const initial = await handleRequest(inquiryRequest(raw),ctx.env);
    expect(initial.status).toBe(201);
    const { requestId } = await initial.json() as { requestId:string };
    const stub = testEnv.INQUIRY_IDEMPOTENCY.getByName(String(raw.submissionId));
    expect(await stub.getStatus(await testPayloadFingerprint(raw))).toMatchObject({state:"sent",requestId});
    const receipt = await handleRequest(inquiryRequest({...raw,turnstileToken:"refresh"}),ctx.env);
    await expect(receipt.json()).resolves.toMatchObject({ok:true,duplicate:true,requestId});
    expect(ctx.email.sent).toHaveLength(1);
    const { fields } = readInquiryAttachment(ctx.email.sent[0]!,requestId);
    expect(fields.get("联系方式")).toBe("sales/eu@example.org,+12025550131");
  });

  it("runs the contact limiter only after successful Turnstile verification", async () => {
    const context = createEnv({ contactRateLimitSuccess: false });
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(429);
    expect(context.trace).toEqual(["edge", "turnstile", "contact"]);
    expect(context.edgeRateLimit.keys).toHaveLength(1);
    expect(context.contactRateLimit.keys[0]).toMatch(/^contact:[0-9a-f]{32}$/);
    expect(context.email.attempts).toBe(0);
  });

  it("passes token, client IP, and a server-derived retry UUID to the Spin binding", async () => {
    const context = createEnv();
    const payload = validPayload();
    const response = await handleRequest(inquiryRequest(payload), context.env);

    expect(response.status).toBe(201);
    expect(context.turnstileCalls).toHaveLength(1);
    expect(context.turnstileCalls[0]).toMatchObject({
      url: "https://turnstile-siteverify.internal/siteverify",
      method: "POST",
      contentType: "application/json",
      body: {
        token: payload.turnstileToken,
        remoteip: CLIENT_IP,
      },
    });
    expect(context.turnstileCalls[0]?.body.idempotency_key).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("emits one consent-independent success metric without logging arbitrary UTM values", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const context = createEnv();
      const payload = validPayload({
        attribution: {
          ...(validPayload().attribution as Record<string, unknown>),
          utm_campaign: "buyer@example.com",
          utm_term: "+1 202 555 0147",
          utm_content: "Private buyer name",
        },
      });

      const response = await handleRequest(inquiryRequest(payload), context.env);
      expect(response.status).toBe(201);
      const responseBody = await response.clone().json() as { requestId: string };

      const successEvents = logSpy.mock.calls
        .map(([message]) => message)
        .filter((message): message is Record<string, unknown> => Boolean(message) && typeof message === "object")
        .filter((event) => event.event === "inquiry_submit" && event.response_status === 201);
      expect(successEvents).toHaveLength(1);
      expect(successEvents[0]).toMatchObject({
        response_status: 201,
        locale: "en",
        utm_source: "google",
        utm_medium: "cpc",
        utm_campaign_present: true,
        utm_term_present: true,
        utm_content_present: true,
      });
      expect(Object.keys(successEvents[0] ?? {}).sort()).toEqual([
        "duration_ms",
        "event",
        "locale",
        "response_status",
        "utm_campaign_present",
        "utm_content_present",
        "utm_medium",
        "utm_source",
        "utm_term_present",
      ]);
      const serializedEvent = JSON.stringify(successEvents[0]);
      expect(serializedEvent).not.toContain("buyer@example.com");
      expect(serializedEvent).not.toContain("202_555_0147");
      expect(serializedEvent).not.toContain("private_buyer_name");
      expect(serializedEvent).not.toContain(CLIENT_IP);
      expect(serializedEvent).not.toContain("test-turnstile-token");
      expect(serializedEvent).not.toContain(responseBody.requestId);
    } finally {
      logSpy.mockRestore();
    }
  });

  it("collapses unrecognized UTM source and medium values without leaking their text", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const context = createEnv();
      const payload = validPayload({
        submissionId: "6b49c197-e576-44fd-878e-00e6068415e3",
        attribution: {
          ...(validPayload().attribution as Record<string, unknown>),
          utm_source: "private-buyer@example.com",
          utm_medium: "+1 202 555 0147",
        },
      });

      expect((await handleRequest(inquiryRequest(payload), context.env)).status).toBe(201);
      const successEvent = logSpy.mock.calls
        .map(([message]) => message)
        .find((message): message is Record<string, unknown> =>
          Boolean(message) && typeof message === "object" && message.event === "inquiry_submit");
      expect(successEvent).toMatchObject({ utm_source: "other", utm_medium: "other" });
      expect(JSON.stringify(successEvent)).not.toContain("private-buyer");
      expect(JSON.stringify(successEvent)).not.toContain("202_555_0147");
    } finally {
      logSpy.mockRestore();
    }
  });

  it("emits exactly one structured success metric when delivery is accepted with status 202", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const context = createEnv();
      const idempotencyStub = {
        async getStatus() {
          return { state: "missing" } as const;
        },
        async begin(requestId: string) {
          return {
            state: "acquired",
            requestId,
            claimId: "0cda79bc-0677-4b88-b3b0-89c62806aa5b",
          } as const;
        },
        async markSent() {
          throw new Error("simulated state write failure");
        },
        async markFailed() {
          return true;
        },
      };
      context.env.INQUIRY_IDEMPOTENCY = {
        getByName() {
          return idempotencyStub;
        },
      } as unknown as Env["INQUIRY_IDEMPOTENCY"];

      const response = await handleRequest(inquiryRequest(validPayload()), context.env);
      expect(response.status).toBe(202);
      const body = await response.json() as { requestId: string };
      expect(body).toMatchObject({ ok: true, status: "accepted" });
      readInquiryAttachment(context.email.sent[0]!, body.requestId);
      const successEvents = logSpy.mock.calls
        .map(([message]) => message)
        .filter((message): message is Record<string, unknown> =>
          Boolean(message) && typeof message === "object" && message.event === "inquiry_submit");
      expect(successEvents).toHaveLength(1);
      expect(successEvents[0]).toMatchObject({ response_status: 202, locale: "en" });
    } finally {
      errorSpy.mockRestore();
      logSpy.mockRestore();
    }
  });

  it("accepts the website privacy page as a safe attribution landing path", async () => {
    const context = createEnv();
    const payload = validPayload();
    payload.attribution = {
      ...(payload.attribution as Record<string, unknown>),
      landing_path: "/website-privacy-policy.html",
    };

    const response = await handleRequest(inquiryRequest(payload), context.env);

    expect(response.status).toBe(201);
    expect(context.turnstileCalls).toHaveLength(1);
    expect(context.email.attempts).toBe(1);
  });

  it("derives different Siteverify retry UUIDs across submission IDs", async () => {
    const context = createEnv();
    const firstPayload = validPayload();
    const secondPayload = validPayload({
      submissionId: "352cd855-c89f-4615-8f9f-0c7f7feaf820",
    });

    expect((await handleRequest(inquiryRequest(firstPayload), context.env)).status).toBe(201);
    expect((await handleRequest(inquiryRequest(secondPayload), context.env)).status).toBe(201);
    expect(context.turnstileCalls).toHaveLength(2);
    expect(context.turnstileCalls[0]?.body.token).toBe(context.turnstileCalls[1]?.body.token);
    expect(context.turnstileCalls[0]?.body.idempotency_key).not.toBe(
      context.turnstileCalls[1]?.body.idempotency_key,
    );
  });

  it("reuses the Siteverify retry UUID for the same submission and token", async () => {
    const context = createEnv({ emailFailures: 1 });
    const payload = validPayload({
      submissionId: "d51415d4-2e52-46ef-bf0c-900a32fafdfd",
    });

    expect((await handleRequest(inquiryRequest(payload), context.env)).status).toBe(502);
    expect((await handleRequest(inquiryRequest(payload), context.env)).status).toBe(201);
    expect(context.turnstileCalls).toHaveLength(2);
    expect(context.turnstileCalls[0]?.body.idempotency_key).toBe(
      context.turnstileCalls[1]?.body.idempotency_key,
    );
  });

  it.each([[503, 503], [500, 502]])("maps verifier HTTP %i to a pre-dispatch HTTP %i refusal", async (upstream, expected) => {
    const context = createEnv({ turnstileStatus: upstream });
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(expected);
    await expect(response.json()).resolves.toMatchObject({
      ok: false, error: "turnstile_service_unavailable",
    });
    expect(context.trace).toEqual(["edge", "turnstile"]);
    expect(context.email.attempts).toBe(0);
  });

  it("rejects invalid JSON returned by the Turnstile service", async () => {
    const context = createEnv({ turnstileRawBody: "not-json" });
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toMatchObject({
      error: "turnstile_service_invalid_response",
    });
    expect(context.trace).toEqual(["edge", "turnstile"]);
    expect(context.email.attempts).toBe(0);
  });

  it("requires an exact application/json media type while allowing parameters", async () => {
    const rejectedContext = createEnv();
    const rejected = await handleRequest(
      inquiryRequest(validPayload(), { contentType: "application/jsonp" }),
      rejectedContext.env,
    );
    expect(rejected.status).toBe(415);
    await expect(rejected.json()).resolves.toMatchObject({ error: "unsupported_content_type" });
    expect(rejectedContext.turnstileCalls).toHaveLength(0);

    const acceptedContext = createEnv();
    const accepted = await handleRequest(
      inquiryRequest(validPayload(), { contentType: "application/json; charset=utf-8" }),
      acceptedContext.env,
    );
    expect(accepted.status).toBe(201);
  });

  it("rejects unknown payload fields before Turnstile or email", async () => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload({ attackerControlled: "ignored" })),
      context.env,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "unknown_field" });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it.each([
    ["javascript scheme", "javascript:alert(1)"],
    ["file scheme", "file:///etc/passwd"],
    ["ftp scheme", "ftp://example.com/product"],
    ["embedded credentials", "https://buyer:secret@example.com/product"],
    ["relative URL", "/product/123"],
    ["two entries", "https://example.com/1 https://example.org/2"],
    ["comma separated", "https://example.com/1，https://example.org/2"],
    ["pasted without line break", "https://example.com/1https://example.org/2"],
  ])("rejects an unsafe product reference URL using %s", async (_label, referenceUrl) => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload({ referenceUrl })),
      context.env,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "invalid_reference_url" });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it.each([
    [
      "unknown nested field",
      { ...(validPayload().attribution as Record<string, unknown>), attackerControlled: "ignored" },
      "unknown_attribution_field",
    ],
    [
      "unsafe landing path",
      { ...(validPayload().attribution as Record<string, unknown>), landing_path: "/buyer@example.com" },
      "invalid_landing_path",
    ],
    [
      "referrer URL instead of host",
      { ...(validPayload().attribution as Record<string, unknown>), referrer_host: "https://google.com/path" },
      "invalid_referrer_host",
    ],
    [
      "oversized campaign",
      { ...(validPayload().attribution as Record<string, unknown>), utm_campaign: "x".repeat(101) },
      "utm_campaign_too_long",
    ],
  ])("rejects unsafe attribution: %s", async (_label, attribution, error) => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload({ attribution })),
      context.env,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it("keeps the exact 7/12 legacy shape compatible during the atomic rollout", async () => {
    // Only mock Date; leave real timers running for Durable Object RPC and alarms.
    vi.setSystemTime(new Date("2026-07-22T12:00:00Z"));
    const context = createJulyEnv();
    const payload = validPayload({ privacyVersion: "2026-07-12" });
    delete payload.referenceUrl;
    delete payload.attribution;
    const response = await handleRequest(inquiryRequest(payload), context.env);

    expect(response.status).toBe(201);
    expect(context.email.sent).toHaveLength(1);
    expect(context.email.sent[0]?.text).toContain("Product reference URL: Not provided");
    expect(context.email.sent[0]?.text).toContain("Landing page: /en/inquiry/");
  });

  it("keeps the 7/19 cached page compatible while the 7/22 page rollout propagates", async () => {
    vi.setSystemTime(new Date("2026-07-22T12:00:00Z"));
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const context = createJulyEnv();
      const response = await handleRequest(
        inquiryRequest(validPayload({ privacyVersion: "2026-07-19" })),
        context.env,
      );

      expect(response.status).toBe(201);
      expect(context.email.sent).toHaveLength(1);
      expect(context.email.sent[0]?.text).toContain("Privacy notice version: 2026-07-19");
      expect(context.email.sent[0]?.text).toContain("Product reference URL: https://www.alibaba.com/product-detail/example-123.html");
      expect(logSpy.mock.calls.some(([message]) =>
        Boolean(message) && typeof message === "object" &&
          (message as Record<string, unknown>).event === "inquiry_submit"),
      ).toBe(false);
    } finally {
      logSpy.mockRestore();
    }
  });

  it("keeps the 7/18 cached page compatible while older caches expire", async () => {
    vi.setSystemTime(new Date("2026-07-22T12:00:00Z"));
    const context = createJulyEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload({ privacyVersion: "2026-07-18" })),
      context.env,
    );

    expect(response.status).toBe(201);
    expect(context.email.sent).toHaveLength(1);
    expect(context.email.sent[0]?.text).toContain("Privacy notice version: 2026-07-18");
    expect(context.email.sent[0]?.text).toContain("Product reference URL: https://www.alibaba.com/product-detail/example-123.html");
  });

  it.each(["2026-07-12", "2026-07-18", "2026-07-19"])(
    "accepts cached privacy version %s at the exact compatibility deadline",
    async (privacyVersion) => {
      vi.setSystemTime(new Date("2026-08-21T23:59:59.000Z"));
      const context = createJulyEnv();
      const payload = validPayload({ privacyVersion });
      if (privacyVersion === "2026-07-12") {
        delete payload.referenceUrl;
        delete payload.attribution;
      }

      const response = await handleRequest(inquiryRequest(payload), context.env);

      expect(response.status).toBe(201);
      expect(context.turnstileCalls).toHaveLength(1);
      expect(context.email.sent).toHaveLength(1);
      expect(context.email.sent[0]?.text).toContain(`Privacy notice version: ${privacyVersion}`);
    },
  );

  it.each(["2026-07-12", "2026-07-18", "2026-07-19"])(
    "rejects cached privacy version %s immediately after the documented compatibility deadline",
    async (privacyVersion) => {
      vi.setSystemTime(new Date("2026-08-21T23:59:59.001Z"));
      try {
        const context = createJulyEnv();
        const payload = validPayload({ privacyVersion });
        if (privacyVersion === "2026-07-12") {
          delete payload.referenceUrl;
          delete payload.attribution;
        }
        const response = await handleRequest(inquiryRequest(payload), context.env);

        expect(response.status).toBe(400);
        await expect(response.json()).resolves.toMatchObject({ error: "invalid_privacy_version" });
        expect(context.trace).toEqual(["edge"]);
        expect(context.turnstileCalls).toHaveLength(0);
        expect(context.email.attempts).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it("keeps the current privacy version valid after the cached compatibility deadline", async () => {
    vi.setSystemTime(new Date("2026-12-15T00:00:01Z"));
    const context = createEnv();
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(201);
    expect(context.turnstileCalls).toHaveLength(1);
    expect(context.email.sent).toHaveLength(1);
    expect(context.email.sent[0]?.text).toContain("Privacy notice version: 2026-12-02");
  });

  it.each(["2026-07-18","2026-07-19"])("does not allow a new estimate with the cached %s contract", async (privacyVersion) => {
    vi.setSystemTime(new Date("2026-07-22T12:00:00Z"));
    const context=createEnv();
    const response=await handleRequest(inquiryRequest(validPayload({privacyVersion,estimate:"Report"})),context.env);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({error:"invalid_privacy_version"});
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it.each(["referenceUrl", "attribution", "estimate"])(
    "rejects the legacy privacy version when the new %s field is present",
    async (newField) => {
      vi.setSystemTime(new Date("2026-07-22T12:00:00Z"));
      const context = createJulyEnv();
      const source = validPayload();
      const payload = validPayload({ privacyVersion: "2026-07-12" });
      delete payload.referenceUrl;
      delete payload.attribution;
      payload[newField] = newField === "estimate" ? "Test estimate" : source[newField];

      const response = await handleRequest(inquiryRequest(payload), context.env);

      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error: "invalid_privacy_version" });
      expect(context.trace).toEqual(["edge"]);
      expect(context.turnstileCalls).toHaveLength(0);
      expect(context.email.attempts).toBe(0);
    },
  );

  it("does not accept arbitrary older privacy versions for a legacy-shaped payload", async () => {
    vi.setSystemTime(new Date("2026-07-22T12:00:00Z"));
    const context = createJulyEnv();
    const payload = validPayload({ privacyVersion: "2026-07-01" });
    delete payload.referenceUrl;
    delete payload.attribution;

    const response = await handleRequest(inquiryRequest(payload), context.env);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "invalid_privacy_version" });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it.each([
    ["2026-07-22", "2026-12-14T23:59:59.999Z", 201],
    ["2026-07-22", "2026-12-15T00:00:00.000Z", 400],
    ["2026-12-02", "2026-12-15T00:00:00.000Z", 201],
    ["2026-07-19", "2026-12-07T00:00:00.000Z", 400],
    ["2026-07-18", "2026-12-07T00:00:00.000Z", 400],
    ["2026-07-12", "2026-12-07T00:00:00.000Z", 400],
  ] as const)("12 月告知发布：%s 在 %s 状态为 %i", async (privacyVersion, clock, status) => {
    vi.setSystemTime(new Date(clock));
    const context = createEnv();
    const payload = validPayload({ privacyVersion, estimate: "80 m³" });
    const response = await handleRequest(inquiryRequest(payload), context.env);
    expect(response.status).toBe(status);
    if (status === 201) {
      expect(context.email.sent).toHaveLength(1);
      expect(context.email.sent[0]?.text).toContain("Privacy notice version: " + privacyVersion);
      const replay = await handleRequest(inquiryRequest(payload), context.env);
      expect(replay.status).toBe(200);
      expect(context.email.sent).toHaveLength(1);
    } else {
      await expect(response.json()).resolves.toMatchObject({error:"invalid_privacy_version"});
      expect(context.turnstileCalls).toHaveLength(0);
      expect(context.email.attempts).toBe(0);
    }
  });

  it("includes the product reference and restricted attribution fields in the inquiry email", async () => {
    const context = createEnv();
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(201);
    expect(context.email.sent).toHaveLength(1);
    expect(context.email.sent[0]?.text).toContain(
      "Product reference URL: https://www.alibaba.com/product-detail/example-123.html",
    );
    expect(context.email.sent[0]?.text).toContain("Landing page: /en/");
    expect(context.email.sent[0]?.text).toContain("External referrer host: www.google.com");
    expect(context.email.sent[0]?.text).toContain("UTM campaign: summer_wholesale");
    expect(context.email.sent[0]?.html).toContain("https://www.alibaba.com/product-detail/example-123.html");
  });

  it("同一询价的多种商品写入一份附件，编号一致、重试不重复，改变明细有冲突", async () => {
    const context = createEnv();
    const additionalProducts = [
      { product: "=2+2 <盒子>", quantity: "0012 pcs", referenceUrl: "https://example.com/a?x=1&y=2" },
      { product: "", quantity: "2 箱", referenceUrl: "https://example.org/b" },
    ];
    const payload = validPayload({ additionalProducts, estimate: "0.720 m³" });
    const post = (body: Record<string, unknown>) => handleRequest(inquiryRequest(body, {contentType:"application/json; profile=items-v1"}),context.env);
    const response = await post(payload);
    expect(response.status).toBe(201);
    const {requestId} = await response.json<{requestId:string}>();
    const mail = context.email.sent[0]!;
    const {fields, listSheet} = readInquiryAttachment(mail, requestId);
    expect(fields.get("计算器估算")).toBe("0.720 m³");
    expect(fields.get("商品 1 数量")).toBe("1,000 pcs");
    expect(mail.text).toContain("Quantity 1: 1,000 pcs");
    expect(listSheet).toContain("Kitchen storage products");
    expect(listSheet).toContain("=2+2 &lt;盒子&gt;");
    expect(listSheet).toContain("0012 pcs");
    expect(listSheet).toContain("https://example.com/a?x=1&amp;y=2");
    expect(listSheet).toContain("2 箱");
    expect(listSheet!.split(requestId)).toHaveLength(4);
    expect(listSheet).not.toMatch(/<(?:f|hyperlinks|sheetProtection)\b/);
    expect(mail.text).toContain("Product 2: =2+2 <盒子>");
    expect(mail.html).toContain("=2+2 &lt;盒子&gt;");
    expect(mail.html).toContain("https://example.org/b");
    expect((await post(payload)).ok).toBe(true);
    expect((await post({...payload,additionalProducts:additionalProducts.slice(1)})).status).toBe(409);
    expect(context.email.sent).toHaveLength(1);
  });

  it("整单预计数量只在主表出现，空缺的首项保持待分配，修改总量不是同一条重试", async () => {
    const ctx = createEnv();
    const body = validPayload({ overallQuantity:"1000 pcs", quantity:"", additionalProducts:[{ product:"Vase", quantity:"400 pcs" }] });
    const post = (value: Record<string, unknown>) => handleRequest(inquiryRequest(value, {contentType:"application/json; profile=items-v1"}),ctx.env);
    const response = await post(body);
    expect(response.status).toBe(201);
    const {requestId} = await response.json<{requestId:string}>();
    const mail = ctx.email.sent[0]!;
    const {fields,listSheet} = readInquiryAttachment(mail, requestId);
    expect(fields.get("整单预计总量（不计入分项）")).toBe("1000 pcs");
    expect(fields.get("商品 1 数量")).toBe("待分配");
    expect(listSheet).not.toContain("1000 pcs");
    expect(listSheet).toContain("400 pcs");
    expect(mail.text).toContain("Quantity 1: To allocate");
    expect(mail.html).toContain("Estimated total (not a line item)");
    expect((await post(body)).ok).toBe(true);
    expect((await post({...body, overallQuantity:"1200 pcs"})).status).toBe(409);
    expect(ctx.email.sent).toHaveLength(1);
  });

  it("两条独立链接不合并；保留单个链接里的查询参数和文件名", async () => {
    for (const url of ["https://example.org/item-a shop.example.com/item-b","https://example.org/a%20detail.1688.com/b","https://example.org/a shop.example.com",
      "https://https://example.com/p","HTTP://https://example.org/","https://example.org/a。https://example.org/b",
      "https://example.org/ahttps://example.org/b","https://example.org/a。www.example.org/b"]) {
      for (const value of [{referenceUrl:url},{additionalProducts:[{referenceUrl:url}]}]) {
        const ctx = createEnv();
        expect((await handleRequest(inquiryRequest(validPayload(value)),ctx.env)).status).toBe(400);
        expect(ctx.email.attempts).toBe(0);
      }
    }
    for (const url of ["https://example.org/a?next=https://example.org/b","https://example.org/product%20image.jpg",
      "https://example.com/q?s=washed%20dishes.co","https://example.com/q?next=https://example.org/q?s=washed%20dishes.co"]) {
      for (const value of [{referenceUrl:url},{additionalProducts:[{referenceUrl:url}]}]) {
        const ctx = createEnv();
        expect((await handleRequest(inquiryRequest(validPayload({...value,submissionId:crypto.randomUUID()})),ctx.env)).status).toBe(201);
      }
    }
  });

  it("单份清单的扩容只用于明细和估算，不放宽普通请求上限", async () => {
    const context = createEnv();
    const additionalProducts=Array.from({length:9},(_,i)=>({product:"品".repeat(300),quantity:"件".repeat(120),referenceUrl:"https://example.com/"+i+"a".repeat(454)}));
    const payload = validPayload({ additionalProducts, estimate:"箱".repeat(4096),note:"原".repeat(1500) });
    const profile = { contentType:'application/json; profile=items-v1' };
    expect((await handleRequest(inquiryRequest(payload),context.env)).status).toBe(413);
    expect((await handleRequest(inquiryRequest(payload,profile),context.env)).status).toBe(201);
    expect(context.email.sent[0]?.text).toContain("Product 10:");
    expect(context.email.sent).toHaveLength(1);
  });

  it("无效清单在验证和发信前被拒绝", async () => {
    const ctx=createEnv();
    for (const overallQuantity of [" ",null,[],120,"A".repeat(121)]) {
      expect((await handleRequest(inquiryRequest(validPayload({overallQuantity})),ctx.env)).status).toBe(400);
    }
    for (const additionalProducts of [null, [], {}, [null], [{quantity:"5 pcs"}], [{product:"a",other:"?"}],
      [{referenceUrl:"https://example.org/1 https://example.org/2"}], [{referenceUrl:"https://name:pw@example.org/"}],
      [{product:"x".repeat(301)}], [{product:"x",quantity:"a".repeat(121)}], Array(10).fill({product:"a"})]) {
      expect((await handleRequest(inquiryRequest(validPayload({additionalProducts})),ctx.env)).status).toBe(400);
    }
    const p=validPayload({privacyVersion:"2026-07-22",additionalProducts:[{product:"a"}]});
    expect((await handleRequest(inquiryRequest(p),ctx.env)).status).toBe(400);
    expect(ctx.turnstileCalls).toHaveLength(0);
    expect(ctx.email.attempts).toBe(0);
  });

  it("keeps full buyer notes and a separate escaped estimate, distinguishing changed reports on retry", async () => {
    const context = createEnv();
    const note = "N".repeat(1500);
    const estimate = "<box>\n" + "E".repeat(4090);
    const payload = validPayload({ note, estimate });
    expect((await handleRequest(inquiryRequest(payload), context.env)).status).toBe(201);
    expect(context.email.sent[0]?.text).toContain("Notes: " + note + "\nCalculator estimate: " + estimate);
    expect(context.email.sent[0]?.html).toContain("&lt;box&gt;\n" + "E".repeat(4090));
    expect(context.email.sent[0]?.html).not.toContain("<box>");
    expect((await handleRequest(inquiryRequest(payload), context.env)).status).toBe(200);
    expect((await handleRequest(inquiryRequest({ ...payload, estimate: "Changed carton count" }), context.env)).status).toBe(409);
    expect(context.email.sent).toHaveLength(1);
  });

  it.each([["estimate", 4097], ["note", 1501]] as const)("rejects an oversized %s before delivery", async (field, len) => {
    const context = createEnv();
    const response = await handleRequest(inquiryRequest(validPayload({ [field]: "X".repeat(len) })), context.env);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({error: field + "_too_long"});
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it("requires the current privacy acknowledgement before Turnstile or email", async () => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload({ privacyAcknowledged: false })),
      context.env,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: "privacy_acknowledgement_required",
    });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it.each([
    {
      name: "failed verification",
      result: { success: false, "error-codes": ["invalid-input-response"] },
      error: "turnstile_failed",
    },
    {
      name: "wrong action",
      result: {
        success: true,
        action: "another-form",
        hostname: "www.jabbarsourcing.com",
        "error-codes": [],
      },
      error: "turnstile_action_mismatch",
    },
    {
      name: "wrong hostname",
      result: {
        success: true,
        action: "turnstile-spin-v1",
        hostname: "attacker.example",
        "error-codes": [],
      },
      error: "turnstile_hostname_mismatch",
    },
  ])("rejects Turnstile $name", async ({ result, error }) => {
    const context = createEnv({ turnstileResult: result });
    const response = await handleRequest(inquiryRequest(validPayload()), context.env);

    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({ error });
    expect(context.trace).toEqual(["edge", "turnstile"]);
    expect(context.email.attempts).toBe(0);
  });

  it("rejects a missing Origin before all bindings are called", async () => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload(), { origin: null }),
      context.env,
    );

    expect(response.status).toBe(403);
    expect(context.trace).toEqual([]);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("rejects a missing CF-Connecting-IP before either limiter", async () => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload(), { clientIp: null }),
      context.env,
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ error: "missing_client_ip" });
    expect(context.trace).toEqual([]);
  });

  it("rejects a streamed body over 16 KiB without relying on Content-Length", async () => {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("x".repeat(9_000)));
        controller.enqueue(encoder.encode("y".repeat(9_000)));
        controller.close();
      },
    });
    const context = createEnv();
    const response = await handleRequest(rawInquiryRequest(stream), context.env);

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: "payload_too_large" });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it("rejects a declared body over 16 KiB before reading it", async () => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(validPayload(), { contentLength: "20000" }),
      context.env,
    );

    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: "payload_too_large" });
    expect(context.trace).toEqual(["edge"]);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it("only grants the bounded profile extra room for the actual multibyte estimate", async () => {
    const note="箱".repeat(1500), estimate="货".repeat(4096);
    const payload=validPayload({note,estimate});
    expect(new TextEncoder().encode(JSON.stringify(payload)).byteLength).toBeGreaterThan(16*1024);
    const context=createEnv();
    const legacy=await handleRequest(inquiryRequest(payload),context.env);
    expect(legacy.status).toBe(413);
    expect(context.email.sent).toHaveLength(0);
    const options={contentType:'application/json; charset=utf-8; profile="estimate-v1"'};
    const profiled=await handleRequest(inquiryRequest(payload,options),context.env);
    expect(profiled.status).toBe(201);
    expect(context.email.sent[0]?.text).toContain("Notes: "+note+"\nCalculator estimate: "+estimate);
    const junk=await handleRequest(inquiryRequest({...payload,foreignField:"not accepted"},options),context.env);
    expect(junk.status).toBe(400);
    await expect(junk.json()).resolves.toMatchObject({error:"unknown_field"});
    const padded=await handleRequest(rawInquiryRequest(" ".repeat(14*1024)+JSON.stringify(validPayload({note,estimate:"1 m³"})),options),context.env);
    expect(padded.status).toBe(413);
    const missing=await handleRequest(rawInquiryRequest(" ".repeat(16*1024)+JSON.stringify(validPayload()),options),context.env);
    expect(missing.status).toBe(413);
    expect(context.email.sent).toHaveLength(1);
    expect(context.turnstileCalls).toHaveLength(1);
  });

  it("enforces the attachment streaming ceiling with or without a declared length", async () => {
    const context=createEnv();
    const options={contentType:"application/json; profile=estimate-v1"};
    const oversized="x".repeat(16*1024+3*4096+17);
    const streamed=await handleRequest(rawInquiryRequest(oversized,options),context.env);
    const declared=await handleRequest(inquiryRequest(validPayload(),{...options,contentLength:String(oversized.length)}),context.env);
    expect(streamed.status).toBe(413);
    expect(declared.status).toBe(413);
    expect(context.turnstileCalls).toHaveLength(0);
    expect(context.email.attempts).toBe(0);
  });

  it("returns the original result for a repeated submission and sends one email", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      const context = createEnv();
      const payload = validPayload();

      const first = await handleRequest(inquiryRequest(payload), context.env);
      expect(first.status).toBe(201);
      const firstBody = (await first.json()) as { requestId: string };

      const duplicate = await handleRequest(inquiryRequest(payload), context.env);
      expect(duplicate.status).toBe(200);
      await expect(duplicate.json()).resolves.toEqual({
        ok: true,
        requestId: firstBody.requestId,
        duplicate: true,
      });

      expect(context.email.attempts).toBe(1);
      expect(context.email.sent).toHaveLength(1);
      readInquiryAttachment(context.email.sent[0]!, firstBody.requestId);
      expect(context.turnstileCalls).toHaveLength(1);
      expect(context.edgeRateLimit.keys).toHaveLength(2);
      expect(context.contactRateLimit.keys).toHaveLength(1);
      expect(logSpy.mock.calls.filter(([message]) =>
        Boolean(message) && typeof message === "object" &&
          (message as Record<string, unknown>).event === "inquiry_submit"),
      ).toHaveLength(1);
    } finally {
      logSpy.mockRestore();
    }
  });

  it("rejects changed content that reuses an existing submission ID", async () => {
    const context = createEnv();
    const payload = validPayload();

    const first = await handleRequest(inquiryRequest(payload), context.env);
    expect(first.status).toBe(201);

    const conflict = await handleRequest(
      inquiryRequest({ ...payload, product: "A different inquiry" }),
      context.env,
    );
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toMatchObject({ error: "submission_id_conflict" });
    expect(context.email.attempts).toBe(1);
    expect(context.turnstileCalls).toHaveLength(1);
  });

  it("allows only one concurrent request to acquire the same submission ID", async () => {
    const context = createEnv();
    const payload = validPayload({
      submissionId: "546c56f3-202e-45f7-b2f8-3a52acfe1d15",
    });

    const responses = await Promise.all([
      handleRequest(inquiryRequest(payload), context.env),
      handleRequest(inquiryRequest(payload), context.env),
    ]);
    const statuses = responses.map((response) => response.status).sort();

    expect(statuses).toEqual([201, 409]);
    expect(context.email.attempts).toBe(1);
    expect(context.email.sent).toHaveLength(1);
  });

  it("marks failed delivery retryable and succeeds on the next submission", async () => {
    const context = createEnv({ emailFailures: 1 });
    const payload = validPayload();
    const payloadFingerprint = await testPayloadFingerprint(payload);

    const first = await handleRequest(inquiryRequest(payload), context.env);
    expect(first.status).toBe(502);
    await expect(first.json()).resolves.toMatchObject({ error: "email_delivery_failed" });

    const stub = testEnv.INQUIRY_IDEMPOTENCY.getByName(
      String(payload.submissionId),
    );
    const failed = await stub.getStatus(payloadFingerprint);
    expect(failed).toMatchObject({ state: "failed" });
    expect(context.email.sent).toHaveLength(0);

    const retryPayload = {
      ...payload,
      turnstileToken: "refreshed-turnstile-token",
    };
    const retry = await handleRequest(inquiryRequest(retryPayload), context.env);
    expect(retry.status).toBe(201);
    const body = await retry.json() as { requestId: string };
    expect(failed).toMatchObject({ requestId: body.requestId });
    readInquiryAttachment(context.email.sent[0]!, body.requestId);
    await expect(stub.getStatus(payloadFingerprint)).resolves.toMatchObject({ state: "sent" });
    expect(context.email.attempts).toBe(2);
    expect(context.email.sent).toHaveLength(1);
    expect(context.turnstileCalls).toHaveLength(2);
    expect(context.turnstileCalls[1]?.body).toMatchObject({
      token: retryPayload.turnstileToken,
    });
    expect(context.turnstileCalls[1]?.body.idempotency_key).not.toBe(
      context.turnstileCalls[0]?.body.idempotency_key,
    );
  });

  it("uses a real Durable Object for begin, markSent, and alarm cleanup", async () => {
    const stub = testEnv.INQUIRY_IDEMPOTENCY.getByName(
      "durable-object-security-regression",
    );
    const typedStub = stub as DurableObjectStub<InquiryIdempotency>;
    const requestId = "7de36983-b142-4f86-90aa-1301fb30cb4c";
    const payloadFingerprint = "a".repeat(64);

    const initialClaim = await typedStub.begin(requestId, payloadFingerprint);
    expect(initialClaim).toMatchObject({ state: "acquired", requestId });
    if (initialClaim.state !== "acquired") throw new Error("expected acquired claim");
    expect(initialClaim.claimId).toMatch(/^[0-9a-f-]{36}$/);

    const persisted = await runInDurableObject(
      typedStub,
      async (instance, state) => ({
        status: await instance.getStatus(payloadFingerprint),
        alarm: await state.storage.getAlarm(),
      }),
    );
    expect(persisted.status).toMatchObject({ state: "pending", requestId });
    expect(persisted.alarm).toBeTypeOf("number");
    expect(persisted.alarm ?? 0).toBeGreaterThan(Date.now());

    await expect(typedStub.begin(crypto.randomUUID(), payloadFingerprint)).resolves.toEqual({
      state: "pending",
      requestId,
    });
    await expect(typedStub.getStatus("b".repeat(64))).resolves.toEqual({
      state: "conflict",
    });
    await expect(
      typedStub.markSent("wrong-request-id", initialClaim.claimId),
    ).resolves.toBe(false);
    await expect(typedStub.markSent(requestId, crypto.randomUUID())).resolves.toBe(false);
    await expect(typedStub.markSent(requestId, initialClaim.claimId)).resolves.toBe(true);
    await expect(typedStub.getStatus(payloadFingerprint)).resolves.toEqual({
      state: "sent",
      requestId,
    });

    await runInDurableObject(typedStub, async (_instance, state) => {
      await state.storage.put("submission", {
        state: "sent",
        requestId,
        payloadFingerprint,
        expiresAt: Date.now() - 1,
      });
      await state.storage.setAlarm(Date.now() + 1_000);
    });

    await expect(runDurableObjectAlarm(typedStub)).resolves.toBe(true);
    await expect(typedStub.getStatus(payloadFingerprint)).resolves.toEqual({ state: "missing" });
  });

  it("reclaims an expired pending lease without changing the request ID", async () => {
    const typedStub = testEnv.INQUIRY_IDEMPOTENCY.getByName(
      "expired-pending-lease",
    ) as DurableObjectStub<InquiryIdempotency>;
    const requestId = "1b8057a0-b8a8-4af2-b66d-f80fe7ebd94c";
    const payloadFingerprint = "c".repeat(64);
    const expiredClaimId = "6f8b5d46-e733-423f-8aa3-6b7786f3dd60";

    await runInDurableObject(typedStub, async (_instance, state) => {
      await state.storage.put("submission", {
        state: "pending",
        requestId,
        payloadFingerprint,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
        leaseUntil: Date.now() - 60 * 1000,
        claimId: expiredClaimId,
      });
    });

    const reclaimed = await typedStub.begin(crypto.randomUUID(), payloadFingerprint);
    expect(reclaimed).toMatchObject({ state: "acquired", requestId });
    if (reclaimed.state !== "acquired") throw new Error("expected reclaimed lease");
    expect(reclaimed.claimId).not.toBe(expiredClaimId);
    await expect(typedStub.markSent(requestId, expiredClaimId)).resolves.toBe(false);
    await expect(typedStub.markSent(requestId, reclaimed.claimId)).resolves.toBe(true);
    const status = await typedStub.getStatus(payloadFingerprint);
    expect(status).toEqual({ state: "sent", requestId });
  });

  it("keeps the recipient fixed and escapes customer HTML", async () => {
    const context = createEnv();
    const response = await handleRequest(
      inquiryRequest(
        validPayload({ product: '<img src=x onerror="alert(1)">' }),
      ),
      context.env,
    );

    expect(response.status).toBe(201);
    expect(context.email.sent).toHaveLength(1);
    expect(context.email.sent[0]?.to).toBe(RECIPIENT);
    expect(context.email.sent[0]?.from).toEqual({
      email: SENDER,
      name: "Jabbar Sourcing Website",
    });
    expect(context.email.sent[0]?.html).toContain(
      "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;",
    );
    expect(context.email.sent[0]?.html).not.toContain(
      '<img src=x onerror="alert(1)">',
    );
  });
});
