"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const crypto = require("crypto");
const { createApp } = require("../server/index.js");
const Mail = require("../server/mailer.js");
const { hashPassword } = require("../server/accounts.js");

process.env.NODE_ENV = "test";

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () { resolve(server.address().port); });
  });
}

function close(server) {
  return new Promise(function (resolve) { server.close(function () { resolve(); }); });
}

function mockTransport() {
  const sent = [];
  return {
    sent: sent,
    sendMail: async function (message) {
      sent.push(message);
      const to = Array.isArray(message.to) ? message.to[0] : message.to;
      return { accepted: [to], messageId: "mock-" + sent.length };
    }
  };
}

async function waitFor(predicate, timeoutMs) {
  const until = Date.now() + (timeoutMs || 1000);
  while (Date.now() < until) {
    if (predicate()) return;
    await new Promise(function (resolve) { setTimeout(resolve, 15); });
  }
  throw new Error("timed out waiting for mail");
}

async function request(port, method, pathname, body, headers) {
  const payload = body == null ? null : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  const response = await fetch("http://127.0.0.1:" + port + pathname, {
    method: method,
    headers: Object.assign(payload ? { "content-type": "application/json" } : {}, headers || {}),
    body: payload,
    redirect: "manual"
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch (error) { json = null; }
  return { status: response.status, json: json, text: text, headers: response.headers };
}

function cookieFrom(response) {
  const raw = response.headers.get("set-cookie") || "";
  return raw.split(";")[0];
}

function codeFrom(message) {
  const match = String(message.text || "").match(/code: (\d{6})/);
  return match ? match[1] : "";
}

const tinyPdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n").toString("base64");

test("MAIL_FROM stays independent of SMTP_USER", function () {
  const previous = {
    SMTP_USER: process.env.SMTP_USER,
    MAIL_FROM: process.env.MAIL_FROM,
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_PASS: process.env.SMTP_PASS
  };
  process.env.SMTP_HOST = "mail.carifive.de";
  process.env.SMTP_USER = "hello@carifive.de";
  process.env.SMTP_PASS = "secret";
  process.env.MAIL_FROM = "CariFive <noreply@carifive.de>";
  try {
    assert.equal(Mail.smtpConfig().user, "hello@carifive.de");
    assert.equal(Mail.mailFrom(), "CariFive <noreply@carifive.de>");
    process.env.MAIL_FROM = "CariFive <hello@carifive.de>";
    assert.equal(Mail.smtpConfig().user, "hello@carifive.de");
    assert.equal(Mail.mailFrom(), "CariFive <hello@carifive.de>");
  } finally {
    Object.keys(previous).forEach(function (key) {
      if (previous[key] == null) delete process.env[key];
      else process.env[key] = previous[key];
    });
  }
});

test("mailer retries transient TLS errors and never retries auth or 5xx", async function () {
  let attempts = 0;
  const flaky = {
    sendMail: async function (message) {
      attempts += 1;
      if (attempts < 3) {
        const error = new Error("socket hang up");
        error.code = "ESOCKET";
        throw error;
      }
      return { accepted: [message.to], messageId: "ok" };
    }
  };
  await Mail.sendMail({ to: "user@example.test", subject: "Hi", text: "Hi" }, { transport: flaky, retryDelays: [1, 1, 1] });
  assert.equal(attempts, 3);

  attempts = 0;
  const auth = {
    sendMail: async function () {
      attempts += 1;
      const error = new Error("Invalid login");
      error.code = "EAUTH";
      error.responseCode = 535;
      throw error;
    }
  };
  await assert.rejects(function () {
    return Mail.sendMail({ to: "user@example.test", subject: "Hi", text: "Hi" }, { transport: auth, retryDelays: [1, 1, 1] });
  });
  assert.equal(attempts, 1);

  attempts = 0;
  const hard = {
    sendMail: async function () {
      attempts += 1;
      const error = new Error("mailbox unavailable");
      error.responseCode = 550;
      throw error;
    }
  };
  await assert.rejects(function () {
    return Mail.sendMail({ to: "user@example.test", subject: "Hi", text: "Hi" }, { transport: hard, retryDelays: [1, 1, 1] });
  });
  assert.equal(attempts, 1);
});

test("signup requires verification, existing active accounts stay active, resend is rate limited", async function () {
  const previousAdmin = process.env.ADMIN_NOTIFY_EMAIL;
  process.env.ADMIN_NOTIFY_EMAIL = "founder@example.test";
  const mail = mockTransport();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-mail-"));
  const app = createApp({ dataDir: dataDir, mailTransport: mail });
  const port = await listen(app);
  try {
    const created = await request(port, "POST", "/api/auth/signup", {
      name: "Jordan Hale",
      email: "jordan@example.test",
      password: "correct-horse"
    });
    assert.equal(created.status, 201, created.text);
    assert.equal(created.json.verificationRequired, true);
    const verifyMail = mail.sent.find(function (item) { return item.to === "jordan@example.test"; });
    assert.ok(verifyMail);
    const code = codeFrom(verifyMail);
    assert.match(code, /^\d{6}$/);
    const stored = app.store.load("account", "jordan@example.test");
    assert.equal(stored.emailVerified, false);
    assert.ok(stored.verifyCodeHash);
    assert.notEqual(stored.verifyCodeHash, code);
    assert.equal(stored.passwordHash.includes("correct-horse"), false);

    const blocked = await request(port, "POST", "/api/auth/signin", {
      email: "jordan@example.test",
      password: "correct-horse"
    });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.json.error, "email-unverified");

    const limited = await request(port, "POST", "/api/auth/resend", { email: "jordan@example.test" });
    assert.equal(limited.status, 429);

    const verified = await request(port, "POST", "/api/auth/verify", { email: "jordan@example.test", code: code });
    assert.equal(verified.status, 200, verified.text);
    const cookie = cookieFrom(verified);
    assert.match(cookie, /^cf_session=/);

    const signedIn = await request(port, "POST", "/api/auth/signin", {
      email: "jordan@example.test",
      password: "correct-horse"
    });
    assert.equal(signedIn.status, 200);

    app.store.save("account", "legacy@example.test", {
      email: "legacy@example.test",
      name: "Legacy Owner",
      passwordHash: hashPassword("legacy-pass")
    });
    const legacy = await request(port, "POST", "/api/auth/signin", {
      email: "legacy@example.test",
      password: "legacy-pass"
    });
    assert.equal(legacy.status, 200, legacy.text);

    await waitFor(function () {
      return mail.sent.some(function (item) {
        return item.to === "founder@example.test" && item.subject === "[CariFive] New Account Registration: Jordan Hale (jordan@example.test)";
      });
    });
    const alert = mail.sent.find(function (item) { return /Account Registration/.test(item.subject); });
    assert.match(alert.text, /Timestamp:/);
    assert.match(alert.text, /User Name: Jordan Hale/);
    assert.match(alert.text, /User Email: jordan@example.test/);
    assert.match(alert.text, /Action Taken:/);
    assert.match(alert.html, /<pre /);

    const unverified = {
      email: "pending@example.test",
      name: "Pending User",
      passwordHash: hashPassword("pending-pass"),
      emailVerified: false,
      verificationRequired: true
    };
    app.store.save("account", unverified.email, unverified);
    const sessionToken = "unverified-session-token";
    const sessionHash = crypto.createHmac("sha256", process.env.CARIFIVE_AUTH_SECRET || process.env.CARIFIVE_BYOT_SECRET || "test-auth-secret").update(sessionToken).digest("hex");
    app.store.save("account-session", sessionHash, { email: unverified.email, expiresAt: Date.now() + 60000 });
    const paid = await request(port, "POST", "/api/checkout", { auditId: "missing" }, { cookie: "cf_session=" + sessionToken });
    assert.equal(paid.status, 403);
    assert.equal(paid.json.error, "email-unverified");
  } finally {
    await close(app);
    app.store.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (previousAdmin == null) delete process.env.ADMIN_NOTIFY_EMAIL;
    else process.env.ADMIN_NOTIFY_EMAIL = previousAdmin;
  }
});

test("homepage PDF delivery emails the attachment and alerts admin", async function () {
  const previousAdmin = process.env.ADMIN_NOTIFY_EMAIL;
  const previousUrl = process.env.CARIFIVE_PUBLIC_URL;
  process.env.ADMIN_NOTIFY_EMAIL = "founder@example.test";
  process.env.CARIFIVE_PUBLIC_URL = "https://carifive.de";
  const mail = mockTransport();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-pdf-"));
  const app = createApp({ dataDir: dataDir, mailTransport: mail });
  const port = await listen(app);
  try {
    const delivered = await request(port, "POST", "/api/homepage-reports/deliver", {
      contactName: "Alex Rivera",
      email: "alex@example.test",
      website: "https://rivera.example",
      notes: "",
      pdf: tinyPdf
    });
    assert.equal(delivered.status, 200, delivered.text);
    assert.equal(delivered.json.emailSent, true);
    assert.match(delivered.json.downloadUrl, /^\/api\/homepage-reports\/hpr_[a-f0-9]{32}\/download\?token=/);
    const userMail = mail.sent.find(function (item) { return item.to === "alex@example.test"; });
    assert.ok(userMail);
    assert.equal(userMail.attachments[0].filename, "CariFive-Executive-Report.pdf");
    assert.equal(Buffer.from(userMail.attachments[0].content).subarray(0, 5).toString(), "%PDF-");
    assert.match(userMail.text, /https:\/\/carifive.de\/api\/homepage-reports\//);
    const pdf = await fetch("http://127.0.0.1:" + port + delivered.json.downloadUrl);
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    await waitFor(function () {
      return mail.sent.some(function (item) {
        return item.subject === "[CariFive] New PDF Report: Alex Rivera (alex@example.test)";
      });
    });
    const alert = mail.sent.find(function (item) { return /PDF Report/.test(item.subject); });
    assert.match(alert.text, /Submitted Website\/Business Description: https:\/\/rivera.example/);
    const home = await request(port, "GET", "/");
    assert.doesNotMatch(home.text, /Email delivery is currently unavailable/);
  } finally {
    await close(app);
    app.store.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (previousAdmin == null) delete process.env.ADMIN_NOTIFY_EMAIL;
    else process.env.ADMIN_NOTIFY_EMAIL = previousAdmin;
    if (previousUrl == null) delete process.env.CARIFIVE_PUBLIC_URL;
    else process.env.CARIFIVE_PUBLIC_URL = previousUrl;
  }
});

test("paid checkout sends a non-blocking admin alert", async function () {
  const vars = {
    NODE_ENV: "production",
    CARIFIVE_ENABLE_CHECKOUT: "1",
    STRIPE_SECRET_KEY: "sk_test_fake",
    STRIPE_WEBHOOK_SECRET: "whsec_test_only",
    STRIPE_PRICE_MONTHLY: "price_monthly",
    STRIPE_PRICE_ANNUAL: "price_annual",
    CARIFIVE_PUBLIC_URL: "https://carifive.de",
    ADMIN_NOTIFY_EMAIL: "founder@example.test"
  };
  const before = Object.fromEntries(Object.keys(vars).map(function (key) { return [key, process.env[key]]; }));
  Object.assign(process.env, vars);
  const mail = mockTransport();
  const data = fs.mkdtempSync(path.join(os.tmpdir(), "cf-mail-billing-"));
  let metadata;
  const stripeTransport = async function (url, options) {
    if (url.includes("/prices/")) {
      const id = url.split("/").pop();
      const amounts = { price_monthly: 17900, price_annual: 161100 };
      return { ok: true, json: async function () { return { id: id, currency: "eur", active: true, unit_amount: amounts[id], recurring: { interval: id === "price_annual" ? "year" : "month", interval_count: 1 } }; } };
    }
    metadata = {
      auditId: options.body.get("metadata[auditId]"),
      attempt: options.body.get("metadata[attempt]"),
      plan: options.body.get("metadata[plan]"),
      locations: options.body.get("metadata[locations]")
    };
    return { ok: true, json: async function () { return { id: "cs_test_mock", url: "https://checkout.stripe.com/mock", expires_at: Math.floor(Date.now() / 1000) + 300 }; } };
  };
  const app = createApp({ dataDir: data, stripeTransport: stripeTransport, mailTransport: mail });
  await new Promise(function (resolve) { app.listen(0, "127.0.0.1", resolve); });
  const port = app.address().port;
  try {
    app.store.save("audit", "audit_mail", {
      id: "audit_mail",
      audit: { niche: { slug: "hvac", addon: "HVAC" }, url: "https://heat.example", id: "draft", summary: {}, detailed: {}, corrections: [] },
      brief: { goals: "Win customers", how: [] },
      checklist: { answers: { goals: "Win customers" } },
      onboarding: { contact: "Pat Lee", email: "pat@example.test", business: "Lee Heat", plan: "monthly", locations: 1, paid: false }
    });
    const checkout = await request(port, "POST", "/api/checkout", { auditId: "audit_mail", plan: "monthly", locations: 1 });
    assert.equal(checkout.status, 200, checkout.text);
    const object = { id: "cs_test_mock", metadata: metadata, mode: "subscription", payment_status: "paid", currency: "eur", amount_subtotal: 17900, subscription: "sub_mail" };
    const raw = JSON.stringify({ id: "evt_mail", type: "checkout.session.completed", created: Math.floor(Date.now() / 1000), livemode: false, data: { object: object } });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac("sha256", vars.STRIPE_WEBHOOK_SECRET).update(timestamp + "." + raw).digest("hex");
    const webhook = await request(port, "POST", "/api/stripe/webhook", raw, { "stripe-signature": "t=" + timestamp + ",v1=" + sig });
    assert.equal(webhook.status, 200, webhook.text);
    await waitFor(function () {
      return mail.sent.some(function (item) {
        return item.subject === "[CariFive] New Paid Checkout: Pat Lee (pat@example.test)";
      });
    });
    const alert = mail.sent.find(function (item) { return /Paid Checkout/.test(item.subject); });
    assert.match(alert.text, /Action Taken: Payment confirmed/);
  } finally {
    await close(app);
    app.store.close();
    fs.rmSync(data, { recursive: true, force: true });
    Object.keys(vars).forEach(function (key) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    });
    process.env.NODE_ENV = "test";
  }
});
