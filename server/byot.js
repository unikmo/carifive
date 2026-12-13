"use strict";

const crypto = require("crypto");
const { assertPublicUrl } = require("./fetch");

const PROVIDERS = {
  openai: { label: "OpenAI", endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini", style: "openai" },
  anthropic: { label: "Anthropic", endpoint: "https://api.anthropic.com/v1", model: "claude-sonnet-4-5", style: "anthropic" },
  xai: { label: "xAI", endpoint: "https://api.x.ai/v1", model: "grok-3", style: "openai" },
  custom: { label: "Another compatible service", endpoint: "", model: "", style: "openai" }
};

let ephemeralKey = null;
let warned = false;

function masterKey() {
  const secret = process.env.CARIFIVE_BYOT_SECRET || "";
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw Object.assign(new Error("byot-secret-required"), { code: "byot-secret-required" });
    }
    if (!ephemeralKey) ephemeralKey = crypto.randomBytes(32);
    if (!warned) {
      warned = true;
      console.warn("CARIFIVE_BYOT_SECRET is not set. Client model keys use a temporary key that disappears when this process stops. Set CARIFIVE_BYOT_SECRET before production.");
    }
    return ephemeralKey;
  }
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  return {
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
    ciphertext: ciphertext.toString("base64")
  };
}

function decryptSecret(saved) {
  const decipher = crypto.createDecipheriv("aes-256-gcm", masterKey(), Buffer.from(saved.iv, "base64"));
  decipher.setAuthTag(Buffer.from(saved.tag, "base64"));
  const plain = Buffer.concat([
    decipher.update(Buffer.from(saved.ciphertext, "base64")),
    decipher.final()
  ]);
  return plain.toString("utf8");
}

function last4(secret) {
  const clean = String(secret || "").trim();
  return clean.slice(-4);
}

function safeEndpoint(value) {
  const url = new URL(value);
  url.username = "";
  url.password = "";
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

function resolveProvider(input) {
  const provider = String(input.provider || "").toLowerCase();
  const known = PROVIDERS[provider];
  if (!known) throw Object.assign(new Error("bad-provider"), { code: "bad-provider" });
  const model = String(input.model || known.model || "").trim();
  const endpoint = provider === "custom" ? String(input.endpoint || "").trim() : known.endpoint;
  if (!model) throw Object.assign(new Error("model-required"), { code: "model-required" });
  if (!endpoint) throw Object.assign(new Error("endpoint-required"), { code: "endpoint-required" });
  return { provider: provider, label: known.label, style: known.style, model: model, endpoint: safeEndpoint(endpoint) };
}

function publicView(saved) {
  if (!saved) return { connected: false };
  return {
    connected: true,
    provider: saved.provider,
    providerLabel: saved.label,
    model: saved.model,
    endpoint: saved.endpoint,
    last4: saved.last4,
    verified: !!saved.verified,
    verifiedAt: saved.verifiedAt || null,
    updatedAt: saved.updatedAt
  };
}

function assertNoSecret(payload, secret) {
  const text = JSON.stringify(payload);
  if (secret && text.indexOf(secret) !== -1) {
    throw Object.assign(new Error("secret-leak"), { code: "secret-leak" });
  }
}

async function saveClientKey(store, auditId, input) {
  const apiKey = String(input.apiKey || "").trim();
  if (apiKey.length < 8 || apiKey.length > 500) throw Object.assign(new Error("bad-key"), { code: "bad-key" });
  const chosen = resolveProvider(input);
  await assertProviderTarget(chosen.endpoint);
  const sealed = encryptSecret(apiKey);
  const record = {
    auditId: auditId,
    provider: chosen.provider,
    label: chosen.label,
    style: chosen.style,
    model: chosen.model,
    endpoint: chosen.endpoint,
    last4: last4(apiKey),
    iv: sealed.iv,
    tag: sealed.tag,
    ciphertext: sealed.ciphertext,
    verified: false,
    verifiedAt: null,
    updatedAt: new Date().toISOString()
  };
  store.save("byot", auditId, record, auditId);
  const view = publicView(record);
  assertNoSecret(view, apiKey);
  return view;
}

function readClientKey(store, auditId) {
  return publicView(store.load("byot", auditId));
}

function revokeClientKey(store, auditId) {
  store.save("byot", auditId, { auditId: auditId, revoked: true, updatedAt: new Date().toISOString() }, auditId);
  return { connected: false };
}

async function assertProviderTarget(endpoint) {
  const probe = modelsUrl(endpoint);
  const url = new URL(probe);
  const testLoop = process.env.NODE_ENV === "test" && process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK === "1";
  if (url.protocol !== "https:" && !testLoop) throw Object.assign(new Error("bad-protocol"), { code: "bad-protocol" });
  await assertPublicUrl(probe, { allowLoopback: testLoop });
}

function openaiChatUrl(endpoint) {
  return endpoint.endsWith("/chat/completions") ? endpoint : endpoint.replace(/\/$/, "") + "/chat/completions";
}

function modelsUrl(endpoint) {
  return endpoint.replace(/\/$/, "").replace(/\/chat\/completions$/, "") + "/models";
}

async function providerRequest(saved, apiKey, pathKind, task) {
  const timeout = AbortSignal.timeout((task && task.timeoutMs) || 8000);
  if (saved.style === "anthropic" && pathKind === "check") {
    return fetch(modelsUrl(saved.endpoint), {
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      signal: timeout
    });
  }
  if (pathKind === "check") {
    return fetch(modelsUrl(saved.endpoint), {
      headers: { authorization: "Bearer " + apiKey },
      signal: timeout
    });
  }
  if (saved.style === "anthropic") {
    const messages = (task.messages || []).filter(function (item) { return item.role !== "system"; });
    const system = (task.messages || []).filter(function (item) { return item.role === "system"; }).map(function (item) { return item.content; }).join("\n");
    return fetch(saved.endpoint.replace(/\/$/, "") + "/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: saved.model, max_tokens: task.maxTokens || 400, system: system, messages: messages.length ? messages : [{ role: "user", content: task.prompt || "Hello" }] }),
      signal: timeout
    });
  }
  return fetch(openaiChatUrl(saved.endpoint), {
    method: "POST",
    headers: { authorization: "Bearer " + apiKey, "content-type": "application/json" },
    body: JSON.stringify({ model: saved.model, messages: task.messages || [{ role: "user", content: task.prompt || "Hello" }], temperature: 0.2 }),
    signal: timeout
  });
}

