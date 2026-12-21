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
    annual: specific.annual || process.env.STRIPE_PRICE_ANNUAL || ""
  };
}

function stripeReady() {
  return !!(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_MONTHLY && process.env.STRIPE_PRICE_ANNUAL);
}

async function createCheckoutSession(input) {
  const plan = input.plan === "annual" ? "annual" : "monthly";
  const ids = priceIds(input.slug);
  const price = ids[plan];
  if (!stripeReady() || !price) {
    const sessionId = "demo_" + crypto.randomBytes(8).toString("hex");
    return {
      mode: "demo",
      id: sessionId,
      url: input.successUrl + (input.successUrl.indexOf("?") === -1 ? "?" : "&") + "session_id=" + sessionId + "&demo=1"
    };
  }
  const body = new URLSearchParams();
  body.set("mode", "subscription");
  body.set("line_items[0][price]", price);
  body.set("line_items[0][quantity]", "1");
  body.set("success_url", input.successUrl + (input.successUrl.indexOf("?") === -1 ? "?" : "&") + "session_id={CHECKOUT_SESSION_ID}");
  body.set("cancel_url", input.cancelUrl);
  body.set("client_reference_id", input.auditId);
  body.set("metadata[auditId]", input.auditId);
  body.set("metadata[plan]", plan);
  body.set("metadata[business]", input.business || "");
  if (input.email) body.set("customer_email", input.email);
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      authorization: "Bearer " + process.env.STRIPE_SECRET_KEY,
      "content-type": "application/x-www-form-urlencoded"
    },
    body: body
  });
  const payload = await response.json();
  if (!response.ok) {
    const error = new Error(payload.error && payload.error.message || "stripe-failed");
    error.code = "stripe-failed";
    throw error;
  }
  return { mode: "stripe", id: payload.id, url: payload.url };
}

function verifyWebhook(rawBody, header) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
  if (!secret) return { ok: false, reason: "no-webhook-secret" };
  const parts = String(header || "").split(",").reduce(function (map, part) {
    const bits = part.split("=");
    map[bits[0]] = bits.slice(1).join("=");
    return map;
  }, {});
  if (!parts.t || !parts.v1) return { ok: false, reason: "bad-signature" };
  const expected = crypto.createHmac("sha256", secret).update(parts.t + "." + rawBody).digest("hex");
  const given = Buffer.from(parts.v1);
  const want = Buffer.from(expected);
  if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return { ok: false, reason: "bad-signature" };
  const age = Math.abs(Date.now() / 1000 - Number(parts.t));
  if (age > 300) return { ok: false, reason: "stale" };
  return { ok: true, event: JSON.parse(rawBody) };
}

module.exports = { createCheckoutSession, verifyWebhook, stripeReady, priceIds };
