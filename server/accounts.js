"use strict";

const crypto = require("crypto");
const Mail = require("./mailer");
const { sendAdminAlert } = require("./admin-alert");

const SESSION_COOKIE = "cf_session";
const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const RESEND_HOUR_MAX = 5;
const emailTest = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clip(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function authSecret() {
  return process.env.CARIFIVE_AUTH_SECRET || process.env.CARIFIVE_BYOT_SECRET || (process.env.NODE_ENV === "test" ? "test-auth-secret" : "");
}

function hashValue(value) {
  return crypto.createHmac("sha256", authSecret() || "carifive").update(String(value)).digest("hex");
}

function hashPassword(password, salt) {
  const used = salt || crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), used, 32).toString("hex");
  return used + ":" + hash;
}

function passwordMatches(password, stored) {
  const parts = String(stored || "").split(":");
  if (parts.length !== 2) return false;
  const check = hashPassword(password, parts[0]);
  const a = Buffer.from(check);
  const b = Buffer.from(stored);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function looksLikeEmail(value) {
  return emailTest.test(value);
}

function publicOrigin() {
  return String(process.env.CARIFIVE_PUBLIC_URL || "https://carifive.de").replace(/\/$/, "");
}

function accountId(email) {
  return clip(email, 180).toLowerCase();
}

function isActive(account) {
  if (!account) return false;
  if (account.emailVerified === true) return true;
  if (account.legacyActive === true) return true;
  if (account.verificationRequired === false) return true;
  if (account.emailVerified == null && account.verificationRequired == null && account.legacyActive == null) return true;
  return false;
}

function parseCookies(header) {
  const out = {};
  String(header || "").split(";").forEach(function (part) {
    const split = part.indexOf("=");
    if (split < 0) return;
    const key = part.slice(0, split).trim();
    const value = part.slice(split + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  });
  return out;
}

function cookieHeader(token, maxAgeSec) {
  const parts = [
    SESSION_COOKIE + "=" + encodeURIComponent(token),
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=" + maxAgeSec
  ];
  if (process.env.NODE_ENV === "production") parts.push("Secure");
  return parts.join("; ");
}

function clearCookieHeader() {
  return SESSION_COOKIE + "=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
}

function sixDigit() {
  return String(crypto.randomInt(0, 1000000)).padStart(6, "0");
}

function issueVerification(account) {
  const token = crypto.randomBytes(24).toString("hex");
  const code = sixDigit();
  account.verifyTokenHash = hashValue(token);
  account.verifyCodeHash = hashValue(code);
  account.verifyExpiresAt = Date.now() + VERIFY_TTL_MS;
  account.verifySentAt = Date.now();
  return { token, code };
}

function verificationMail(account, issued) {
  const link = publicOrigin() + "/verify/?token=" + encodeURIComponent(issued.token);
  const text = [
    "Confirm your CariFive account.",
    "",
    "Open this link: " + link,
    "Or enter this code: " + issued.code,
    "",
    "The link and code expire in 24 hours."
  ].join("\n");
  const html = "<p>Confirm your CariFive account.</p>" +
    "<p><a href=\"" + link + "\">Confirm email</a></p>" +
    "<p>Or enter this code: <strong>" + issued.code + "</strong></p>" +
    "<p>The link and code expire in 24 hours.</p>";
  return {
    to: account.email,
    subject: "Confirm your CariFive email",
    text: text,
    html: html
  };
}

function createSession(store, account) {
  const token = crypto.randomBytes(24).toString("hex");
  store.save("account-session", hashValue(token), {
    email: account.email,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS
  });
  return token;
}

function loadAccount(store, email) {
  return store.load("account", accountId(email));
}

function saveAccount(store, account) {
  store.save("account", account.email, account);
  return account;
}

function sessionAccount(store, req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return null;
  const session = store.load("account-session", hashValue(token));
  if (!session || session.expiresAt < Date.now()) return null;
  return loadAccount(store, session.email);
}

function requireVerifiedSession(store, req, res, send) {
  const account = sessionAccount(store, req);
  if (!account) return { account: null };
  if (!isActive(account)) {
    send(res, 403, { error: "email-unverified", message: "Confirm your email before using paid features." });
    return { blocked: true };
  }
  return { account: account };
}

async function sendVerification(account, issued, transport) {
  await Mail.sendMail(verificationMail(account, issued), { transport: transport });
}

function resendAllowed(account) {
  const now = Date.now();
  if (account.verifySentAt && now - account.verifySentAt < RESEND_COOLDOWN_MS) {
    return { ok: false, error: "resend-wait", message: "Wait a minute before requesting another code." };
  }
  const windowStart = now - 60 * 60 * 1000;
  const stamps = (account.resendAt || []).filter(function (stamp) { return stamp > windowStart; });
  if (stamps.length >= RESEND_HOUR_MAX) {
    return { ok: false, error: "resend-limit", message: "Too many verification emails. Try later." };
  }
  return { ok: true, stamps: stamps };
}

function createAccountFlow({ store, options, readJson, send }) {
  const mailTransport = options && options.mailTransport;

  async function handle(req, res, url) {
    const pathname = url.pathname;

    if (req.method === "GET" && (pathname === "/verify" || pathname === "/verify/" || pathname === "/verify/index.html")) {
      const token = url.searchParams.get("token") || "";
      const result = confirmToken(store, token);
      const page = verifyPage(result.ok, result.message);
      send(res, result.ok ? 200 : 400, page, "text/html; charset=utf-8");
      return true;
    }

    if (req.method === "POST" && pathname === "/api/auth/signup") {
      const body = await readJson(req, 8000);
      const name = clip(body.name, 120);
      const email = accountId(body.email);
      const password = String(body.password || "");
      if (!name || !looksLikeEmail(email) || password.length < 8 || password.length > 200) {
        send(res, 400, { error: "invalid-signup", message: "Enter your name, a valid email, and a password of at least 8 characters." });
        return true;
      }
      const existing = loadAccount(store, email);
      if (existing && isActive(existing)) {
        send(res, 409, { error: "account-exists", message: "An account with this email already exists. Sign in." });
        return true;
      }
      const account = existing || {
        email: email,
        createdAt: new Date().toISOString()
      };
      account.name = name;
      account.passwordHash = hashPassword(password);
      account.emailVerified = false;
      account.verificationRequired = true;
      account.legacyActive = false;
      account.website = clip(body.website, 300);
      account.businessDescription = clip(body.businessDescription || body.description, 1800);
      const issued = issueVerification(account);
      saveAccount(store, account);
      let emailed = false;
      try {
        await sendVerification(account, issued, mailTransport);
        emailed = true;
      } catch (error) {
        Mail.logMail("verification email failed", error.code || error.message);
      }
      sendAdminAlert({
        eventType: "Account Registration",
        userName: account.name,
        userEmail: account.email,
        websiteOrDescription: account.website || account.businessDescription,
        actionTaken: emailed ? "Verification email sent; account inactive until confirmed" : "Account created; verification email failed"
      }, mailTransport);
      send(res, 201, {
        ok: true,
        verificationRequired: true,
        emailSent: emailed,
        message: emailed ? "Check your email for a confirmation link or 6-digit code." : "Account saved. Request a new code in a minute."
      });
      return true;
    }

    if (req.method === "POST" && pathname === "/api/auth/verify") {
      const body = await readJson(req, 4000);
      const email = accountId(body.email);
      const code = clip(body.code, 12).replace(/\s+/g, "");
      const token = clip(body.token, 80);
      const result = token ? confirmToken(store, token) : confirmCode(store, email, code);
      if (!result.ok) {
        send(res, 400, { error: result.error, message: result.message });
        return true;
      }
      const session = createSession(store, result.account);
      send(res, 200, { ok: true, email: result.account.email, name: result.account.name }, "application/json; charset=utf-8", {
        "set-cookie": cookieHeader(session, Math.floor(SESSION_TTL_MS / 1000))
      });
      return true;
    }

    if (req.method === "POST" && pathname === "/api/auth/resend") {
      const body = await readJson(req, 4000);
      const email = accountId(body.email);
      const account = loadAccount(store, email);
      if (!account || isActive(account)) {
        send(res, 200, { ok: true, message: "If that account needs confirmation, a new email is on the way." });
        return true;
      }
      const gate = resendAllowed(account);
      if (!gate.ok) {
        send(res, 429, gate);
        return true;
      }
      const issued = issueVerification(account);
      account.resendAt = gate.stamps.concat([Date.now()]);
      saveAccount(store, account);
      try {
        await sendVerification(account, issued, mailTransport);
      } catch (error) {
        Mail.logMail("verification resend failed", error.code || error.message);
        send(res, 503, { error: "mail-failed", message: "Could not send the confirmation email. Try again later." });
        return true;
      }
      send(res, 200, { ok: true, message: "A new confirmation email is on the way." });
      return true;
    }

    if (req.method === "POST" && pathname === "/api/auth/signin") {
      const body = await readJson(req, 4000);
      const email = accountId(body.email);
      const password = String(body.password || "");
      const account = loadAccount(store, email);
      if (!account || !passwordMatches(password, account.passwordHash)) {
        send(res, 401, { error: "bad-credentials", message: "Email or password is wrong." });
        return true;
      }
      if (!isActive(account)) {
        send(res, 403, { error: "email-unverified", message: "Confirm your email before signing in." });
        return true;
      }
      const session = createSession(store, account);
      send(res, 200, { ok: true, email: account.email, name: account.name }, "application/json; charset=utf-8", {
        "set-cookie": cookieHeader(session, Math.floor(SESSION_TTL_MS / 1000))
      });
      return true;
    }

    if (req.method === "POST" && pathname === "/api/auth/signout") {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[SESSION_COOKIE]) store.save("account-session", hashValue(cookies[SESSION_COOKIE]), { expiresAt: 0 });
      send(res, 200, { ok: true }, "application/json; charset=utf-8", { "set-cookie": clearCookieHeader() });
      return true;
    }

    if (req.method === "GET" && pathname === "/api/auth/me") {
      const account = sessionAccount(store, req);
      if (!account || !isActive(account)) {
        send(res, 401, { error: "signed-out" });
        return true;
      }
      send(res, 200, { email: account.email, name: account.name, emailVerified: true });
      return true;
    }

    return false;
  }

  return { handle, sessionAccount: function (req) { return sessionAccount(store, req); }, requireVerifiedSession: function (req, res) { return requireVerifiedSession(store, req, res, send); } };
}

function confirmToken(store, token) {
  if (!token) return { ok: false, error: "invalid-token", message: "This confirmation link is not valid." };
  const hashed = hashValue(token);
  const accounts = store.listAll("account");
  const account = accounts.find(function (item) { return item.verifyTokenHash === hashed; });
  if (!account) return { ok: false, error: "invalid-token", message: "This confirmation link is not valid." };
  if (!account.verifyExpiresAt || account.verifyExpiresAt < Date.now()) {
    return { ok: false, error: "expired-token", message: "This confirmation link has expired. Request a new code." };
  }
  account.emailVerified = true;
  account.verificationRequired = false;
  account.verifyTokenHash = "";
  account.verifyCodeHash = "";
  account.verifyExpiresAt = 0;
  saveAccount(store, account);
  return { ok: true, account: account, message: "Email confirmed. You can sign in." };
}

function confirmCode(store, email, code) {
  const account = loadAccount(store, email);
  if (!account || !code || account.verifyCodeHash !== hashValue(code)) {
    return { ok: false, error: "invalid-code", message: "That code is not valid." };
  }
  if (!account.verifyExpiresAt || account.verifyExpiresAt < Date.now()) {
    return { ok: false, error: "expired-code", message: "That code has expired. Request a new one." };
  }
  account.emailVerified = true;
  account.verificationRequired = false;
  account.verifyTokenHash = "";
  account.verifyCodeHash = "";
  account.verifyExpiresAt = 0;
  saveAccount(store, account);
  return { ok: true, account: account, message: "Email confirmed." };
}

function verifyPage(ok, message) {
  return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><meta name=\"robots\" content=\"noindex\"><title>Confirm email · CariFive</title><link rel=\"stylesheet\" href=\"/styles.css\"></head><body><main class=\"container\" style=\"padding:64px 0\"><h1>" +
    (ok ? "Email confirmed" : "Confirmation failed") +
    "</h1><p>" + message + "</p><p><a href=\"/signup/?next=/dashboard\">" + (ok ? "Sign in" : "Back to sign in") + "</a></p></main></body></html>";
}

module.exports = {
  createAccountFlow,
  isActive,
  sessionAccount,
  hashPassword,
  loadAccount,
  saveAccount
};
