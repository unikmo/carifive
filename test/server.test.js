"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { createApp } = require("../server/index.js");
const { assertPublicUrl, isPrivateAddress } = require("../server/fetch.js");

process.env.NODE_ENV = "test";

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () { resolve(server.address().port); });
  });
}

function close(server) {
  return new Promise(function (resolve) { server.close(function () { resolve(); }); });
}

async function request(port, method, pathname, body, headers) {
  const payload = body == null ? null : Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  const response = await fetch("http://127.0.0.1:" + port + pathname, {
    method: method,
    headers: Object.assign(payload && !Buffer.isBuffer(body) && typeof body !== "string" ? { "content-type": "application/json" } : {}, headers || {}),
    body: payload
  });
  const text = await response.text();
  let json = null;
  try { json = JSON.parse(text); } catch (error) { json = null; }
  return { status: response.status, json: json, text: text };
}

test("private addresses and unsafe urls are refused", async function () {
  assert.equal(isPrivateAddress("10.1.2.3"), true);
  assert.equal(isPrivateAddress("169.254.169.254"), true);
  assert.equal(isPrivateAddress("8.8.8.8"), false);
  delete process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK;
  await assert.rejects(function () { return assertPublicUrl("http://169.254.169.254/latest"); }, function (error) { return error.code === "blocked-address" || error.code === "blocked-host"; });
  await assert.rejects(function () { return assertPublicUrl("file:///etc/passwd"); }, function (error) { return error.code === "bad-protocol"; });
  await assert.rejects(function () { return assertPublicUrl("http://127.0.0.1:9/"); }, function (error) { return error.code === "bad-port" || error.code === "blocked-host"; });
});

