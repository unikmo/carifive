# Growth-engine positioning · review build (2026-12-25)

Base: 7a2ff77 (open PR #3). This branch is for review, not an automatic production release. Existing Host Europe deployment paths and billing are unchanged. Do not deploy from this branch until the actual marketing service matches the public offer.

## Implemented and tested locally
- Homepage: outcome-first value proposition, illustrative dental post, direct URL entry, explicit no-website route, pricing and proposed optional Digital Foundation Pack.
- Four sector pages: sector-specific friction, examples and existing family links; hospitality prioritizes revenue from bookings already won as well as new bookings. Existing 58 niche playbooks preserved.
- No-website route asks for trade and city, avoids automatic requests when selecting a trade, includes three niche-based campaign directions, carries owner-supplied area into the checklist.
- Website path starts the existing public audit directly from the URL input; campaign examples are conditional on confirmed offer/capacity and do not manufacture competitor facts.
- Follow-up channel/workflow is collected and carried through submission into the plan and follow-up draft.
- House AI synthesis now respects the existing explicit opt-in flag; local QA uses no external model keys or payment integration.

## Commercial release gates (not implemented / not verified)
1. Real competitor discovery: the current server returns an empty independent competitor set. Connect a verified discovery source, match trade/city, fetch three legitimate competing websites, cite evidence and handle search failure. No-website customers require that same independent discovery. No fabricated results.
2. Deliver a meaningful first result within 60 seconds (target, not promise); longer report can complete asynchronously. Test at least seven unrelated niches in multiple cities using live public websites and check actual services, named competitors, citations and campaign relevance.
3. Inclusive model usage: source still uses customer model keys. Replace with service-side authenticated account quotas/cost controls and metering; verify subscription entitlement, fair use and real cost before claiming included AI. Existing €179/month and €1,611 annual price is unchanged; no Stripe changes.
4. Digital Foundation Pack: proposed €299–€499 scope; not a checkout product. Confirm domain ownership/hosting, consent, platform-account ownership, review and handoff, ongoing maintenance scope, and setup labor before sale. Keep as guided/assisted setup rather than claiming automated third-party account creation.
5. Complete and verify real publishing/CRM/Google Ads integrations, tenant authorization and approval gating. Current kit marks approvals but does not publish or send. No paid marketing without approval.
6. Reconcile this review branch with the Windows working copy (which may be newer) and the earlier 58-addon engine; no replacing it without source reconciliation. Validate the actual Host Europe release and customer journey end to end. Use the existing Host Europe infrastructure exclusively.
