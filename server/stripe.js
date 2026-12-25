"use strict";
const crypto = require("crypto");

function priceIds(slug) {
  let map = {};
  if (process.env.STRIPE_PRICE_BY_BUSINESS) {
    try { map = JSON.parse(process.env.STRIPE_PRICE_BY_BUSINESS); } catch (error) { map = {}; }
  }
  const specific = map[slug] || {};
  return {
    monthly: specific.monthly || process.env.STRIPE_PRICE_MONTHLY || "",
    annual: specific.annual || process.env.STRIPE_PRICE_ANNUAL || "",
    team: process.env.STRIPE_PRICE_TEAM_MONTHLY || "",
    extraLocation: process.env.STRIPE_PRICE_EXTRA_LOCATION_MONTHLY || ""
  };
}

function stripeReady() {
  return !!(process.env.CARIFIVE_ENABLE_CHECKOUT === "1" && process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET && process.env.STRIPE_PRICE_MONTHLY && process.env.STRIPE_PRICE_ANNUAL && /^https:\/\//.test(process.env.CARIFIVE_PUBLIC_URL || ""));
}

function checkoutLines(quote, ids) {
  if (!quote || quote.error || quote.quoteOnly) throw Object.assign(new Error("invalid-plan"), {code:"invalid-plan"});
  const items = [{ price: ids[quote.plan], quantity: 1 }];
  if (quote.plan === "team" && quote.extraLocations) items.push({ price: ids.extraLocation, quantity: quote.extraLocations });
  if (items.some(item => !/^price_[A-Za-z0-9_]+$/.test(item.price || ""))) throw Object.assign(new Error("price-unconfigured"), {code:"price-unconfigured"});
  return items;
}

function checkoutParams(input, ids) {
  const quote = input.quote;
  const body = new URLSearchParams();
  body.set("mode", "subscription");
  checkoutLines(quote, ids).forEach(function(item, i) {
    body.set("line_items[" + i + "][price]", item.price);
    body.set("line_items[" + i + "][quantity]", String(item.quantity));
  });
  body.set("success_url", input.successUrl + (input.successUrl.includes("?") ? "&" : "?") + "session_id={CHECKOUT_SESSION_ID}");
  body.set("cancel_url", input.cancelUrl);
  body.set("client_reference_id", input.auditId);
  for (const [key, value] of Object.entries({ auditId:input.auditId, plan:quote.plan, locations:String(quote.locations), attempt:input.attemptId })) {
    body.set("metadata[" + key + "]", value);
    body.set("subscription_data[metadata][" + key + "]", value);
  }
  if (input.email) body.set("customer_email", input.email);
  body.set("integration_identifier", "carifive-" + crypto.randomBytes(8).toString("hex").replace(/[0-9]/g,"a").slice(0,8));
  // No trial or deferred collection. Stripe charges the recurring first invoice at checkout.
  return body;
}

async function createCheckoutSession(input, transport = fetch) {
  const quote = input.quote;
  if (quote.quoteOnly || (quote.plan === "team" && process.env.CARIFIVE_TEAM_READY !== "1")) {
    return {mode:"quote", id:"quote_" + crypto.randomBytes(8).toString("hex"), quote};
  }
  if (!stripeReady()) {
    if (process.env.NODE_ENV !== "test") return {mode:"unavailable", quote};
    const id = "demo_" + crypto.randomBytes(8).toString("hex");
    return {mode:"demo", id, quote, url:input.successUrl + (input.successUrl.includes("?") ? "&" : "?") + "session_id=" + id + "&demo=1"};
  }
  const ids = priceIds(input.slug);
  const items = checkoutLines(quote, ids);
  // Validate the configured prices, currency, interval and unit amount before accepting a payment.
  const expected = quote.plan === "team" ? [input.team.monthly, ...(quote.extraLocations ? [input.team.extraLocationMonthly] : [])] : [quote.amount];
  const headers = {authorization:"Bearer " + process.env.STRIPE_SECRET_KEY, "Stripe-Version":"2026-12-16.endive"};
  for(let i=0; i<items.length; i++) {
    const response = await transport("https://api.stripe.com/v1/prices/" + encodeURIComponent(items[i].price), {headers, signal:AbortSignal.timeout(10000)});
    const price = await response.json();
    if (!response.ok || price.id !== items[i].price || price.active !== true || price.currency !== "eur" || price.unit_amount !== expected[i]*100 || price.recurring?.interval !== quote.interval || price.recurring?.interval_count !== 1) {
      throw Object.assign(new Error("configured-price-mismatch"), {code:"configured-price-mismatch"});
    }
  }
  const body = checkoutParams(input, ids);
  // Use a stable identifier when the same checkout attempt is retried.
  body.set("integration_identifier", input.integrationIdentifier);
  const response = await transport("https://api.stripe.com/v1/checkout/sessions", {
    method:"POST", headers:{...headers,"content-type":"application/x-www-form-urlencoded","Idempotency-Key":input.attemptId},body,signal:AbortSignal.timeout(15000)
  });
  const payload = await response.json();
  if (!response.ok || !payload.id || !payload.url) throw Object.assign(new Error("stripe-failed"), {code:"stripe-failed"});
  return {mode:"stripe", id:payload.id, url:payload.url, quote, expiresAt:payload.expires_at};
}

function verifyWebhook(rawBody, header) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
  if (!secret) return {ok:false,reason:"no-webhook-secret"};
  const fields = String(header || "").split(",").map(part => part.split("="));
  const timestamp = fields.find(part => part[0] === "t")?.[1];
  const signatures = fields.filter(part => part[0] === "v1").map(part => part[1]);
  if (!/^\d+$/.test(timestamp || "") || !signatures.length) return {ok:false,reason:"bad-signature"};
  const age = Math.abs(Date.now()/1000-Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return {ok:false,reason:"stale"};
  const want = Buffer.from(crypto.createHmac("sha256",secret).update(timestamp+"."+rawBody).digest("hex"));
  if (!signatures.some(signature => { const given=Buffer.from(signature||""); return given.length===want.length && crypto.timingSafeEqual(given,want); })) return {ok:false,reason:"bad-signature"};
  try { return {ok:true,event:JSON.parse(rawBody)}; } catch(error) {return {ok:false,reason:"bad-payload"};}
}
module.exports={createCheckoutSession, verifyWebhook, stripeReady, priceIds, checkoutLines, checkoutParams};
