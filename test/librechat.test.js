"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("node:vm");
const http = require("node:http");
const { createApp } = require("../server/index.js");
const libre = require("../server/librechat.js");

process.env.CARIFIVE_SSE_INITIAL_DELAY_MS = "0";
process.env.CARIFIVE_SSE_FRAME_DELAY_MS = "0";

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () { resolve(server.address().port); });
  });
}

async function call(port, method, pathname, body, headers) {
  const response = await fetch("http://127.0.0.1:" + port + pathname, {
    method: method,
    headers: Object.assign({ "content-type": "application/json" }, headers || {}),
    body: body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body)
  });
  const type = response.headers.get("content-type") || "";
  const buffer = Buffer.from(await response.arrayBuffer());
  let json = null;
  if (type.indexOf("json") !== -1) {
    try { json = JSON.parse(buffer.toString("utf8")); } catch (error) { json = null; }
  }
  return { status: response.status, type: type, text: buffer.toString("utf8"), json: json, headers: response.headers, buffer: buffer };
}

async function runHandoff(port, html, pathname) {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  let href = "/chat/";
  const link = {};
  Object.defineProperty(link, "href", {
    set: function (value) { href = value; },
    get: function () { return href; }
  });
  const context = {
    fetch: function (url) { return fetch("http://127.0.0.1:" + port + url); },
    URL: URL,
    URLSearchParams: URLSearchParams,
    location: new URL("http://127.0.0.1:" + port + pathname),
    document: { getElementById: function () { return link; } }
  };
  vm.runInNewContext(script, context);
  const started = Date.now();
  while (href === "/chat/" && Date.now() - started < 1000) {
    await new Promise(function (resolve) { setTimeout(resolve, 10); });
  }
  return href;
}

function abortStream(port) {
  return new Promise(function (resolve, reject) {
    const req = http.request({
      hostname: "127.0.0.1",
      port: port,
      path: "/api/librechat/v1/chat/completions",
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer bridge-secret" }
    }, function (res) {
      res.on("data", function () {});
      req.destroy();
      resolve();
    });
    req.on("error", function () { resolve(); });
    req.end(JSON.stringify({
      model: "carifive",
      stream: true,
      messages: [{ role: "user", content: "I have no website. I run Dentistry." }]
    }));
    const timer = setTimeout(function () { reject(new Error("stream headers did not arrive")); }, 2000);
    req.on("response", function () { clearTimeout(timer); });
  });
}

