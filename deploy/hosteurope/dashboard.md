# Customer dashboard

Sign-in stays on carifive.de. LibreChat does not need a redirect change for this flow.

## Session

The existing `cf_session` cookie from `/api/auth/signin` and `/api/auth/verify` is the customer session. `/dashboard` redirects signed-out visitors to `/signup/?next=/dashboard`. After sign-in or email confirmation, the browser returns to `/dashboard`.

Set `CARIFIVE_AUTH_SECRET` and `CARIFIVE_PUBLIC_URL=https://carifive.de`.

## Social connect

Without provider credentials, Connect records `Requested` and does not mark the account connected.

To enable real OAuth, set:

- `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`
- `META_APP_ID` and `META_APP_SECRET` for Facebook and Instagram
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`

Redirect URI for every provider:

`https://carifive.de/api/dashboard/social/callback`

Approve & Schedule never publishes unless that provider is actually connected. Otherwise the draft is stored as approved and scheduled once connected.

## LibreChat

Nav Sign In no longer points at `https://chat.carifive.de/login`. The current Caddyfile already redirects `chat.carifive.de` to `https://carifive.de/intake/`. No LibreChat env change is required for the dashboard. If a direct LibreChat login should also land on the dashboard, set the LibreChat client redirect to `https://carifive.de/dashboard` on the VPS. Do not change that from this repo.

## Caddy

`/dashboard*` and `/api*` already send `X-Robots-Tag: noindex, nofollow, noarchive`. No Caddy change is required for the dashboard or `/pricing`.