test("live reading, checklist upload, brief, chat, and demo checkout", async function () {
  process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK = "1";
  process.env.AUDIT_FETCH_TIMEOUT_MS = "1000";
  delete process.env.STRIPE_SECRET_KEY;
  const fixture = http.createServer(function (req, res) {
    if (req.url === "/go-private") {
      res.writeHead(302, { location: "http://169.254.169.254/latest" });
      res.end();
      return;
    }
    if (req.url === "/slow") {
      setTimeout(function () { res.end("too late"); }, 5000);
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end("<title>Leipzig Heat</title><meta name=\"description\" content=\"Boiler service for homeowners in Leipzig.\"><p>We service gas boilers for homeowners across Leipzig. Call 0341 1234567. Open Monday to Friday. Prices from €120.</p><a href=\"/about\">About</a>");
  });
  const fixturePort = await listen(fixture);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-data-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  try {
    const blocked = await request(port, "POST", "/api/audits", { url: "http://169.254.169.254/latest", businessType: "hvac" });
    assert.equal(blocked.status, 201);
    assert.ok(blocked.json.fetchError);
    assert.doesNotMatch(JSON.stringify(blocked.json.audit), /Leipzig Heat/);

    const redirected = await request(port, "POST", "/api/audits", { url: "http://127.0.0.1:" + fixturePort + "/go-private", businessType: "hvac" });
    assert.equal(redirected.json.fetchError, "blocked-address");

    process.env.AUDIT_FETCH_TIMEOUT_MS = "200";
    const slow = await request(port, "POST", "/api/audits", { url: "http://127.0.0.1:" + fixturePort + "/slow", businessType: "hvac" });
    assert.ok(slow.json.fetchError);
    process.env.AUDIT_FETCH_TIMEOUT_MS = "1000";

    const created = await request(port, "POST", "/api/audits", { url: "http://127.0.0.1:" + fixturePort + "/", businessType: "hvac" });
    assert.equal(created.status, 201);
    assert.equal(created.json.fetchError, "");
    assert.equal(created.json.audit.niche.slug, "hvac");
    const text = JSON.stringify(created.json.audit);
    assert.match(JSON.stringify(created.json.audit.summary), /Leipzig Heat|Boiler service/);
    const shown = CariFive.auditPlainText(created.json.audit) + CariFive.documentHtml(created.json.audit.summary);
    assert.doesNotMatch(shown, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b|How to read this brief|Which website address was supplied/);
    assert.equal(created.json.audit.items, undefined);
    const id = created.json.id;

    const again = await request(port, "GET", "/api/audits/" + id);
    assert.equal(again.json.audit.niche.addon, "HVAC");
    assert.equal(again.json.audit.items, undefined);
    assert.doesNotMatch(JSON.stringify(again.json.audit), /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b/);

    const checklist = await request(port, "POST", "/api/audits/" + id + "/checklist", {
      answers: { goals: "More service visits in Leipzig.", geography: "Leipzig, Germany", businessName: "Leipzig Heat", corrections: {} }
    });
    assert.equal(checklist.status, 200, JSON.stringify(checklist.json));
    assert.equal(checklist.json.checklist.answers.goals, "More service visits in Leipzig.");

    const file = JSON.stringify({ kind: "carifive-checklist", version: 1, auditId: created.json.audit.id, answers: { goals: "Fewer wasted call-outs.", geography: "Leipzig, Germany", corrections: { "business-name": "The page does not say this." } } });
    const boundary = "----carifive";
    const multipart = Buffer.from("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"checklist.json\"\r\n\r\n" + file + "\r\n--" + boundary + "--\r\n");
    const uploaded = await request(port, "POST", "/api/audits/" + id + "/checklist", multipart, { "content-type": "multipart/form-data; boundary=" + boundary });
    assert.equal(uploaded.status, 200, JSON.stringify(uploaded.json));
    assert.equal(uploaded.json.checklist.via, "upload");

    const brief = await request(port, "POST", "/api/audits/" + id + "/brief");
    assert.equal(brief.status, 200);
    assert.match(brief.json.brief.goals, /wasted call-outs/);
    assert.ok(brief.json.brief.supports.length > 0);
    assert.ok(brief.json.brief.how.length > 0);
    assert.match(brief.json.brief.title, /Marketing plan/);
    assert.ok(brief.json.brief.challenges.some(function (line) { return /does not say this/.test(line); }));

    const early = await request(port, "POST", "/api/checkout", { auditId: "missing", plan: "monthly", origin: "http://127.0.0.1:" + port });
    assert.equal(early.status, 400);
    const checkout = await request(port, "POST", "/api/checkout", { auditId: id, plan: "annual", origin: "http://127.0.0.1:" + port, email: "ada@example.de" });
    assert.equal(checkout.json.mode, "demo");
    assert.match(checkout.json.url, /session_id=demo_/);

    const onboard = await request(port, "POST", "/api/onboarding", { auditId: id, contact: "Ada Klein", email: "ada@example.de", business: "Leipzig Heat", plan: "annual" });
    assert.equal(onboard.json.onboarding.amount, 1611);
    assert.equal(onboard.json.onboarding.tokensIncluded, false);
    const kit = await request(port, "POST", "/api/audits/" + id + "/kit", {});
    assert.equal(kit.status, 200, JSON.stringify(kit.json));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "social" && item.status === "draft"; }));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "outreach"; }));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "email"; }));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "reviews"; }));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "pages"; }));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "stories"; }));
    assert.ok(kit.json.kit.drafts.some(function (item) { return item.kind === "month"; }));
    assert.equal(kit.json.kit.paidAllowed, false);
    assert.equal(kit.json.kit.drafts.some(function (item) { return item.kind === "paid"; }), false);
    const blockedSpend = await request(port, "POST", "/api/audits/" + id + "/kit/drafts/paid-1", { decision: "approve" });
    assert.equal(blockedSpend.status, 400);
    const allowed = await request(port, "POST", "/api/audits/" + id + "/kit/paid", { allowed: true });
    assert.equal(allowed.json.kit.paidAllowed, true);
    const approved = await request(port, "POST", "/api/audits/" + id + "/kit/drafts/social-2", { decision: "approve" });
    assert.equal(approved.json.published, false);
    assert.equal(approved.json.kit.drafts.find(function (item) { return item.id === "social-2"; }).status, "approved");

    const config = await request(port, "GET", "/api/config");
    assert.match(config.json.libreChatUrl, /\/chat\//);
    const health = await request(port, "GET", "/api/health");
    assert.equal(health.json.ok, true);
    const garbage = await request(port, "POST", "/api/audits", "{", { "content-type": "application/json" });
    assert.equal(garbage.status, 400);
    assert.equal(garbage.json.error, "bad-request");

    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    const raw = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", created: Math.floor(Date.now()/1000), livemode: false, data: { object: { id: "cs_test", metadata: { auditId: id } } } });
    const stamp = String(Math.floor(Date.now() / 1000));
    const signature = crypto.createHmac("sha256", "whsec_test").update(stamp + "." + raw).digest("hex");
    const bad = await request(port, "POST", "/api/stripe/webhook", raw, { "content-type": "application/json", "stripe-signature": "t=" + stamp + ",v1=deadbeef" });
    assert.equal(bad.status, 400);
    const good = await request(port, "POST", "/api/stripe/webhook", raw, { "content-type": "application/json", "stripe-signature": "t=" + stamp + ",v1=" + signature });
    assert.equal(good.status, 200);
    const paid = await request(port, "GET", "/api/audits/" + id);
    assert.equal(paid.json.onboarding.paid, false); // Unknown and unpaid checkout must not grant access.
  } finally {
    await close(app);
    await close(fixture);
    fs.rmSync(dataDir, { recursive: true, force: true });
    delete process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK;
    delete process.env.STRIPE_WEBHOOK_SECRET;
  }
});