function filePaths(text) {
  const paths = [];
  const re = /\/api\/librechat\/files\/([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/g;
  let match;
  while ((match = re.exec(text))) paths.push("/api/librechat/files/" + match[1] + "." + match[2]);
  return paths;
}

test("the conversation bridge streams, accepts a checklist, and signs downloads", async function () {
  process.env.NODE_ENV = "test";
  delete process.env.LIBRECHAT_BRIDGE_SECRET;
  delete process.env.CARIFIVE_BRIDGE_SECRET;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-libre-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  const base = "http://127.0.0.1:" + port;
  try {
    process.env.CARIFIVE_PUBLIC_URL = "https://chat.example";
    for (let i = 0; i < 10; i++) {
      const repeated = await call(port, "POST", "/api/librechat/v1/chat/completions", {
        model: "carifive",
        messages: [{ role: "user", content: "I have no website. I run Dentistry." }]
      }, { "x-conversation-id": "repeat-" + i });
      assert.equal(repeated.status, 200, repeated.text);
      const paths = filePaths(repeated.json.choices[0].message.content);
      assert.ok(paths.length >= 4);
      assert.match(repeated.json.choices[0].message.content, /https:\/\/chat\.example\/api\/librechat\/files\//);
      for (const filePath of paths) {
        const file = await call(port, "GET", filePath);
        assert.equal(file.status, 200, "reading " + i + " " + file.status + " " + file.text.slice(0, 180));
        assert.match(file.headers.get("content-disposition") || "", /attachment/);
      }
    }
    const aliasCompletion = await call(port, "POST", "/api/audits", { noWebsite: true, businessType: "dentistry" });
    const engineToken = libre.signFile({ auditId: aliasCompletion.json.audit.id, kind: "summary", format: "html" });
    const aliased = await call(port, "GET", "/api/librechat/files/" + engineToken);
    assert.equal(aliased.status, 200, aliased.text.slice(0, 180));
    assert.notEqual(aliasCompletion.json.audit.id, aliasCompletion.json.id);
    delete process.env.CARIFIVE_PUBLIC_URL;

    const previousLibre = process.env.LIBRECHAT_URL;
    process.env.LIBRECHAT_URL = "https://chat.carifive.de";
    const handoffPage = await call(port, "GET", "/chat/?business=dentistry");
    assert.match(handoffPage.text, /link\.href = target\.href/);
    assert.doesNotMatch(handoffPage.text, /target\.pathname/);
    const handoffHref = await runHandoff(port, handoffPage.text, "/chat/?business=dentistry");
    assert.equal(handoffHref, "https://chat.carifive.de/?business=dentistry");
    if (previousLibre == null) delete process.env.LIBRECHAT_URL;
    else process.env.LIBRECHAT_URL = previousLibre;

    const yaml = fs.readFileSync(path.join(__dirname, "..", "deploy", "hosteurope", "librechat.yaml"), "utf8");
    assert.match(yaml, /^version: 1\.3\.13$/m);
    assert.match(yaml, /\n    CariFive:\n      disabled: false\n      fileLimit: 5\n      fileSizeLimit: 2/);

    const models = await call(port, "GET", "/api/librechat/v1/models");
    assert.equal(models.status, 200);
    assert.equal(models.json.data[0].id, "carifive");
    process.env.LIBRECHAT_BRIDGE_SECRET = "bridge-secret";
    const denied = await call(port, "GET", "/api/librechat/v1/models");
    assert.equal(denied.status, 401);
    const allowed = await call(port, "GET", "/api/librechat/v1/models", null, { authorization: "Bearer bridge-secret" });
    assert.equal(allowed.status, 200);
    const spec = await call(port, "GET", "/api/librechat/openapi.json", null, { authorization: "Bearer bridge-secret" });
    assert.equal(spec.json.openapi, "3.1.0");
    assert.ok(spec.json.paths["/api/librechat/files/upload"]);

    const completion = await call(port, "POST", "/api/librechat/v1/chat/completions", {
      model: "carifive",
      messages: [{ role: "user", content: "I have no website. I run Dentistry." }]
    }, { authorization: "Bearer bridge-secret", "x-conversation-id": "thread-1" });
    assert.equal(completion.status, 200);
    const reply = completion.json.choices[0].message.content;
    assert.match(reply, /Dentistry/);
    assert.match(reply, /Summary/);
    assert.match(reply, /Full audit/);
    assert.doesNotMatch(reply, /\b(HOLD|REFACTOR|NOT READY|add-on|catalogue)\b/);
    const links = reply.match(/http:\/\/127\.0\.0\.1:\d+\/api\/librechat\/files\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g);
    assert.ok(links && links.length >= 3);

    const summary = await call(port, "GET", links[0].replace(base, ""));
    assert.equal(summary.status, 200);
    assert.match(summary.headers.get("content-disposition"), /attachment/);
    assert.match(summary.text, /Public-evidence summary/);
    assert.match(summary.text, /<style>/);
    assert.doesNotMatch(summary.text, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b|How to read this brief/);

    const expired = libre.signFile({ auditId: "missing", kind: "summary", format: "html", exp: Date.now() - 1000 });
    const expiredResponse = await call(port, "GET", "/api/librechat/files/" + expired);
    assert.equal(expiredResponse.status, 410);
    const bad = await call(port, "GET", "/api/librechat/files/not-a-token");
    assert.equal(bad.status, 403);

    const checklistPath = links.find(function (href) { return href.indexOf("json") !== -1 || true; });
    let checklistRaw = "";
    for (const href of links) {
      const file = await call(port, "GET", href.replace(base, ""));
      if (file.text.indexOf("carifive-checklist") !== -1) checklistRaw = file.text;
    }
    assert.match(checklistRaw, /carifive-checklist/);
    const checklist = JSON.parse(checklistRaw);
    checklist.answers.goals = "More weekday visits.";
    checklist.answers.geography = "Spain";
    const uploaded = await call(port, "POST", "/api/librechat/files/upload", { auditId: checklist.auditId, checklist: checklist }, { authorization: "Bearer bridge-secret" });
    assert.equal(uploaded.status, 200, uploaded.text);
    assert.match(uploaded.json.text, /More weekday visits/);
    assert.match(uploaded.json.text, /Spain/);
    assert.match(uploaded.json.onboardingUrl, /\/onboarding\/\?id=/);
    assert.equal(uploaded.json.pricing.monthly, 179);
    assert.equal(uploaded.json.pricing.annual, 1611);

    const attached = await call(port, "POST", "/api/librechat/v1/chat/completions", {
      model: "carifive",
      stream: true,
      messages: [{ role: "user", content: [{ type: "text", text: JSON.stringify(checklist) }] }]
    }, { authorization: "Bearer bridge-secret", "x-conversation-id": "thread-1" });
    assert.match(attached.type, /text\/event-stream/);
    assert.match(attached.text, /data: \[DONE\]/);
    assert.match(attached.text, /More weekday visits/);
    assert.match(attached.text, /€179/);

    process.env.CARIFIVE_SSE_INITIAL_DELAY_MS = "40";
    const delayedAt = Date.now();
    const delayed = await call(port, "POST", "/api/librechat/v1/chat/completions", {
      model: "carifive",
      stream: true,
      messages: [{ role: "user", content: "I have no website. I run Plumbing." }]
    }, { authorization: "Bearer bridge-secret", "x-conversation-id": "thread-delay" });
    assert.ok(Date.now() - delayedAt >= 35, "stream finished before the initial delay");
    assert.match(delayed.text, /data: \[DONE\]/);
    process.env.CARIFIVE_SSE_INITIAL_DELAY_MS = "80";
    await abortStream(port);
    process.env.CARIFIVE_SSE_INITIAL_DELAY_MS = "0";
    const afterAbort = await call(port, "GET", "/api/health");
    assert.equal(afterAbort.status, 200);
  } finally {
    await new Promise(function (resolve) { app.close(resolve); });
    fs.rmSync(dataDir, { recursive: true, force: true });
    delete process.env.LIBRECHAT_BRIDGE_SECRET;
    delete process.env.CARIFIVE_PUBLIC_URL;
  }
});
