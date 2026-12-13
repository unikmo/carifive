"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createApp } = require("../server/index.js");
const libre = require("../server/librechat.js");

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

test("the conversation bridge streams, accepts a checklist, and signs downloads", async function () {
  process.env.NODE_ENV = "test";
  delete process.env.LIBRECHAT_BRIDGE_SECRET;
  delete process.env.CARIFIVE_BRIDGE_SECRET;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-libre-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  const base = "http://127.0.0.1:" + port;
  try {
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
    assert.match(summary.text, /Decision brief|What the public record shows/);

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
  } finally {
    await new Promise(function (resolve) { app.close(resolve); });
    fs.rmSync(dataDir, { recursive: true, force: true });
    delete process.env.LIBRECHAT_BRIDGE_SECRET;
  }
});
