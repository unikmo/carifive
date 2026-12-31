# CariFive managed audit — acceptance and rollout

## Implemented in this branch

- Guided website/no-website intake (no chat). Separate, optional checklist-only route remains available for businesses without sites.
- OpenAI Responses API; GPT-6.2 Sol profile classification from actual site excerpts, then bounded web search (6 tool calls max) for independent local competitors, then Sol structured executive report, detailed report and three distinct campaign samples. Each sample contains objective, channel, audience, offer, actual copy, visual brief, CTA, and checks. No ads, posts or messages sent.
- Three different competitor hosts must have actually been found through search and their public sites must be opened with locality evidence; model output must include a literal matching excerpt. Failure to establish three competitors or a reliable location stops the full report rather than padding it. Observations have supporting source IDs and exact quotes; contradictory issues have quoted evidence. Models cannot be assumed to be factually correct solely because schema checks pass. Selective GPT-6.3 Astra review for conflicting, sensitive or unclear output; a rejected report fails closed.
- Successful public results reused for seven days, keyed by canonical URL/niche or trade and city, with new per-customer audit IDs; website queries/fragments and URL credentials are never sent. Private customer checklist/goals are stored separately on the owner record; no customer data is reused across audit records. Provider prompt-cache token reporting is recorded; cache hits are not guaranteed. Usage rows record input/output/cached tokens and search calls per successfully returned completion, not a complete billing ledger for provider failures.
- API model requests go only to the fixed OpenAI Responses endpoint with a dedicated server-side key; no client model key. The static server no longer serves dotfiles/deploy files. Public fetches pin DNS results and revalidate redirects.
- Async jobs avoid holding a proxy request open; spend limiter: max 2 new audits per IP/day, max 20/day default (configurable within 1–100), at most two concurrent unique audits in a single process. In-flight duplicate work coalesces. Do not run multiple instances without atomic shared limits. Trust X-Real-IP only from the local reverse proxy after verifying it overwrites incoming headers.
- Managed reports render in the page and provide printable HTML and server PDF downloads if Chrome is installed. Whitespace/print style remains white. Exact print-page bands are a separate browser/PDF acceptance gate.
- Legacy BYOT/LibreChat remains rollback code behind the managed-mode API guard; old links have been removed. No changes to Host Europe production, DNS, payment accounts, or the existing live deployments.

## Validation

1. Separate restricted OpenAI project API key: set CARIFIVE_AUDIT_API_KEY only in the restricted Host Europe validation environment. Enable CARIFIVE_MANAGED_AI=1; leave CARIFIVE_MANAGED_PAID_READY=0 and CARIFIVE_ENABLE_CHECKOUT=0. Start with a modest separate API budget and no automatic recharge. No credentials in Git or public files.
2. Run seven actual businesses in distinct listed niches and multiple countries; compare with existing WebPro-grade reports. Check the correct niche, actual services, three distinct genuine local direct competitors, source quotations, accurate issue/contradiction findings, no invented claims, specific three campaigns, visual briefs, CTAs. Check 5–6 and 14–18 actual printed pages with readable professional layout, then record latency, token usage and actual financial cost. Review data handling and access before pilot.
3. Retry the same URL and ensure cached public output is reused with separate customer IDs and no customer-specific content from another visitor. Test fresh/expired cache and feature gates, denial of private-IP/redirects, failures, concurrency and API spending controls. Verify no website fallback.
4. Only after quality, cost and reliability acceptance enable the **free** public flow. Never silently fall back to a shallow report or guarantee 20 seconds.
5. Independently implement and validate recurring Terra generation, approval/revision cap and schedule, exact usage allowance, secure tenant identity/RBAC, publishing integrations, GDPR/data retention, Stripe identity/tax/cancellation/renewal, and team functionality, before enabling paid subscriptions. Terra is selected for routine work, not yet wired into a paid scheduled service. Real payments remain blocked.

## References

https://developers.openai.com/api/docs/models/gpt-6.2-sol
https://developers.openai.com/api/docs/guides/tools-web-search
https://developers.openai.com/api/docs/guides/structured-outputs
https://developers.openai.com/api/docs/guides/prompt-caching

As of this branch: provider contract and seven cross-niche synthetic fixtures pass (no paid API calls). Live provider, competitive evidence quality, PDFs in real production, and VPS deployment have **not** been validated.
