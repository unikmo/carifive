"use strict";

const dns = require("dns").promises;
const net = require("net");

const PRIVATE = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^::1$/i,
  /^f[cd]/i,
  /^fe80:/i
];

function isPrivateAddress(address) {
  let ip = String(address || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (net.isIP(ip) === 0) return true;
  if (ip === "0.0.0.0" || ip === "::") return true;
  return PRIVATE.some(function (rule) { return rule.test(ip); });
}

function loopbackAllowed(options) {
  return !!(options && options.allowLoopback && process.env.NODE_ENV === "test");
}

async function assertPublicUrl(value, options) {
  let url;
  try { url = new URL(value); } catch (error) { throw Object.assign(new Error("bad-url"), { code: "bad-url" }); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw Object.assign(new Error("bad-protocol"), { code: "bad-protocol" });
  if (url.username || url.password) throw Object.assign(new Error("bad-url"), { code: "bad-url" });
  const port = url.port ? Number(url.port) : (url.protocol === "https:" ? 443 : 80);
  const allowLoopback = loopbackAllowed(options);
  if (!allowLoopback && port !== 80 && port !== 443) throw Object.assign(new Error("bad-port"), { code: "bad-port" });
  const host = url.hostname.replace(/\.+$/, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal") {
    if (!(allowLoopback && (host === "localhost" || host === "127.0.0.1" || host === "::1"))) {
      throw Object.assign(new Error("blocked-host"), { code: "blocked-host" });
    }
  }
  let addresses = [];
  if (net.isIP(host)) addresses = [{ address: host }];
  else {
    try { addresses = await dns.lookup(host, { all: true, verbatim: true }); }
    catch (error) { throw Object.assign(new Error("dns-failed"), { code: "dns-failed" }); }
  }
  addresses.forEach(function (entry) {
    if (isPrivateAddress(entry.address)) {
      const loop = entry.address === "127.0.0.1" || entry.address === "::1";
      if (!(allowLoopback && loop)) throw Object.assign(new Error("blocked-address"), { code: "blocked-address" });
    }
  });
  return url;
}

async function fetchPublic(value, options) {
  const timeoutMs = (options && options.timeoutMs) || 8000;
  const maxBytes = (options && options.maxBytes) || 800000;
  let current = value;
  for (let hop = 0; hop < 3; hop += 1) {
    const url = await assertPublicUrl(current, options);
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: { "user-agent": "CariFiveAudit/1.0", accept: "text/html,text/plain;q=0.9" }
    });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) throw Object.assign(new Error("bad-redirect"), { code: "bad-redirect" });
      current = new URL(next, url).toString();
      continue;
    }
    if (!response.ok) throw Object.assign(new Error("http-" + response.status), { code: "http-status", status: response.status });
    const type = (response.headers.get("content-type") || "").toLowerCase();
    const sitemap = /sitemap[^/]*\.xml$/i.test(new URL(url).pathname);
    if (type && !/text\/html|text\/plain|application\/xhtml/.test(type) && !(sitemap && /xml|text\/plain/.test(type))) {
      throw Object.assign(new Error("unsupported-type"), { code: "unsupported-type" });
    }
    const reader = response.body && response.body.getReader ? response.body.getReader() : null;
    const chunks = [];
    let total = 0;
    if (!reader) {
      const text = await response.text();
      return { url: url.toString(), status: response.status, html: text.slice(0, maxBytes) };
    }
    while (true) {
      const step = await reader.read();
      if (step.done) break;
      total += step.value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch (error) { /* already over the cap */ }
        break;
      }
      chunks.push(Buffer.from(step.value));
    }
    return { url: url.toString(), status: response.status, html: Buffer.concat(chunks).toString("utf8") };
  }
  throw Object.assign(new Error("too-many-redirects"), { code: "too-many-redirects" });
}

module.exports = { assertPublicUrl, fetchPublic, isPrivateAddress };
