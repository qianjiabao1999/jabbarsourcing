# Jabbar Sourcing inquiry API

Independent Cloudflare Worker for direct website inquiry submission.

It does not replace the normal contact links in the site footer. It sends validated website inquiries to the existing public contact mailbox:

`qianjiabao1999@gmail.com`

## Security contract

- Accepts only the 10 retained inquiry-page paths and locales.
- Requires the current privacy acknowledgement and notice version. During the
  atomic 2026-07-22 rollout it also accepts complete cached 2026-07-19 and
  2026-07-18 payloads, plus only the exact reduced 2026-07-12 legacy shape,
  through 2026-08-21 UTC. The Worker rejects those cached versions after that
  deadline, and this compatibility code should be removed in the next release.
- Rejects unlisted browser origins.
- Caps ordinary JSON request bodies at 16 KiB, requires the exact JSON media type, and rejects unknown fields.
- Buyer notes (`note`, 1,500 characters) and the optional attached calculator summary
  (`estimate`, 4,096 characters) are validated independently and included separately in
  the email. The website uses `application/json; profile=estimate-v1` only for attached summaries.
  This profile adds at most 12 KiB + 16 bytes to the streaming ceiling for multibyte text. Above
  16 KiB, only the actual encoded, validated summary field is exempted from the ordinary budget;
  the rest of the raw body must still fit within 16 KiB. No extra CORS header is needed.
  Requests without a summary retain their existing idempotency fingerprint.
- Verifies Turnstile through the separately deployed stock Turnstile Spin Worker using a service binding.
- Checks Turnstile success, action, and hostname before email delivery.
- Applies a pre-Turnstile client-IP hash limit and a separate post-Turnstile contact hash limit without logging either value.
- Uses a SQLite-backed Durable Object keyed by the random submission UUID to suppress concurrent and repeated email delivery.
- Rejects a reused submission UUID when its normalized inquiry fingerprint differs.
- Recovers an interrupted `pending` submission after a 10-minute lease while preserving the original request ID.
- Gives every lease a separate claim ID so a stale Worker cannot overwrite a newer delivery state.
- Sends through a restricted Cloudflare Email binding to one Gmail destination.
- Does not persist inquiry bodies, names, contacts, tokens, or IP addresses in
  KV, D1, or Durable Objects and does not explicitly write them to custom
  application logs. Cloudflare may process request metadata under its platform
  policies, as disclosed in the website privacy notice.
- Keeps only random request and lease-claim IDs, a SHA-256 fingerprint that includes the random submission ID, timestamps, and `pending`/`sent`/`failed` delivery state.
- Treats this state as expired after 24 hours and schedules an alarm to remove it; cleanup failures are explicitly rescheduled.
- Does not accept uploads from customers. Each outgoing inquiry notification includes one
  server-generated Excel workbook named `<requestId>.xlsx`. The full, stable server request ID is
  identical in the API receipt, email subject/body and workbook. The workbook contains only
  operational inquiry fields (including buyer notes and the optional estimate) and blank follow-up
  fields. All buyer values are plain text, never formulas or external workbook links. It is created
  in memory only, sent to the existing restricted recipient and never published for download.

The public website email remains `qianjiabao1999@gmail.com`. `inquiry@jabbarsourcing.com` is only the technical sender required by Cloudflare Email Service.

Email is an external side effect, so no Worker can guarantee perfect exactly-once delivery across every crash boundary. Retries keep the same request ID so a rare duplicate can be identified.

## Frontend identifiers

- `submissionId`: UUID v4 created once for the inquiry content. Reuse it only when retrying that same content.
- The Worker derives a separate UUID from the submission ID and Turnstile token for safe Siteverify retries; the browser does not supply that retry key.
- The submission ID does not replace the required privacy acknowledgement or Turnstile token.

## Required Cloudflare resources

Do not deploy until all prerequisites are ready:

1. Create the production Turnstile widget only for `jabbarsourcing.com` and `www.jabbarsourcing.com`.
2. Deploy the unmodified Turnstile Spin Worker as `turnstile-siteverify-jabbar-sourcing` and set its secret through `wrangler secret put`; never commit the secret.
3. Onboard the sender domain to Cloudflare Email Service and verify `qianjiabao1999@gmail.com` as an allowed destination.
4. Confirm Email Service permits the technical sender `inquiry@jabbarsourcing.com`.
5. Deploy this Worker only after the target service binding exists.

Do not add `localhost` or `127.0.0.1` to the production widget or Worker allowlists. Local browser testing must use Cloudflare's published test keys or a separate development widget and development configuration.

Wrangler OAuth can deploy the Worker without storing an API token. If an account API token is used instead, limit it to the intended Cloudflare account and include only Turnstile Edit, Workers Scripts Edit, and Email Sending Edit; store it outside the repository.

## Local validation

```bash
npm install
npm run types
npm run typecheck
npm test
npm run deploy:dry
```

The test suite uses the Cloudflare Workers Vitest pool, a real local Durable Object, and mock external bindings. It never sends a real email.

The Workers Rate Limiting bindings are coarse abuse controls rather than exact global counters. Add a Cloudflare WAF rate-limiting rule before public launch for an additional account-level edge control.

## Consent-independent submission measurement

Every successful new delivery submitted under the current 2026-07-22 notice
emits exactly one structured `inquiry_submit`
Worker log after email delivery. This gives the operational funnel a
server-side denominator that does not depend on browser analytics consent.
Both normal `201 sent` responses and the rare `202 accepted` state use the same
path and include `response_status`, locale, duration, allowlisted UTM source and
medium categories, plus presence flags for campaign, term, and content.

The metric deliberately excludes product requirements, company/name, contact
details, notes, reference URLs, Turnstile tokens, and IP addresses. Source and
medium are lower-cased and emitted only when they match small fixed allowlists;
other values collapse to `other`. Campaign, term, and content values are never
logged—the metric records only whether each was present. The production
Wrangler configuration keeps Workers Logs enabled at a `1.0` head sampling
rate. Duplicate idempotent `200`
responses are not counted as new submissions. On the Workers Paid plan these
operational logs are retained by Cloudflare for up to 7 days; the website
privacy notice discloses the same limit and excluded fields.

## Production deployment order

1. Deploy and validate the stock Turnstile Spin Worker.
2. Onboard and verify Email Service resources.
3. Run `npm run deploy:dry`.
4. Run `npm run deploy`.
5. Add the returned Worker endpoint and public Turnstile sitekey to all 10 inquiry pages.
6. Keep the normal footer contact links available without restoring the retired inquiry-page four-channel panel.
7. Run local and live Playwright tests before announcing the form as available.
