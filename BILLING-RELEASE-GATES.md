# Organisation-based pricing and upfront collection

| Plan | Recurring EUR price | Scope |
|---|---:|---|
| Single Business monthly | 179/month | one brand, one location, one owner |
| Single Business annual | 1611/year | same scope, twelve months for the price of nine |
| Multi-Location / Team | 490/month | same brand, up to three locations, five named seats |
| Additional location | 99/month each | fourth and subsequent locations under same brand |
| Enterprise | tailored quote | distinct brands or complex governance |

Monthly or annual payment is due at the start of the selected subscription cycle, with no trial. Checkout uses server-selected recurring Price IDs, verifies active EUR prices/intervals/amounts, and calculates additional location quantities on the server. A team quote can be recorded before checkout is activated. Payment is not confirmed from browser query parameters; a signed matching Checkout event with paid status is required. Renewal failures and cancellation stop paid kit access.

## Activation checklist
- This is a review build; no real Stripe transaction was sent. Do not set CARIFIVE_ENABLE_CHECKOUT=1 just because keys exist.
- Confirm the correct CariFive Stripe account and business registration, restricted production key, tax/VAT and invoice treatment, cancellation/renewal terms, and customer-facing terms. Configure four recurring Price IDs; test in an isolated Stripe sandbox using synthetic data and the documented signed webhooks.
- Confirm client account ownership and tenant isolation on **every** paid endpoint (current audit-ID flow is not sufficient for public billing), role-scoped access, and secure customer portal or verified cancellation workflow. Test payment succeeded, delayed, failed, duplicated, cancelled and renewal. No release if any is unverified.
- Service entitlements must include a defined model allowance; current BYOT prototype is not the all-in-one product yet. Do not collect money before promised features are usable.
- Team checkout remains separately gated pending real per-location workspaces, five named team seats and approval routing. Separate brands and advanced governance need scoped quotes. No charge for a quote.
- Deploy only to the existing Host Europe server once the current Windows working copy is reconciled. Do not replace production or alter other project payments.
