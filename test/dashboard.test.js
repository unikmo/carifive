"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createApp } = require("../server/index.js");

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
      return { accepted: [message.to], messageId: "mock-" + sent.length };
    }
  };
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
  return (response.headers.get("set-cookie") || "").split(";")[0];
}

async function verifiedSession(port, mail, email) {
  const created = await request(port, "POST", "/api/auth/signup", {
    name: "Jordan Hale",
    email: email,
    password: "correct-horse"
  });
  assert.equal(created.status, 201, created.text);
  const message = mail.sent.find(function (item) { return item.to === email; });
  const code = String(message.text || "").match(/code: (\d{6})/)[1];
  const verified = await request(port, "POST", "/api/auth/verify", { email: email, code: code });
  assert.equal(verified.status, 200, verified.text);
  return cookieFrom(verified);
}

test("dashboard requires a session, then intake, queue, and saved actions", async function () {
  const mail = mockTransport();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-dash-"));
  const app = createApp({ dataDir: dataDir, mailTransport: mail });
  const port = await listen(app);
  try {
    const denied = await request(port, "GET", "/dashboard");
    assert.equal(denied.status, 302);
    assert.equal(denied.headers.get("location"), "/signup/?next=/dashboard");
    assert.equal(denied.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");

    const apiDenied = await request(port, "GET", "/api/dashboard");
    assert.equal(apiDenied.status, 401);

    const cookie = await verifiedSession(port, mail, "owner@example.test");
    const fresh = await request(port, "GET", "/dashboard", null, { cookie: cookie });
    assert.equal(fresh.status, 200);
    assert.match(fresh.text, /Enter your website/);
    assert.match(fresh.text, /Describe your business/);

    const intake = await request(port, "GET", "/api/dashboard", null, { cookie: cookie });
    assert.equal(intake.status, 200);
    assert.equal(intake.json.view, "intake");

    const saved = await request(port, "POST", "/api/dashboard/profile", {
      description: "Family dentistry in Austin for cleanings and crowns."
    }, { cookie: cookie });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(saved.json.view, "queue");
    assert.equal(saved.json.drafts.length, 4);
    assert.equal(saved.json.profile.nicheSlug, "dentistry");

    const again = await request(port, "GET", "/api/dashboard", null, { cookie: cookie });
    assert.equal(again.json.view, "queue");
    assert.match((await request(port, "GET", "/dashboard", null, { cookie: cookie })).text, /Approval queue/);

    const draftId = saved.json.drafts[0].id;
    const edited = await request(port, "POST", "/api/dashboard/drafts/" + draftId + "/edit", { tweak: "Mention Saturday cleanings." }, { cookie: cookie });
    assert.equal(edited.status, 200, edited.text);
    assert.match(edited.json.draft.text, /Saturday cleanings/);
    assert.equal(edited.json.published, false);
    const afterEdit = await request(port, "GET", "/api/dashboard", null, { cookie: cookie });
    assert.equal(afterEdit.json.drafts[0].id, draftId);

    const approved = await request(port, "POST", "/api/dashboard/drafts/" + draftId + "/approve", {}, { cookie: cookie });
    assert.equal(approved.status, 200, approved.text);
    assert.equal(approved.json.draft.status, "approved");
    assert.equal(approved.json.draft.note, "Approved, scheduled once connected");
    assert.equal(approved.json.published, false);

    const otherId = saved.json.drafts[1].id;
    const dismissed = await request(port, "POST", "/api/dashboard/drafts/" + otherId + "/dismiss", {}, { cookie: cookie });
    assert.equal(dismissed.status, 200);
    assert.equal(dismissed.json.draft.status, "dismissed");

    const persisted = await request(port, "GET", "/api/dashboard", null, { cookie: cookie });
    const kept = persisted.json.drafts.find(function (item) { return item.id === draftId; });
    const gone = persisted.json.drafts.find(function (item) { return item.id === otherId; });
    assert.equal(kept.status, "approved");
    assert.match(kept.text, /Saturday cleanings/);
    assert.equal(gone.status, "dismissed");

    const social = await request(port, "POST", "/api/dashboard/social/connect", { provider: "linkedin" }, { cookie: cookie });
    assert.equal(social.status, 200, social.text);
    assert.equal(social.json.status, "requested");
    const linkedin = social.json.social.find(function (item) { return item.id === "linkedin"; });
    assert.equal(linkedin.status, "requested");
    assert.match(linkedin.note, /follow up/);

    const prefs = await request(port, "POST", "/api/dashboard/preferences", {
      goal: "Fill Tuesday hygiene slots",
      tone: "Calm and specific",
      cadence: "2 posts per week"
    }, { cookie: cookie });
    assert.equal(prefs.status, 200);
    const reloaded = await request(port, "GET", "/api/dashboard", null, { cookie: cookie });
    assert.equal(reloaded.json.preferences.goal, "Fill Tuesday hygiene slots");
    assert.equal(reloaded.json.preferences.cadence, "2 posts per week");
  } finally {
    await close(app);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
