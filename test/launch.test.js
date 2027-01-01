"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createApp } = require("../server/index.js");

function listen(server) {
  return new Promise(function (resolve) {
    server.listen(0, "127.0.0.1", function () { resolve(server.address().port); });
  });
}

function close(server) {
  return new Promise(function (resolve) { server.close(function () { resolve(); }); });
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

test("homepage, legal pages, robots, inquiry intake, and admin auth", async function () {
  const previousPassword = process.env.CARIFIVE_ADMIN_PASSWORD;
  const previousUser = process.env.CARIFIVE_ADMIN_USER;
  process.env.CARIFIVE_ADMIN_USER = "operator";
  process.env.CARIFIVE_ADMIN_PASSWORD = "test-admin-password";
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-launch-"));
  const app = createApp({ dataDir: dataDir });
  const port = await listen(app);
  const auth = { authorization: "Basic " + Buffer.from("operator:test-admin-password").toString("base64") };
  try {
    const home = await request(port, "GET", "/");
    assert.equal(home.status, 200);
    assert.match(home.text, /AI social media marketing built to win more customers\./);
    assert.match(home.text, /Built for small businesses in your specific niche\. Tailored social posts and offers shaped around how you actually work\. Nothing publishes or sends until you click approve\./);
    assert.match(home.text, /Generate Free Executive Report \(PDF\)/);
    assert.match(home.text, /I have a website/);
    assert.match(home.text, /No website yet/);
    assert.match(home.text, /id="hero-url"[^>]*value="https:\/\/"/);
    const hero = home.text.slice(home.text.indexOf('id="executive-report"'), home.text.indexOf('id="niches"'));
    assert.doesNotMatch(hero, /LIVE NICHE PREVIEW|cf-preview|campaign-search/);
    const explore = home.text.slice(home.text.indexOf('id="niches"'), home.text.indexOf('id="method"'));
    assert.match(explore, /LIVE NICHE PREVIEW/);
    assert.match(explore, /Next niche/);
    assert.match(explore, /Preview by industry or niche/);
    assert.match(explore, /aria-live="polite"/);
    assert.doesNotMatch(explore, /Explore all 58 industries|find-your-business/);
    const { normalizeWebsiteUrl } = require("../home.js");
    assert.equal(normalizeWebsiteUrl("  https://https://example.com  "), "https://example.com");
    assert.equal(normalizeWebsiteUrl("https://http://example.com"), "http://example.com");
    assert.equal(normalizeWebsiteUrl("http://https://example.com"), "https://example.com");
    assert.equal(normalizeWebsiteUrl("https:// https://example.com"), "https://example.com");
    assert.equal(normalizeWebsiteUrl("http://example.com"), "http://example.com");
    assert.equal(normalizeWebsiteUrl("example.com"), "https://example.com");
    assert.equal(normalizeWebsiteUrl("https://"), "");
    assert.equal(normalizeWebsiteUrl("   "), "");
    assert.match(home.text, /AI SOCIAL MEDIA MARKETING FOR SMALL BUSINESSES/);
    assert.match(home.text, /href="\/dashboard">Sign In/);
    assert.doesNotMatch(home.text, /Email delivery is currently unavailable/);
    assert.match(home.text, /We’ll email the PDF and a download link\./);
    assert.match(home.text, /pdf-lib\.min\.js/);
    assert.match(home.text, /aria-live="polite"/);
    assert.doesNotMatch(home.text, /Explore all 58 industries/);
    assert.match(home.text, /<h2 class="home-how">HOW IT WORKS<\/h2>/);
    assert.ok(home.text.indexOf("HOW IT WORKS") < home.text.indexOf("home-steps"));
    assert.match(home.text, /01\.<\/span> Enter your website or business/);
    assert.match(home.text, /Generate free report/);
    assert.match(home.text, /Describe your business/);
    assert.match(home.text, /data-hero-tab="0"/);
    assert.match(home.text, /data-hero-tab="1"/);
    assert.match(home.text, /href="#hero-audit"/);
    const homeScript = fs.readFileSync(path.join(__dirname, "..", "home.js"), "utf8");
    assert.match(homeScript, /data-hero-tab/);
    assert.match(homeScript, /prefers-reduced-motion/);
    assert.match(homeScript, /openHero/);
    assert.match(fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8"), /#113F2B/);
    assert.match(fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8"), /\.auth-form\[hidden\]/);
    const signupPage = await request(port, "GET", "/signup/");
    assert.equal(signupPage.status, 200);
    assert.match(signupPage.text, /id="signup-form"[^>]*hidden/);
    assert.match(signupPage.text, /id="verify-form"[^>]*hidden/);
    assert.doesNotMatch(home.text, /Start with your trade|Start with a free audit/);
    assert.doesNotMatch(home.text, /website or trade/);
    assert.match(home.text, /Review your tailored campaign/);
    assert.match(home.text, /Approve before anything goes live/);
    assert.match(home.text, /Growth Plan/);
    assert.match(home.text, /\$179/);
    assert.match(home.text, /\$1,611\/yr/);
    assert.match(home.text, /href="\/dashboard">Sign In/);
    assert.match(home.text, /href="\/pricing">Pricing/);
    assert.doesNotMatch(home.text, /chat\.carifive\.de\/c\/new|chat\.carifive\.de\/login/);
    const pricingPage = await request(port, "GET", "/pricing/");
    assert.equal(pricingPage.status, 200);
    assert.match(pricingPage.text, /AI Reply Assistant/);
    assert.match(pricingPage.text, /\$49/);
    assert.match(pricingPage.text, /Paid Campaign Launch/);
    assert.match(pricingPage.text, /\$250/);
    assert.match(pricingPage.text, /\$299–\$499/);
    assert.match(home.text, /No Website Yet/);
    assert.match(home.text, /\$299–\$499/);
    assert.match(home.text, /href="\/imprint"/);
    assert.match(home.text, /href="\/privacy"/);
    assert.match(home.text, /href="\/terms"/);
    assert.match(home.text, /href="\/faq\/"/);
    assert.match(home.text, /aria-label="CariFive"/);
    assert.doesNotMatch(home.text, /CARI FIVE/);
    assert.doesNotMatch(home.text, /CARI<span>FIVE<\/span>/);
    assert.doesNotMatch(home.text, /BUILT FOR US LOCAL BUSINESSES/i);
    assert.doesNotMatch(home.text, /campaign-pills/);
    assert.doesNotMatch(home.text, /Same aim\. Different customers/);
    assert.doesNotMatch(home.text, /Choose the work you do/);
    assert.doesNotMatch(home.text, /mailto:/i);
    assert.doesNotMatch(home.text, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    const playbooks = await request(port, "GET", "/playbooks.json");
    assert.equal(playbooks.status, 200);
    assert.equal(playbooks.json.playbooks.length, 58);
    const required = ["slug", "name", "category", "angleTitle", "hook", "capacityTrigger", "firstOffer", "sampleDraft"];
    const counts = {};
    playbooks.json.playbooks.forEach(function (item) {
      required.forEach(function (field) { assert.ok(item[field], field + " missing on " + item.slug); });
      counts[item.category] = (counts[item.category] || 0) + 1;
      assert.doesNotMatch(JSON.stringify(item), /Revised proposal/);
    });
    assert.deepEqual(counts, {
      "Local Services": 12,
      "Healthcare & Wellness": 8,
      "Automotive, Pets & Education": 6,
      "Hospitality & Events": 6,
      "B2B Professional Services": 6,
      "Finance, Insurance, Accounting & Logistics": 20
    });
    const transport = playbooks.json.playbooks.find(function (item) { return item.slug === "transportation"; });
    assert.equal(transport.angleTitle, "The Empty Seat & Return Leg");
    const sqlite = await request(port, "GET", "/data/carifive.sqlite");
    assert.equal(sqlite.status, 404);
    const dataDirListing = await request(port, "GET", "/data/");
    assert.equal(dataDirListing.status, 404);
    const alias = await request(port, "GET", "/data/playbooks.json");
    assert.equal(alias.status, 200);
    assert.equal(alias.json.playbooks.length, 58);
    const finder = await request(port, "GET", "/find-your-business/");
    assert.match(finder.text, /playbooks\.json/);
    const intake = await request(port, "GET", "/intake/");
    assert.match(intake.text, /playbook-ui\.js/);
    const matched = playbooks.json.playbooks.find(function (item) {
      return (item.keywords || []).some(function (keyword) { return "https://austindental.example/hygiene".indexOf(keyword) !== -1; });
    });
    assert.equal(matched.slug, "dentistry");
    assert.match(fs.readFileSync(path.join(__dirname, "..", "playbook-ui.js"), "utf8"), /matchUrl/);
    const offline = await request(port, "POST", "/api/audits", { url: "", noWebsite: true, businessType: "transportation", city: "Austin, TX", checklistOnly: true });
    assert.equal(offline.status, 201, offline.text);
    assert.equal(offline.json.audit.niche.slug, "transportation");

    for (const page of ["/imprint/", "/privacy/", "/terms/"]) {
      const legal = await request(port, "GET", page);
      assert.equal(legal.status, 200, page);
      assert.doesNotMatch(legal.text, /mailto:/i);
      assert.doesNotMatch(legal.text, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    }
    const imprint = await request(port, "GET", "/imprint/");
    assert.match(imprint.text, /PlanetHike OÜ/);
    assert.match(imprint.text, /17233027/);
    assert.match(imprint.text, /Järvevana tee 9/);
    const terms = await request(port, "GET", "/terms/");
    assert.match(terms.text, /\$179/);
    assert.match(terms.text, /\$1,611/);
    assert.match(terms.text, /\$299/);
    assert.match(terms.text, /bank transfer/i);

    const faqSlash = await request(port, "GET", "/faq");
    assert.equal(faqSlash.status, 301);
    assert.equal(faqSlash.headers.get("location"), "/faq/");
    const faq = await request(port, "GET", "/faq/");
    assert.equal(faq.status, 200);
    assert.match(faq.text, /aria-label="CariFive"/);
    assert.doesNotMatch(faq.text, /CARI FIVE/);
    assert.doesNotMatch(faq.text, /mailto:/i);
    assert.doesNotMatch(faq.text, /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    assert.match(faq.text, /href="\/faq\/"/);
    assert.match(faq.text, /\$179/);
    assert.match(faq.text, /\$1,611/);
    assert.match(faq.text, /\$490/);
    assert.match(faq.text, /\$299–\$499/);
    assert.match(faq.text, /\$49/);
    assert.match(faq.text, /Paid Campaign Launch/);
    const questions = [
      "How is CariFive different from hiring a marketing agency or using a generic AI tool?",
      "Will the drafts sound like generic AI, or like my actual business?",
      "Does anything ever publish or send without my approval?",
      "Which industries do you cover, and what if my niche isn't among the 58?",
      "Which countries do you serve?",
      "What if I don't have a website or social profiles yet?",
      "Do I need technical skills or complex integrations to start?",
      "Is CariFive safe for regulated professions like healthcare, finance, or legal?",
      "How fast do I see my first campaigns, and how much time does it take each week?",
      "How does pricing work, and am I locked into a long-term contract?"
    ];
    questions.forEach(function (question) {
      assert.match(faq.text, new RegExp("<summary>" + question.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "</summary>"));
    });
    assert.equal((faq.text.match(/<details>/g) || []).length, 10);
    assert.match(faq.text, /Nothing publishes or sends until you click approve/);
    assert.match(faq.text, /58 industry playbooks across 6 sectors/);
    assert.match(faq.text, /href="\/intake\/"/);
    assert.match(faq.text, /href="\/start\/"/);
    assert.match(faq.text, /globally, not only in the United States/);
    assert.match(faq.text, /Digital Foundation Pack/);

    const headerPages = [
      "/", "/imprint/", "/privacy/", "/terms/", "/faq/", "/find-your-business/",
      "/intake/", "/start/", "/audit/", "/chat/", "/admin/", "/signup/",
      "/industries/local-services/", "/industries/local-services/trades/hvac/",
      "/industries/local-services/health-medical/dentistry/", "/pricing/"
    ];
    for (const page of headerPages) {
      const headers = page === "/admin/" ? auth : {};
      const rendered = await request(port, "GET", page, null, headers);
      assert.equal(rendered.status, 200, page);
      assert.match(rendered.text, /aria-label="CariFive"/, page);
      assert.match(rendered.text, /class="brand" href="\/"/, page);
      assert.doesNotMatch(rendered.text, /CARI FIVE/, page);
      assert.doesNotMatch(rendered.text, /CARI<span>FIVE<\/span>/, page);
      assert.doesNotMatch(rendered.text, />CARIFIVE</, page);
    }

    const robots = await request(port, "GET", "/robots.txt");
    assert.equal(robots.status, 200);
    assert.match(robots.text, /Allow: \/imprint\//);
    assert.match(robots.text, /Allow: \/faq\//);
    assert.match(robots.text, /Allow: \/pricing\//);
    assert.match(robots.text, /Disallow: \/dashboard/);
    assert.match(robots.text, /Disallow: \/admin/);
    assert.match(robots.text, /Disallow: \/api/);
    assert.doesNotMatch(robots.text, /^Allow: \/$/m);
    const sitemap = await request(port, "GET", "/sitemap.xml");
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.text, /https:\/\/carifive.de\/faq\//);
    assert.match(sitemap.text, /https:\/\/carifive.de\/pricing\//);

    const created = await request(port, "POST", "/api/inquiries", {
      website: "https://austindental.example",
      businessName: "Austin Dental",
      contactName: "Jordan Hale",
      email: "jordan@austindental.example",
      phone: "512-555-0148",
      niche: "dentistry",
      city: "Austin, TX",
      source: "intake"
    });
    assert.equal(created.status, 201);
    assert.ok(created.json.id);

    const denied = await request(port, "GET", "/api/admin/inquiries");
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");

    const listed = await request(port, "GET", "/api/admin/inquiries", null, auth);
    assert.equal(listed.status, 200);
    assert.equal(listed.json.inquiries.length, 1);
    assert.equal(listed.json.inquiries[0].email, "jordan@austindental.example");
    assert.equal(listed.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");

    const adminDenied = await request(port, "GET", "/admin/");
    assert.equal(adminDenied.status, 401);
    const adminOk = await request(port, "GET", "/admin/", null, auth);
    assert.equal(adminOk.status, 200);
    assert.match(adminOk.text, /Audit inquiries/);
    assert.equal(adminOk.headers.get("x-robots-tag"), "noindex, nofollow, noarchive");

    for (const privatePath of ["/admin/", "/app", "/dashboard", "/api/health", "/api/inquiries"]) {
      const probe = await request(port, "GET", privatePath, null, privatePath.indexOf("/admin") === 0 ? auth : {});
      assert.equal(probe.headers.get("x-robots-tag"), "noindex, nofollow, noarchive", privatePath);
    }

    const redirected = await request(port, "GET", "/privacy/", null, { "x-forwarded-proto": "http", "x-forwarded-host": "carifive.de" });
    assert.equal(redirected.status, 301);
    assert.equal(redirected.headers.get("location"), "https://carifive.de/privacy/");
    const pdf = await request(port, "GET", "/pdf-lib.min.js");
    assert.equal(pdf.status, 200);
    const headerCss = await request(port, "GET", "/editorial-header.css");
    assert.equal(headerCss.status, 200);
    const homeJs = await request(port, "GET", "/home.js");
    assert.match(homeJs.text, /\/api\/inquiries/);
    assert.match(homeJs.text, /\/api\/homepage-reports\/deliver/);
    assert.match(homeJs.text, /PDFLib/);
    assert.doesNotMatch(homeJs.text, /No email was sent/);
  } finally {
    await close(app);
    fs.rmSync(dataDir, { recursive: true, force: true });
    if (previousPassword == null) delete process.env.CARIFIVE_ADMIN_PASSWORD;
    else process.env.CARIFIVE_ADMIN_PASSWORD = previousPassword;
    if (previousUser == null) delete process.env.CARIFIVE_ADMIN_USER;
    else process.env.CARIFIVE_ADMIN_USER = previousUser;
  }
});