test("every business can be read, priced, and reached from its page", function () {
  const fs = require("fs");
  const path = require("path");
  const CariFive = require("../journey/engine.js");
  const niches = require("../content/niches");
  const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "catalogue.json"), "utf8"));
  assert.equal(catalogue.entries.length, 58);
  catalogue.entries.forEach(function (entry) {
    const slug = entry.url.split("/").filter(Boolean).pop();
    assert.ok(niches[slug], slug);
    const page = fs.readFileSync(path.join(__dirname, "..", entry.url.replace(/^\//, ""), "index.html"), "utf8");
    assert.match(page, new RegExp("/intake/\\?business=" + slug + "(?:\"|&amp;)"));
    assert.doesNotMatch(page, new RegExp("/chat/\\?business=" + slug));
    assert.equal(page.indexOf("chat/widget.js"), -1);
    const result = CariFive.createAudit({ catalogue: catalogue, noWebsite: true, addonSlug: slug });
    assert.equal(result.error, undefined, slug);
    assert.equal(result.audit.niche.slug, slug);
    assert.ok(result.audit.summary.sections[0].heading === "Site snapshot", slug);
    assert.doesNotMatch(CariFive.auditPlainText(result.audit), /How to read this brief|Which website address was supplied|\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b/);
    assert.deepEqual(CariFive.bannedHits(CariFive.auditPlainText(result.audit)), [], slug);
  });
  const ambiguous = CariFive.createAudit({ catalogue: catalogue, url: "https://example-insurance.de" });
  assert.equal(ambiguous.error, undefined);
  assert.ok(ambiguous.audit.niche.slug);
});

test("a website without a niche word still starts, and intake asks one question first", async function () {
  process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK="1";
  const fixture=http.createServer((req,res)=>{
    res.writeHead(200,{"content-type":"text/html"});
    res.end(req.url==="/imprint"?'<title>PlanetHike Imprint</title><p>PlanetHike is the organizer of the Chaos Walk.</p>':'<title>PlanetHike | Chaos Walk</title><meta name="description" content="A community walking event, the Chaos Walk."><main><h1>Different Together</h1><p>PlanetHike invites people to join a community walking event.</p><a href="/imprint">Imprint</a><a href="/contact">Contact</a></main>');
  });
  const fixturePort=await listen(fixture);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-intake-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  try {
    const created = await request(port, "POST", "/api/audits", { url: "http://127.0.0.1:"+fixturePort+"/" });
    assert.equal(created.status, 201, created.text);
    assert.ok(created.json.audit);
    assert.ok(created.json.audit.summary);
    assert.ok(created.json.id);
    const planet = CariFive.auditPlainText(created.json.audit);
    assert.match(planet, /PlanetHike|Chaos Walk/);
    assert.match(planet, /127\.0\.0\.1:\d+\/(imprint|contact)/);
    assert.match(created.json.audit.niche.addon, /Walking event site/);
    assert.match(planet, /does not yet cover this kind of business/);
    assert.doesNotMatch(planet, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b|Which website address was supplied|How to read this brief|General business/);
    assert.match(CariFive.documentHtml(created.json.audit.summary), /<a href="http:\/\/127\.0\.0\.1/);
    const checklist = CariFive.checklistFromAudit(created.json.audit);
    assert.ok(checklist);
    const page = await request(port, "GET", "/intake/");
    assert.match(page.text, /Start your free growth diagnostic/);
    assert.match(page.text, /Yes, we have a website/);
    assert.match(page.text, /No website yet/);
    assert.match(page.text, /id="site-form" hidden/);
    assert.match(page.text, /id="offline-form" hidden/);
    assert.match(page.text, /id="url"/);
    assert.match(page.text, /id="business"/);
    assert.doesNotMatch(page.text, /Kind of business, if the address/);
    const script = await request(port, "GET", "/intake/intake.js");
    assert.match(script.text, /show\("site"\)/);
    assert.match(script.text, /show\("offline"\)/);
    assert.match(script.text, /offerChecklist/);
    assert.match(script.text, /noWebsite: false/);
    assert.doesNotMatch(script.text, /businessType: business\.value \}\)[\s\S]*noWebsite: false/);
  } finally {
    await close(app);
    await close(fixture);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("a news site is read from its own pages, not from audit boilerplate", async function () {
  process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK = "1";
  const fixture = http.createServer(function (req, res) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (req.url === "/impressum") {
      res.end("<html lang=\"de\"><title>Impressum - n-tv</title><p>Impressum der n-tv Nachrichten. Kontakt redaktion@n-tv.example.</p></html>");
      return;
    }
    res.end("<html lang=\"de\"><head><title>Nachrichten, aktuelle Schlagzeilen und Videos - n-tv.de</title><meta name=\"description\" content=\"Aktuelle Nachrichten und Videos.\"><meta property=\"og:title\" content=\"n-tv\"><meta property=\"og:description\" content=\"Nachrichten, Schlagzeilen und Videos.\"><meta property=\"og:type\" content=\"website\"><meta name=\"viewport\" content=\"width=device-width\"><link rel=\"canonical\" href=\"https://www.n-tv.de/\"><script type=\"application/ld+json\">{\"@type\":\"NewsMediaOrganization\",\"name\":\"n-tv\"}</script></head><body><nav><a href=\"/politik\">Politik</a><a href=\"/impressum\">Impressum</a></nav><h1>Schlagzeilen</h1><h2>Politik</h2><p>Die wichtigsten Nachrichten des Tages aus Politik, Wirtschaft und Sport stehen hier im Überblick.</p></body></html>");
  });
  const fixturePort = await listen(fixture);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-news-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  try {
    const created = await request(port, "POST", "/api/audits", { url: "http://127.0.0.1:" + fixturePort + "/" });
    assert.equal(created.status, 201, created.text);
    const text = CariFive.auditPlainText(created.json.audit);
    assert.match(created.json.audit.niche.addon, /News portal \/ media publisher/);
    assert.match(text, /Nachrichten, aktuelle Schlagzeilen und Videos/);
    assert.match(text, /Schlagzeilen/);
    assert.match(text, /Impressum/);
    assert.match(text, /does not yet cover this kind of business/);
    assert.match(text, /impressum/);
    assert.doesNotMatch(text, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b/);
    assert.doesNotMatch(text, /How to read this brief/);
    assert.doesNotMatch(text, /Which website address was supplied/);
    assert.doesNotMatch(text, /A substitute answer/);
    assert.doesNotMatch(text, /General business/);
    assert.equal(created.json.audit.summary.sections[0].heading, "Site snapshot");
  } finally {
    await close(app);
    await close(fixture);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("tisonik is read as cruise software from its sitemap pages", async function () {
  process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK="1";
  let fixturePort;
  const fixture=http.createServer((req,res)=>{
    if(req.url==="/sitemap.xml"){res.writeHead(200,{"content-type":"text/xml"});res.end('<urlset><url><loc>http://127.0.0.1:'+fixturePort+'/pilot</loc></url><url><loc>http://127.0.0.1:'+fixturePort+'/imprint</loc></url></urlset>');return;}
    res.writeHead(200,{"content-type":"text/html"});
    const pages={"/pilot":'<title>Tisonik Pilot</title><p>QR service recovery and crew recognition on a single ship is the proposed pilot.</p>',"/imprint":'<title>Tisonik Imprint</title><p>Tisonik is operated by PlanetHike OÜ.</p>'};
    res.end(pages[req.url]||'<title>Tisonik | Cruise guest-experience software</title><meta name="description" content="Cruise passenger-experience software, service recovery and crew recognition."><main><h1>Tisonik</h1><p>Passenger-experience software for cruise operators. Guests use browser-based QR feedback.</p><a href="/pilot">Pilot</a></main>');
  });
  fixturePort=await listen(fixture);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-tisonik-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  try {
    const created = await request(port, "POST", "/api/audits", { url: "http://127.0.0.1:"+fixturePort+"/" });
    assert.equal(created.status, 201, created.text);
    const audit = created.json.audit;
    const text = CariFive.auditPlainText(audit);
    assert.match(audit.niche.addon, /cruise/i);
    assert.doesNotMatch(audit.niche.addon, /Hotels & Accommodation/);
    assert.match(text, /does not yet cover this kind of business/);
    assert.match(text, /passenger-experience/);
    assert.match(text, /crew recognition/);
    assert.match(text, /PlanetHike OÜ|PlanetHike/);
    assert.doesNotMatch(text, /@context|@graph|&amp;|do not state hours|pages at the length|do not state a price/);
    assert.doesNotMatch(text, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b/);
    assert.equal(audit.summary.title, "Public-evidence summary");
    assert.notEqual(audit.summary.title, audit.summary.sections[1].heading);
    const answers = CariFive.checklistAnswers(audit);
    assert.match(answers.businessName, /Tisonik/);
    assert.equal(JSON.stringify(answers).includes("E-001"), false);
    assert.match(CariFive.documentFile(audit.summary, "body{color:#161616}"), /<style>/);
    const page = await request(port, "GET", "/audit/");
    assert.match(page.text, /href="\/audit\/"/);
  } finally {
    await close(app);
    await close(fixture);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("a niche price override is what onboarding records", async function () {
  const fs = require("fs");
  const path = require("path");
  const base = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "pricing.json"), "utf8"));
  base.byAddon = { dentistry: { introMonthly: 150 } };
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-price-"));
  const app = createApp({ dataDir: dataDir, pricing: base });
  const port = await listen(app);
  try {
    const gated = await request(port, "POST", "/api/audits", { noWebsite: true, businessType: "plumbing" });
    const denied = await request(port, "POST", "/api/audits/" + gated.json.id + "/brief");
    assert.equal(denied.status, 400);
    assert.equal(denied.json.error, "checklist-required");
    const created = await request(port, "POST", "/api/audits", { noWebsite: true, businessType: "dentistry" });
    assert.equal(created.status, 201);
    const id = created.json.id;
    assert.equal(created.json.audit.pagesOpened, false);
    await request(port, "POST", "/api/audits/" + id + "/checklist", { answers: { goals: "Clearer first visits.", geography: "Hamburg", businessName: "Harbour Dental" } });
    const ready = await request(port, "POST", "/api/audits/" + id + "/brief");
    assert.equal(ready.status, 200);
    assert.match(ready.json.brief.goals, /Clearer first visits/);
    const early = await request(port, "POST", "/api/checkout", { auditId: "audit_missing", plan: "monthly", origin: "http://127.0.0.1" });
    assert.equal(early.status, 400);
    const onboard = await request(port, "POST", "/api/onboarding", { auditId: id, contact: "Ada Klein", email: "ada@example.de", business: "Harbour Dental", plan: "annual" });
    assert.equal(onboard.json.onboarding.amount, 1350);
    assert.equal(onboard.json.onboarding.niche, "Dentistry");
    const reloaded = await request(port, "GET", "/api/audits/" + id);
    assert.equal(reloaded.json.onboarding.amount, 1350);
    assert.equal(reloaded.json.checklist.answers.goals, "Clearer first visits.");
    const missed = await request(port, "POST", "/api/audits", { url: "https://northline-heizung.invalid", businessType: "hvac" });
    assert.equal(missed.status, 201);
    assert.equal(missed.json.audit.niche.slug, "hvac");
    assert.ok(missed.json.fetchError);
    assert.equal(missed.json.audit.pagesOpened, false);
  } finally {
    await close(app);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test("client pages do not use internal language", function () {
  const banned = [
    /\badd-?ons?\b/i,
    /\bcatalogue\b/i,
    /\bcatalog\b/i,
    /\bretrieval\b/i,
    /\borchestrat/i,
    /\blocal workflow\b/i,
    /\bevidence registry\b/i,
    /\bintake adapter\b/i,
    /\bHOLD\b/,
    /\bREFACTOR\b/,
    /\bNOT READY\b/
  ];
  const root = path.join(__dirname, "..");
  const files = [];
  function walk(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
      if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "test" || entry.name === "server" || entry.name === "content") return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".html")) files.push(full);
    });
  }
  walk(root);
  assert.ok(files.length >= 58);
  files.forEach(function (file) {
    const text = fs.readFileSync(file, "utf8");
    banned.forEach(function (rule) {
      assert.equal(rule.test(text), false, file + " matches " + rule);
    });
  });
});
