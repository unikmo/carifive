"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const { createApp } = require("../server/index.js");
const byot = require("../server/byot.js");
const { maybeEnrich } = require("../server/carifive-llm.js");

const CLIENT_KEY = "sk-client-SENTINEL-KEY-zz99";
const ROTATED_KEY = "sk-client-ROTATED-KEY-aa11";
const HOUSE_KEY = "sk-house-CARIFIVE-NOT-FOR-CLIENTS";

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () { resolve(server.address().port); });
  });
}
function close(server) {
  return new Promise(function (resolve) { server.close(function () { resolve(); }); });
}
async function request(port, method, pathname, body) {
  const response = await fetch("http://127.0.0.1:" + port + pathname, {
    method: method,
    headers: body == null ? {} : { "content-type": "application/json" },
    body: body == null ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch (error) { json = { raw: text }; }
  return { status: response.status, json: json, text: text };
}

test("production refuses to seal a client key without a secret", function () {
  const previous = process.env.NODE_ENV;
  const secret = process.env.CARIFIVE_BYOT_SECRET;
  process.env.NODE_ENV = "production";
  delete process.env.CARIFIVE_BYOT_SECRET;
  assert.throws(function () { byot.encryptSecret("not-stored"); }, function (error) { return error.code === "byot-secret-required"; });
  process.env.NODE_ENV = previous;
  if (secret) process.env.CARIFIVE_BYOT_SECRET = secret;
});

test("client model keys stay encrypted, rotatable, and isolated from the house key", async function () {
  process.env.NODE_ENV = "test";
  process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK = "1";
  process.env.CARIFIVE_LLM_API_KEY = HOUSE_KEY;
  process.env.OPENAI_API_KEY = HOUSE_KEY;
  delete process.env.CARIFIVE_LLM_ENRICH;
  const seen = [];
  const mock = http.createServer(function (req, res) {
    const auth = req.headers.authorization || "";
    seen.push({ url: req.url, auth: auth });
    if (auth !== "Bearer " + CLIENT_KEY && auth !== "Bearer " + ROTATED_KEY) {
      res.writeHead(401);
      res.end("no");
      return;
    }
    if (req.url.endsWith("/models")) {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("{\"data\":[]}");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "client-run-ok" } }] }));
  });
  const mockPort = await listen(mock);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-byot-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  try {
    assert.equal(await maybeEnrich("audit", "public evidence"), null);
    const created = await request(port, "POST", "/api/audits", { noWebsite: true, businessType: "dentistry" });
    const id = created.json.id;
    const refused = await byot.runClientImplementation(app.store, id, { prompt: "plan the month" });
    assert.equal(refused.ok, false);
    assert.equal(refused.error, "model-access-required");
    assert.equal(seen.length, 0);

    await request(port, "POST", "/api/audits/" + id + "/checklist", { answers: { goals: "Clearer first visits.", geography: "Hamburg", businessName: "Harbour Dental" } });
    await request(port, "POST", "/api/audits/" + id + "/brief");
    await request(port, "POST", "/api/onboarding", { auditId: id, contact: "Ada Klein", email: "ada@example.de", business: "Harbour Dental", plan: "monthly" });

    const endpoint = "http://127.0.0.1:" + mockPort + "/v1";
    const saved = await request(port, "POST", "/api/byot", { auditId: id, provider: "custom", model: "mock-model", endpoint: endpoint, apiKey: CLIENT_KEY });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.last4, "zz99");
    assert.equal(saved.json.verified, false);
    assert.equal(saved.text.indexOf(CLIENT_KEY), -1);
    const dbText = fs.readFileSync(path.join(dataDir, "carifive.sqlite"));
    assert.equal(dbText.includes(CLIENT_KEY), false);
    assert.equal(dbText.includes("zz99"), true);

    const view = await request(port, "GET", "/api/byot/" + id);
    assert.equal(view.json.connected, true);
    assert.equal(view.json.model, "mock-model");
    assert.equal(view.text.indexOf(CLIENT_KEY), -1);
    assert.equal(view.json.ciphertext, undefined);
    assert.equal(view.json.apiKey, undefined);

    const bad = await request(port, "POST", "/api/byot", { auditId: id, provider: "custom", model: "mock-model", endpoint: endpoint, apiKey: "sk-wrong-key-zzzz" });
    assert.equal(bad.status, 200);
    const rejected = await request(port, "POST", "/api/byot/" + id + "/test");
    assert.equal(rejected.status, 400);
    assert.match(rejected.json.message, /not accepted/);
    assert.equal(rejected.text.indexOf("sk-wrong-key-zzzz"), -1);

    const rotated = await request(port, "POST", "/api/byot", { auditId: id, provider: "custom", model: "mock-model", endpoint: endpoint, apiKey: ROTATED_KEY });
    assert.equal(rotated.json.last4, "aa11");
    const checked = await request(port, "POST", "/api/byot/" + id + "/test");
    assert.equal(checked.status, 200);
    assert.equal(checked.json.connection.verified, true);
    assert.equal(fs.readFileSync(path.join(dataDir, "carifive.sqlite")).includes(ROTATED_KEY), false);

    const run = await byot.runClientImplementation(app.store, id, { prompt: "Draft this month's page changes." });
    assert.equal(run.ok, true);
    assert.equal(run.text, "client-run-ok");
    assert.ok(seen.some(function (call) { return call.auth === "Bearer " + ROTATED_KEY && call.url.indexOf("chat/completions") !== -1; }));
    assert.equal(seen.some(function (call) { return call.auth.indexOf(HOUSE_KEY) !== -1; }), false);

    const removed = await request(port, "DELETE", "/api/byot/" + id);
    assert.equal(removed.json.connected, false);
    const after = await byot.runClientImplementation(app.store, id, { prompt: "again" });
    assert.equal(after.ok, false);
    assert.equal(after.error, "model-access-required");
    assert.equal(fs.readFileSync(path.join(dataDir, "carifive.sqlite")).includes(ROTATED_KEY), false);
  } finally {
    await close(app);
    await close(mock);
    fs.rmSync(dataDir, { recursive: true, force: true });
    delete process.env.CARIFIVE_LLM_API_KEY;
    delete process.env.OPENAI_API_KEY;
  }
});

test("the repository has no Vercel or Supabase footprint", function () {
  const root = path.join(__dirname, "..");
  const hits = [];
  function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
      if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "data" || entry.name === "test") return;
      const full = path.join(dir, entry.name);
      if (/vercel|supabase/i.test(entry.name)) hits.push(full);
      if (entry.isDirectory()) { walk(full); return; }
      if (!/\.(js|json|html|css|md|yml|yaml|py|conf|service|example|txt|svg)$/i.test(entry.name)) return;
      const text = fs.readFileSync(full, "utf8");
      if (/vercel|supabase/i.test(text)) hits.push(full);
    });
  }
  walk(root);
  assert.deepEqual(hits, []);
  const htmlHits = [];
  function walkHtml(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
      if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "test" || entry.name === "server") return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walkHtml(full); return; }
      if (!entry.name.endsWith(".html")) return;
      const text = fs.readFileSync(full, "utf8");
      if (/\b(add-?ons?|catalogue|retrieval|orchestration|local workflow|byot)\b/i.test(text) || /\b(HOLD|REFACTOR|NOT READY)\b/.test(text)) htmlHits.push(full);
    });
  }
  walkHtml(root);
  assert.deepEqual(htmlHits, []);
});
