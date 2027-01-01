# CariFive

CariFive is the marketing kit for a specific kind of business. It reads what is public, takes the owner’s customer and revenue goals, writes a marketing plan, and after payment prepares monthly drafts. Publishing, sending, and spend changes wait for the client’s approval.

```bash
npm start
```

The site and the API listen on port 8787, or `PORT`. Audits, checklists, uploads, briefs, LibreChat conversation state, and onboarding records are stored in `data/carifive.sqlite`. No external database is required.

## What a visitor does

1. They give a website, or choose a kind of business if they have none. The server opens the public pages, with timeouts and blocks on private and metadata addresses.
2. They receive a short decision brief and a longer audit. Quotes are marked VERIFIED only when a page was opened. Silence stays BLOCKED. Goals are not used yet.
3. They correct the reading and write what they want. They can also upload the checklist file.
4. A marketing plan supports or challenges those goals and shows how to win those customers, including unusual approaches for the niche.
5. They select a paid-upfront monthly or annual subscription, or request a team quote. In production, payment is disabled until explicitly activated; no paid access until a verified Stripe webhook confirms payment.
6. The monthly kit drafts social posts, first contact, follow-up, community replies, email, review requests, page copy, and customer stories. Paid marketing stays off until the client allows it. Every publish, send, or spend change stays a draft until the client approves it.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port. Default `8787`. |
| `HOST` | Bind address. Default `127.0.0.1`, so only the local proxy can reach the port. The container image sets `0.0.0.0`. |
| `DATA_DIR` | Where the SQLite file is written. Default `./data`. |
| `STRIPE_SECRET_KEY` | Secret key for Checkout. Omit it to keep demo mode. |
| `STRIPE_WEBHOOK_SECRET` | Signs `POST /api/stripe/webhook`. |
| `STRIPE_PRICE_MONTHLY` | Stripe Price id for the €179 monthly introduction. |
| `STRIPE_PRICE_ANNUAL` | Stripe Price id for the €1,611 pay-9-use-12 year. |
| `STRIPE_PRICE_BY_BUSINESS` | Optional JSON map of business slug to `{ "monthly": "price_...", "annual": "price_..." }`. Falls back to the two prices above. Amounts shown on the page still come from `pricing.json`, including `byAddon` overrides. |
| `CARIFIVE_BYOT_SECRET` | Required in production. Encrypts each client's model key at rest. Without it, a temporary key is used and a warning is printed. |
| `CARIFIVE_PUBLIC_URL` | Site origin used in download and onboarding links. Example `https://carifive.de`. |
| `LIBRECHAT_URL` | Where the site sends a visitor to talk. Default `/chat/`. On Host Europe set `https://carifive.de/chat/` or `https://chat.carifive.de`. |
| `LIBRECHAT_BRIDGE_SECRET` or `CARIFIVE_BRIDGE_SECRET` | Bearer secret LibreChat sends to the bridge. Required in production. Leave unset only for local development and tests. |
| `CARIFIVE_LLM_API_KEY` or `OPENAI_API_KEY` | CariFive's own key. Used only when `CARIFIVE_LLM_ENRICH=1` to add a short note on a reading or growth brief. Never used for a client's ongoing paid work, and never as the public conversation. |
| `CARIFIVE_LLM_URL` | Optional OpenAI-compatible chat endpoint for CariFive's own key. Default `https://api.openai.com/v1/chat/completions`. |
| `CARIFIVE_LLM_MODEL` | Optional model name for CariFive's own key. Default `gpt-4o-mini`. |
| `CARIFIVE_LLM_ENRICH` | Set to `1` to add that short note. Leave unset to keep the reading exactly as the evidence builder wrote it. |
| `AUDIT_FETCH_TIMEOUT_MS` | Per-request timeout. Default `8000`. |
| `AUDIT_FETCH_MAX_BYTES` | Largest page kept. Default `800000`. |
| `CARIFIVE_ADMIN_USER` | Username for `/admin` and `GET /api/admin/inquiries`. Default `admin`. |
| `CARIFIVE_ADMIN_PASSWORD` | Required to open the inquiry viewer. Never commit this value. If unset, `/admin` returns 503. |
| `MAIL_TRANSPORT` | `smtp` (default), `resend`, or `mailgun`. |
| `SMTP_HOST` | Mail server. Production: `mail.carifive.de`. Alias: `CARIFIVE_SMTP_HOST`. |
| `SMTP_PORT` | `465` for TLS, or `587` for STARTTLS. Alias: `CARIFIVE_SMTP_PORT`. |
| `SMTP_SECURE` | `true` for port 465. Alias inferred from port when unset. |
| `SMTP_USER` | Mailbox login, independent of `MAIL_FROM`. Production authenticates as `hello@carifive.de`. Alias: `CARIFIVE_SMTP_USER`. |
| `SMTP_PASS` | Mailbox password. Never commit this value. Alias: `CARIFIVE_SMTP_PASS`. |
| `MAIL_FROM` | Visible From address, independent of `SMTP_USER`. Prefer `CariFive <noreply@carifive.de>` when the server accepts it; otherwise use the SMTP login address. Alias: `CARIFIVE_REPORT_FROM`. |
| `MAIL_REPLY_TO` | Optional Reply-To address. |
| `RESEND_API_KEY` | Required only when `MAIL_TRANSPORT=resend`. |
| `MAILGUN_API_KEY` | Required only when `MAIL_TRANSPORT=mailgun`. |
| `MAILGUN_DOMAIN` | Required only when `MAIL_TRANSPORT=mailgun`. |
| `ADMIN_NOTIFY_EMAIL` | Founder inbox for signup, PDF, and paid-checkout alerts. |
| `CARIFIVE_AUTH_SECRET` | Signs account sessions and hashes email-verification tokens. |