function friendlyProviderError(status) {
  if (status === 401 || status === 403) return "That key was not accepted. Check the provider and the key, then try again.";
  if (status === 404) return "That service address could not be found.";
  return "The model service did not accept the connection. Try again in a moment.";
}

async function testClientKey(store, auditId) {
  const saved = store.load("byot", auditId);
  if (!saved || !saved.ciphertext) return { ok: false, error: "model-access-required", message: "Connect your model access first." };
  let apiKey = "";
  try { apiKey = decryptSecret(saved); }
  catch (error) { return { ok: false, error: "unreadable", message: "We could not read the saved key. Save it again." }; }
  let response;
  try { response = await providerRequest(saved, apiKey, "check"); }
  catch (error) {
    saved.verified = false;
    saved.verifiedAt = null;
    store.save("byot", auditId, saved, auditId);
    return { ok: false, error: "unreachable", message: "We could not reach that model service." };
  }
  saved.verified = response.ok;
  saved.verifiedAt = response.ok ? new Date().toISOString() : null;
  saved.updatedAt = saved.verifiedAt || saved.updatedAt;
  store.save("byot", auditId, saved, auditId);
  const view = publicView(saved);
  assertNoSecret(view, apiKey);
  if (!response.ok) return { ok: false, error: "key-rejected", message: friendlyProviderError(response.status), connection: view };
  return { ok: true, message: "The key works.", connection: view };
}

async function runClientImplementation(store, auditId, task) {
  const saved = store.load("byot", auditId);
  if (!saved || !saved.ciphertext || saved.revoked) {
    return { ok: false, error: "model-access-required", message: "Connect your model access before ongoing work can run." };
  }
  const apiKey = decryptSecret(saved);
  const house = (process.env.CARIFIVE_LLM_API_KEY || "") + (process.env.OPENAI_API_KEY || "");
  if (house && apiKey === house) {
    return { ok: false, error: "wrong-account", message: "Ongoing work must use your own model access." };
  }
  let response;
  try { response = await providerRequest(saved, apiKey, "run", task || {}); }
  catch (error) { return { ok: false, error: "unreachable", message: "We could not reach your model service." }; }
  if (!response.ok) return { ok: false, error: "key-rejected", message: friendlyProviderError(response.status) };
  const payload = await response.json();
  const text = (payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content)
    || (payload.content && payload.content[0] && payload.content[0].text)
    || "";
  return { ok: true, text: String(text), provider: saved.provider, model: saved.model };
}

module.exports = {
  PROVIDERS: PROVIDERS,
  masterKey: masterKey,
  encryptSecret: encryptSecret,
  saveClientKey: saveClientKey,
  readClientKey: readClientKey,
  revokeClientKey: revokeClientKey,
  testClientKey: testClientKey,
  runClientImplementation: runClientImplementation,
  publicView: publicView
};
