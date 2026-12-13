# CariFive

CariFive reads a business’s public website, then walks the owner through a checklist, a growth brief, and yearly implementation support.

```bash
npm start
```

The site and the API listen on port 8787, or `PORT`. Audits, checklists, uploads, briefs, chat transcripts, and onboarding records are stored in `data/carifive.sqlite`. No external database is required.

## What a visitor does

1. They give a website, or choose a kind of business if they have none. The server opens the public pages, with timeouts and blocks on private and metadata addresses.
2. They receive a short decision brief and a longer audit. Quotes are marked VERIFIED only when a page was opened. Silence stays BLOCKED. Goals are not used yet.
3. They correct the reading and write what they want. They can also upload the checklist file.
4. A growth brief supports or challenges those goals.
5. They see the yearly price and complete onboarding. Stripe runs when it is configured. Otherwise the same step saves a demo record and does not charge a card.

## Environment

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port. Default `8787`. |
| `DATA_DIR` | Where the SQLite file is written. Default `./data`. |
| `STRIPE_SECRET_KEY` | Secret key for Checkout. Omit it to keep demo mode. |
| `STRIPE_WEBHOOK_SECRET` | Signs `POST /api/stripe/webhook`. |
| `STRIPE_PRICE_MONTHLY` | Stripe Price id for the €179 monthly introduction. |
| `STRIPE_PRICE_ANNUAL` | Stripe Price id for the €1,611 pay-9-use-12 year. |
| `STRIPE_PRICE_BY_BUSINESS` | Optional JSON map of business slug to `{ "monthly": "price_...", "annual": "price_..." }`. Falls back to the two prices above. Amounts shown on the page still come from `pricing.json`, including `byAddon` overrides. |
| `CARIFIVE_BYOT_SECRET` | Required in production. Encrypts each client's model key at rest. Without it, a temporary key is used and a warning is printed. |
| `CARIFIVE_LLM_API_KEY` or `OPENAI_API_KEY` | CariFive's own key. Powers the public chat and, when `CARIFIVE_LLM_ENRICH=1`, a short note on a reading or growth brief. Never used for a client's ongoing paid work. |
| `CARIFIVE_LLM_URL` | Optional OpenAI-compatible chat endpoint for CariFive's own key. Default `https://api.openai.com/v1/chat/completions`. |
| `CARIFIVE_LLM_MODEL` | Optional model name for CariFive's own key. Default `gpt-4o-mini`. |
| `CARIFIVE_LLM_ENRICH` | Set to `1` to add that short note. Leave unset to keep the reading exactly as the evidence builder wrote it. |
| `AUDIT_FETCH_TIMEOUT_MS` | Per-request timeout. Default `8000`. |
| `AUDIT_FETCH_MAX_BYTES` | Largest page kept. Default `800000`. |

`CARIFIVE_FETCH_ALLOW_LOOPBACK=1` is honoured only when `NODE_ENV=test`. Do not set it in production.

Create the Stripe Prices to match `pricing.json`: €179 per month, and €1,611 per year (nine months paid, twelve months of support). Point the webhook at `/api/stripe/webhook` for `checkout.session.completed`.

## Model access

The public chat, and any optional note on a free reading or growth brief, use CariFive's own key (`CARIFIVE_LLM_API_KEY` or `OPENAI_API_KEY`).

After onboarding, the client connects their own key for ongoing work: OpenAI, Anthropic, xAI, or another compatible service. That key is encrypted with `CARIFIVE_BYOT_SECRET` and only the last four characters are shown again. Ongoing implementation calls use that key alone. If the client has not connected one, the call stops. It does not borrow CariFive's key.

## Deploy on Host Europe

Production is a Node process on a Host Europe server, with nginx or Apache in front of it. A container build remains in `Dockerfile` for the same process. The FTPS workflow can still publish the static pages from `main`. The reading, saved checklist, chat, and payment need the Node server.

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
