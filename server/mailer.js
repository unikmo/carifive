"use strict";

const nodemailer = require("nodemailer");

const RETRY_DELAYS_MS = [200, 800, 2000];
const TRANSIENT_CODES = new Set([
  "ETIMEDOUT", "ESOCKET", "ECONNECTION", "ECONNRESET", "ECONNREFUSED",
  "EPIPE", "ENOTFOUND", "EAI_AGAIN", "ETLS", "ESOCKETTIMEDOUT"
]);

function env(name, fallback) {
  const value = process.env[name];
  if (value != null && String(value).trim() !== "") return String(value).trim();
  if (fallback) {
    const alt = process.env[fallback];
    if (alt != null && String(alt).trim() !== "") return String(alt).trim();
  }
  return "";
}

function mailFrom() {
  return env("MAIL_FROM", "CARIFIVE_REPORT_FROM") || "CariFive <noreply@carifive.de>";
}

function mailReplyTo() {
  return env("MAIL_REPLY_TO");
}

function transportName() {
  const name = env("MAIL_TRANSPORT").toLowerCase();
  if (name === "resend" || name === "mailgun") return name;
  return "smtp";
}

function smtpConfig() {
  const host = env("SMTP_HOST", "CARIFIVE_SMTP_HOST");
  const user = env("SMTP_USER", "CARIFIVE_SMTP_USER");
  const pass = env("SMTP_PASS", "CARIFIVE_SMTP_PASS");
  const port = Number(env("SMTP_PORT", "CARIFIVE_SMTP_PORT") || 465);
  const secureRaw = env("SMTP_SECURE");
  const secure = secureRaw === "" ? port === 465 : /^(1|true|yes)$/i.test(secureRaw);
  return { host, user, pass, port, secure };
}

function configured() {
  const from = mailFrom();
  if (!from) return false;
  const kind = transportName();
  if (kind === "resend") return !!env("RESEND_API_KEY");
  if (kind === "mailgun") return !!(env("MAILGUN_API_KEY") && env("MAILGUN_DOMAIN"));
  const smtp = smtpConfig();
  return !!(smtp.host && smtp.user && smtp.pass);
}

function logMail(message, extra) {
  const detail = extra ? " " + extra : "";
  console.error("[mail] " + message + detail);
}

function smtpStatus(error) {
  const code = Number(error && (error.responseCode || error.statusCode || error.status));
  return Number.isFinite(code) ? code : 0;
}

function isAuthFailure(error) {
  if (!error) return false;
  if (error.code === "EAUTH") return true;
  const status = smtpStatus(error);
  if (status === 530 || status === 534 || status === 535) return true;
  return /invalid login|authentication failed|auth(?:entication)? unsuccessful/i.test(String(error.message || ""));
}

function isRetryable(error) {
  if (!error || isAuthFailure(error)) return false;
  const status = smtpStatus(error);
  if (status >= 500) return false;
  if (status >= 400 && status < 500) return true;
  if (TRANSIENT_CODES.has(error.code)) return true;
  return /tls|ssl|socket|econnreset|etimedout|certificate|disconnected/i.test(String(error.message || ""));
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

function createSmtpTransport() {
  const smtp = smtpConfig();
  return nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.secure,
    requireTLS: !smtp.secure,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    tls: { minVersion: "TLSv1.2" }
  });
}

function envelope(message) {
  const payload = {
    from: message.from || mailFrom(),
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    attachments: message.attachments,
    disableFileAccess: true,
    disableUrlAccess: true
  };
  const replyTo = message.replyTo || mailReplyTo();
  if (replyTo) payload.replyTo = replyTo;
  return payload;
}

function accepted(info, to) {
  if (!info) return false;
  const target = String(to || "").toLowerCase();
  if (Array.isArray(info.accepted) && info.accepted.some(function (item) {
    return String(item).toLowerCase() === target || String(item).toLowerCase().indexOf(target) !== -1;
  })) return true;
  if (info.messageId && (!info.rejected || !info.rejected.length)) return true;
  return false;
}

async function sendViaResend(message, fetchImpl) {
  const key = env("RESEND_API_KEY");
  const body = {
    from: message.from,
    to: [message.to],
    subject: message.subject,
    text: message.text,
    html: message.html
  };
  if (message.replyTo) body.reply_to = message.replyTo;
  if (message.attachments && message.attachments.length) {
    body.attachments = message.attachments.map(function (file) {
      return {
        filename: file.filename,
        content: Buffer.isBuffer(file.content) ? file.content.toString("base64") : String(file.content || "")
      };
    });
  }
  const response = await (fetchImpl || fetch)("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const error = new Error("resend-" + response.status);
    error.status = response.status;
    error.responseCode = response.status;
    throw error;
  }
  return { accepted: [message.to], messageId: "resend" };
}

async function sendViaMailgun(message, fetchImpl) {
  const key = env("MAILGUN_API_KEY");
  const domain = env("MAILGUN_DOMAIN");
  const form = new FormData();
  form.set("from", message.from);
  form.set("to", message.to);
  form.set("subject", message.subject);
  form.set("text", message.text || "");
  if (message.html) form.set("html", message.html);
  if (message.replyTo) form.set("h:Reply-To", message.replyTo);
  (message.attachments || []).forEach(function (file) {
    const bytes = Buffer.isBuffer(file.content) ? file.content : Buffer.from(String(file.content || ""));
    form.append("attachment", new Blob([bytes], { type: file.contentType || "application/octet-stream" }), file.filename);
  });
  const response = await (fetchImpl || fetch)("https://api.mailgun.net/v3/" + encodeURIComponent(domain) + "/messages", {
    method: "POST",
    headers: { authorization: "Basic " + Buffer.from("api:" + key).toString("base64") },
    body: form
  });
  if (!response.ok) {
    const error = new Error("mailgun-" + response.status);
    error.status = response.status;
    error.responseCode = response.status;
    throw error;
  }
  return { accepted: [message.to], messageId: "mailgun" };
}

async function sendOnce(message, injected) {
  if (injected) return injected.sendMail(envelope(message));
  const kind = transportName();
  if (kind === "resend") return sendViaResend(envelope(message));
  if (kind === "mailgun") return sendViaMailgun(envelope(message));
  const transport = createSmtpTransport();
  try {
    return await transport.sendMail(envelope(message));
  } finally {
    if (typeof transport.close === "function") transport.close();
  }
}

async function sendMail(message, options) {
  const opts = options || {};
  const injected = opts.transport;
  if (!injected && !configured()) {
    logMail("not configured");
    const error = new Error("mail-unavailable");
    error.code = "mail-unavailable";
    throw error;
  }
  const delays = opts.retryDelays || RETRY_DELAYS_MS;
  let lastError;
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    try {
      const info = await sendOnce(message, injected);
      if (!accepted(info, message.to)) {
        const error = new Error("mail-not-accepted");
        error.code = "mail-not-accepted";
        throw error;
      }
      return info;
    } catch (error) {
      lastError = error;
      const retry = attempt < delays.length && isRetryable(error);
      logMail((retry ? "retry" : "failed") + " attempt " + (attempt + 1), error.code || error.message);
      if (!retry) break;
      await sleep(delays[attempt]);
    }
  }
  throw lastError;
}

function notify(task) {
  Promise.resolve()
    .then(task)
    .catch(function (error) {
      logMail("background send failed", error && (error.code || error.message));
    });
}

module.exports = {
  configured,
  sendMail,
  notify,
  isRetryable,
  isAuthFailure,
  mailFrom,
  mailReplyTo,
  transportName,
  smtpConfig,
  logMail
};
