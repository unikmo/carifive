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
| `CARIFIVE_LLM_API_KEY` or `OPENAI_API_KEY` | Optional. The chat box answers without a key. |
| `CARIFIVE_LLM_URL` | Optional OpenAI-compatible chat endpoint. Default `https://api.openai.com/v1/chat/completions`. |
| `CARIFIVE_LLM_MODEL` | Optional model name. Default `gpt-4o-mini`. |
| `AUDIT_FETCH_TIMEOUT_MS` | Per-request timeout. Default `8000`. |
| `AUDIT_FETCH_MAX_BYTES` | Largest page kept. Default `800000`. |

`CARIFIVE_FETCH_ALLOW_LOOPBACK=1` is honoured only when `NODE_ENV=test`. Do not set it in production.

Create the Stripe Prices to match `pricing.json`: €179 per month, and €1,611 per year (nine months paid, twelve months of support). Point the webhook at `/api/stripe/webhook` for `checkout.session.completed`.

## Deploy

`npm start` is the application. A container build is in `Dockerfile`.

The existing FTPS workflow still publishes the static pages from `main`. The reading, the saved checklist, the chat, and the payment step need this Node server. They do not run on a file-only host.

## Tests

```bash
npm test
```