`CARIFIVE_FETCH_ALLOW_LOOPBACK=1` is honoured only when `NODE_ENV=test`. Do not set it in production.

Create four recurring Stripe Prices to match `pricing.json`: Single Business €179/month or €1,611/year; Multi-Location / Team €490/month; additional locations €99/month per location beyond three. All are collected upfront by subscription Checkout, without trials; the team price includes five seats. Separate brands use a custom quote. Configure `STRIPE_PRICE_TEAM_MONTHLY` and `STRIPE_PRICE_EXTRA_LOCATION_MONTHLY` in addition to the standard Price IDs. The API verifies each active Stripe price in EUR against the server-calculated total before opening checkout.

Keep `CARIFIVE_ENABLE_CHECKOUT=0` until the correct account, real restricted key, webhook, tax treatment, identity/tenant access, subscription cancellation route, and included model usage are validated. Set `CARIFIVE_TEAM_READY=1` only after real team features are accepted; otherwise a team selection saves a quote request without collecting money. Point the webhook at `/api/stripe/webhook` for checkout.session.completed, checkout.session.async_payment_succeeded, invoice.paid, invoice.payment_failed, customer.subscription.updated, customer.subscription.paused and customer.subscription.deleted. Signature, stored checkout reference, payment status and amount are checked. Test using a separate sandbox with synthetic data, never real cards. See BILLING-RELEASE-GATES.md.

## Managed AI workflow (new, release gated)

The customer uses website intake and an approval workflow, never a blank chat or their own API key. For now the production gate is off: `CARIFIVE_MANAGED_AI=0`. Set `CARIFIVE_AUDIT_API_KEY` to a restricted dedicated OpenAI project key on Host Europe, not a shared ChatGPT/other venture credential. After provider validation set `CARIFIVE_MANAGED_AI=1` on a restricted validation instance.

The Sol model reads public site evidence and classifies the niche, runs bounded independent web search, and creates the structured executive and full reports plus three campaign examples. Source IDs and exact quotes are validated, three competitor websites must be retrieved with geographic evidence, and contradictory/sensitive cases require Astra review. If sources are insufficient the full report is not presented. A no-website checklist remains available. See MANAGED-AUDIT-RELEASE-GATES.md.

A seven-day public snapshot cache reuses successful audits; every visitor gets a fresh private record, and confirmed goals and corrections are not placed in that cache. Provider input/cached/output token counts and search calls are recorded. Scheduling, actual channel publishing, team roles and subscription access are separate release gates; Terra is the selected routine-generation model but not live recurring service. Paid checkout stays disabled. LibreChat and BYOT remain only as backwards-compatible rollback code, no public links or managed-mode API access.

## Deploy on Host Europe

Production is a Node process on a Host Europe server, with nginx or Apache in front of it. The new proxy templates redirect old chat URLs to guided intake. A container build remains in `Dockerfile` for the same process. The FTPS workflow can still publish the static pages from `main`. The reading, saved checklist, conversation bridge, and payment need the Node server. The legacy LibreChat process is not required by the managed workflow.

1. Install Node.js 22 on the server.
2. Place the app at `/var/www/carifive`.
3. Copy `deploy/hosteurope/.env.example` to `/var/www/carifive/.env` and fill it in. `CARIFIVE_BYOT_SECRET` must be set. Do not disable TLS certificate checks.
4. Install a real certificate for `carifive.de` at the paths named in the proxy config, or change those paths to the certificate Host Europe issued.
5. Run `npm ci --omit=dev`.
6. Install `deploy/hosteurope/carifive.service` as `/etc/systemd/system/carifive.service`, then `systemctl enable --now carifive`.
7. Use `deploy/hosteurope/nginx-carifive.conf` or, on a managed server that only offers Apache, `deploy/hosteurope/apache-vhost.conf`. Enable the proxy modules Apache needs (`proxy`, `proxy_http`, `headers`, `ssl`).
8. Confirm `https://carifive.de/api/health` returns `{"ok":true}`.

GitHub can repeat steps 2, 5, and the restart when these secrets are set: `HOSTEUROPE_SSH_HOST`, `HOSTEUROPE_SSH_USER`, `HOSTEUROPE_SSH_KEY`, `HOSTEUROPE_SSH_KNOWN_HOSTS`, and optionally `HOSTEUROPE_SSH_PORT` and `HOSTEUROPE_APP_DIR`. The workflow is `.github/workflows/deploy-hosteurope-server.yml`. It checks the server host key. It does not turn certificate checks off. Until the secrets exist, the workflow does not run.

## Tests

```bash
npm test
```
