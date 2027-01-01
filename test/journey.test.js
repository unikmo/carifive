"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const CariFive = require("../journey/engine.js");

const root = path.join(__dirname, "..");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "catalogue.json"), "utf8"));
const pricing = JSON.parse(fs.readFileSync(path.join(root, "pricing.json"), "utf8"));

function auditFor(input) {
  const result = CariFive.createAudit(Object.assign({ catalogue: catalogue }, input));
  assert.equal(result.error, undefined);
  return result.audit;
}

test("pricing is the introductory yearly support price", function () {
  const check = CariFive.validatePricing(pricing);
  assert.equal(check.ok, true);
  assert.equal(pricing.default.introMonthly, 179);
  assert.equal(pricing.default.annual.payMonths, 9);
  assert.equal(pricing.default.annual.useMonths, 12);
  assert.equal(pricing.default.annual.amount, 1611);
  assert.equal(pricing.default.introMonthly * pricing.default.annual.payMonths, 1611);
  assert.equal(pricing.tokensIncluded, false);
  assert.equal(Object.keys(pricing.byAddon).length, 0);
  const html = CariFive.pricingHtml(pricing, { addon: "HVAC", slug: "hvac" });
  assert.match(html, /Your CariFive marketing team for HVAC/);
  assert.match(html, /Monthly agent-implemented marketing plan/);
  assert.match(html, /€179 per month/);
  assert.match(html, /€1,611 per year/);
  assert.match(html, /Cancel before your next renewal/);
  assert.match(html, /manages the AI/);
  assert.match(html, /paid activation remains disabled/);
  const dental = CariFive.pricingHtml(pricing, { addon: "Dentistry", slug: "dentistry" });
  assert.match(dental, /for Dentistry/);
  assert.match(dental, /€179/);
  const overridden = JSON.parse(JSON.stringify(pricing));
  overridden.byAddon = { hvac: { introMonthly: 199 } };
  const hvacPrice = CariFive.priceFor(overridden, "hvac");
  assert.equal(hvacPrice.introMonthly, 199);
  assert.equal(hvacPrice.annual.amount, 199 * 9);
  assert.equal(CariFive.priceFor(overridden, "dentistry").introMonthly, 179);
  assert.equal(CariFive.validatePricing(overridden).ok, true);
  const broken = JSON.parse(JSON.stringify(overridden));
  broken.byAddon.hvac.annual = { amount: 10 };
  assert.equal(CariFive.validatePricing(broken).ok, false);
});

test("a website identifies the add-on, otherwise the checklist does", function () {
  const heat = CariFive.identifyNiche("https://www.leipzig-heizung.de/service", catalogue);
  assert.equal(heat.match.slug, "hvac");
  const tie = CariFive.identifyNiche("https://example-insurance.de", catalogue);
  assert.equal(tie.match, null);
  assert.ok(tie.ranked.length > 1);
  const chosen = auditFor({ url: "https://example-insurance.de", addonSlug: "insurance-brokers" });
  assert.equal(chosen.niche.slug, "insurance-brokers");
  const offline = auditFor({ noWebsite: true, addonSlug: "dentistry" });
  assert.equal(offline.niche.addon, "Dentistry");
  assert.equal(offline.url, "");
  assert.equal(offline.geography.status, "BLOCKED");
  const missing = CariFive.createAudit({ catalogue: catalogue, url: "https://example.com" });
  assert.equal(missing.error, undefined);
  assert.equal(missing.audit.niche.slug, "general");
  const fromPages = CariFive.createAudit({
    catalogue: catalogue,
    url: "https://planethike.org",
    retrieved: { pages: [{ title: "Planet Hike", description: "Guided walks.", headings: ["Walks"], paragraphs: ["We lead small groups outdoors."], links: [], schema: "" }], facts: [] }
  });
  assert.equal(fromPages.error, undefined);
  assert.equal(fromPages.audit.niche.slug, "general");
  assert.match(CariFive.auditPlainText(fromPages.audit), /does not yet cover this kind of business/);
  const boiler = CariFive.createAudit({
    catalogue: catalogue,
    url: "https://planethike.org",
    retrieved: { pages: [{ title: "Boiler service", description: "Gas boiler repair.", headings: ["Boilers"], paragraphs: ["We repair boilers."], links: [], schema: "" }], facts: [] }
  });
  assert.equal(boiler.audit.niche.slug, "hvac");
  assert.doesNotMatch(CariFive.auditPlainText(boiler.audit), /does not yet cover this kind of business/);
  assert.equal(CariFive.createAudit({ catalogue: catalogue, url: "javascript:alert(1)" }).error, "bad-url");
});

test("the audit stays on the public record", function () {
  const audit = auditFor({ url: "https://leipzig-heizung.de" });
  const text = CariFive.auditPlainText(audit);
  assert.deepEqual(CariFive.bannedHits(text), []);
  assert.match(text, /Site snapshot/);
  assert.match(text, /What a visitor can read/);
  assert.match(text, /What is missing or unclear/);
  assert.match(text, /Next step/);
  assert.doesNotMatch(text, /\bE-\d{3}\b/);
  assert.doesNotMatch(text, /\b(?:VERIFIED|SUPPORTED|BLOCKED)\b/);
  assert.doesNotMatch(text, /\bS-\d+\b/);
  assert.doesNotMatch(text, /How to read this brief/);
  assert.doesNotMatch(text, /Which website address was supplied/);
  assert.doesNotMatch(text, /A substitute answer/);
  assert.doesNotMatch(CariFive.documentHtml(audit.summary) + CariFive.documentHtml(audit.detailed), /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b/);
  assert.doesNotMatch(text, /Elbe Heat/);
  assert.doesNotMatch(text, /Example — change this/);
  assert.equal(audit.summary.kicker, "Summary");
  assert.equal(audit.detailed.kicker, "Detailed audit");
  assert.equal(audit.summary.sections[0].heading, "Site snapshot");
  assert.ok(audit.pageCount.summary >= 1);
  assert.ok(audit.pageCount.detailed >= audit.pageCount.summary);
  const offline = auditFor({ noWebsite: true, addonSlug: "plumbing" });
  assert.ok(offline.pageCount.summary >= 1);
  assert.ok(offline.summary.sections[0].paragraphs.join(" ").indexOf("Plumbing") !== -1);
  assert.ok(audit.items.every(function (item) {
    return ["VERIFIED", "SUPPORTED", "BLOCKED"].indexOf(item.status) !== -1;
  }));
});

test("a longer public quote lengthens the detailed audit", function () {
  const base = auditFor({ url: "https://leipzig-heizung.de" });
  const quote = new Array(1200).fill("maintenance").join(" ");
  const richer = auditFor({
    url: "https://leipzig-heizung.de",
    retrieved: {
      pages: [{ url: "https://leipzig-heizung.de/leistungen", title: "Leistungen" }],
      facts: [{ questionId: "services-listed", quote: quote, sourceUrl: "https://leipzig-heizung.de/leistungen", swot: "S" }],
      competitors: [{ name: "Elbe Heat", sourceUrl: "https://leipzig-heizung.de/leistungen", note: "Named on the public services page." }]
    }
  });
  assert.ok(richer.detailed.words > base.detailed.words);
  const text = CariFive.auditPlainText(richer);
  assert.match(text, /maintenance/);
  assert.doesNotMatch(text, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b|\bS-\d+\b/);
  assert.deepEqual(CariFive.bannedHits(text), []);
});

test("checklist examples are red-marked and are not the field values", function () {
  const audit = auditFor({ url: "https://zahnarzt-mitte.de" });
  assert.equal(audit.niche.slug, "dentistry");
  const model = CariFive.checklistFromAudit(audit);
  const html = CariFive.checklistHtml(model);
  assert.match(html, /class="example"/);
  assert.match(html, /Example — change this:/);
  assert.match(html, /<textarea name="goals" rows="4"><\/textarea>/);
  const goals = model.fields.find(function (field) { return field.id === "goals"; });
  assert.equal(goals.value, "");
  assert.match(goals.example, /We want/);
  assert.equal(CariFive.submitChecklist(audit, { goals: goals.example }).error, "example-goal");
  assert.equal(CariFive.submitChecklist(audit, { goals: "   " }).error, "goals-required");
  const css = fs.readFileSync(path.join(root, "journey/document.css"), "utf8");
  assert.match(css, /\.example,\s*\.example-mark\s*\{[^}]*#9f1d1d/);
});

test("the consulting brief comes after goals and can support or challenge them", function () {
  const audit = auditFor({ url: "https://leipzig-heizung.de" });
  assert.equal(CariFive.briefFromSubmission(audit, null).error, "checklist-required");
  const spain = CariFive.submitChecklist(audit, {
    goals: "We want more maintenance visits in the towns we already cover.",
    geography: "Spain"
  }, "form");
  const challenged = CariFive.briefFromSubmission(audit, spain.submission).brief;
  assert.equal(challenged.niche.slug, "hvac");
  assert.match(challenged.goals, /maintenance visits/);
  assert.ok(challenged.supports.length > 0);
  assert.ok(challenged.challenges.some(function (line) { return /Spain/.test(line) && /Germany/.test(line); }));
  const html = CariFive.briefHtml(challenged);
  assert.match(html, /Where the plan supports your goal/);
  assert.match(html, /Where the plan challenges your goal/);
  assert.match(html, /How to win those customers/);
  assert.match(challenged.unusual, /letting agents|autumn|boiler/i);
  assert.equal(CariFive.bannedHits(html).some(function (rule) { return /HOLD|REFACTOR|NOT READY/.test(rule); }), false);
  const germany = CariFive.submitChecklist(audit, {
    goals: "We want more maintenance visits in the towns we already cover.",
    geography: "Leipzig, Germany"
  }, "form");
  const supported = CariFive.briefFromSubmission(audit, germany.submission).brief;
  assert.ok(supported.supports.some(function (line) { return /Germany/.test(line); }));
});

test("an uploaded checklist submits the journey", function () {
  const audit = auditFor({ noWebsite: true, addonSlug: "plumbing" });
  const file = CariFive.checklistFile(audit, {
    goals: "Fewer wasted visits.",
    geography: "Hamburg",
    corrections: {}
  });
  const parsed = CariFive.parseChecklistUpload(file, audit);
  assert.equal(parsed.submission.via, "upload");
  assert.equal(parsed.submission.answers.goals, "Fewer wasted visits.");
  const other = auditFor({ noWebsite: true, addonSlug: "hvac" });
  assert.equal(CariFive.parseChecklistUpload(file, other).error, "wrong-audit");
  assert.equal(CariFive.parseChecklistUpload("{", audit).error, "bad-file");
});

test("the marketing kit drafts every core job and keeps actions unapproved", function () {
  const audit = auditFor({ noWebsite: true, addonSlug: "physician-practices" });
  const submitted = CariFive.submitChecklist(audit, {
    goals: "We want 20 new patients and more revenue this quarter.",
    geography: "Leipzig",
    businessName: "Mitte Practice"
  }, "form");
  const plan = CariFive.briefFromSubmission(audit, submitted.submission).brief;
  assert.match(plan.how.join(" "), /first message/);
  assert.match(plan.how.join(" "), /review/);
  assert.match(plan.unusual, /employers/);
  const kit = CariFive.kitFrom(audit, submitted.submission, plan, {});
  ["social", "outreach", "followup", "community", "email", "reviews", "pages", "stories", "month", "voice"].forEach(function (kind) {
    assert.ok(kit.drafts.some(function (item) { return item.kind === kind; }), kind);
  });
  assert.equal(kit.paidAllowed, false);
  assert.equal(kit.drafts.every(function (item) { return item.status === "draft"; }), true);
  assert.equal(CariFive.approveDraft(kit, "paid-1", "approve").error, "missing-draft");
  const allowed = CariFive.kitFrom(audit, submitted.submission, plan, { paidAllowed: true });
  const approved = CariFive.approveDraft(allowed, "paid-1", "approve");
  assert.equal(approved.kit.drafts.find(function (item) { return item.id === "paid-1"; }).status, "approved");
  const html = CariFive.kitHtml(kit);
  assert.match(html, /Draft/);
  assert.doesNotMatch(html, /\b(?:Scout|Maya|Leo|Sage|Pete|Finn|Ada|Nova)\b/);
  assert.doesNotMatch(html, /\bE-\d{3}\b|\b(?:VERIFIED|SUPPORTED|BLOCKED)\b/);
});

test("onboarding sits after pricing and the homepage opens the audit", function () {
  const onboarding = fs.readFileSync(path.join(root, "onboarding/index.html"), "utf8");
  assert.ok(onboarding.indexOf('id="pricing-slot"') < onboarding.indexOf('id="onboarding"'));
  assert.match(onboarding, /Your details/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /action="\/intake\/"/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /href="#hero-audit"/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /AI social media marketing built to win more customers\./);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Generate Free Executive Report \(PDF\)/);
  const homeHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const heroHtml = homeHtml.slice(homeHtml.indexOf('id="executive-report"'), homeHtml.indexOf('id="niches"'));
  assert.doesNotMatch(heroHtml, /LIVE NICHE PREVIEW|cf-preview/);
  assert.match(homeHtml.slice(homeHtml.indexOf('id="niches"')), /LIVE NICHE PREVIEW/);
  assert.match(homeHtml, /value="https:\/\/"/);
  assert.match(homeHtml, /I have a website/);
  assert.match(homeHtml, /No website yet/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Next niche/);
  assert.match(fs.readFileSync(path.join(root, "home.js"), "utf8"), /\/api\/inquiries/);
  assert.match(fs.readFileSync(path.join(root, "checklist/checklist.js"), "utf8"), /smart-setup|Generate My Plan/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Explore all 58 industries/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /HOW IT WORKS/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Enter your website or business/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Generate free report/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Describe your business/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Start with your trade|Start with a free audit/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /Growth Plan/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /href="\/dashboard">Sign In/);
  assert.match(fs.readFileSync(path.join(root, "pricing/index.html"), "utf8"), /AI Reply Assistant/);
  assert.match(fs.readFileSync(path.join(root, "robots.txt"), "utf8"), /Allow: \/pricing\//);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /No Website Yet/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "index.html"), "utf8"), /BUILT FOR US LOCAL BUSINESSES/i);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "index.html"), "utf8"), /campaign-pills/);
  assert.match(fs.readFileSync(path.join(root, "find-your-business/index.html"), "utf8"), /playbooks\.json/);
  assert.match(fs.readFileSync(path.join(root, "intake/intake.js"), "utf8"), /playbooks\.json/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /href="\/imprint"/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /href="\/privacy"/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /href="\/terms"/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /href="\/faq\/"/);
  assert.match(fs.readFileSync(path.join(root, "index.html"), "utf8"), /aria-label="CariFive"/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, "index.html"), "utf8"), /CARI FIVE/);
  const headerFiles = [];
  function collect(dir) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && entry.name.charAt(0) !== ".") collect(full);
      else if (entry.name.endsWith(".html")) headerFiles.push(full);
    });
  }
  collect(root);
  headerFiles.forEach(function (file) {
    const html = fs.readFileSync(file, "utf8");
    if (html.indexOf('class="brand"') === -1) return;
    assert.match(html, /aria-label="CariFive"/, file);
    assert.doesNotMatch(html, /CARI FIVE/, file);
    assert.doesNotMatch(html, /CARI<span>FIVE<\/span>/, file);
    assert.doesNotMatch(html, />CARIFIVE</, file);
  });
  const faqHtml = fs.readFileSync(path.join(root, "faq/index.html"), "utf8");
  assert.match(faqHtml, /<details>/);
  assert.equal((faqHtml.match(/<details>/g) || []).length, 10);
  assert.match(faqHtml, /\$179/);
  assert.match(faqHtml, /\$1,611/);
  assert.match(faqHtml, /\$299–\$499/);
  assert.doesNotMatch(faqHtml, /mailto:/i);
  assert.match(fs.readFileSync(path.join(root, "robots.txt"), "utf8"), /Allow: \/faq\//);
  assert.match(fs.readFileSync(path.join(root, "sitemap.xml"), "utf8"), /https:\/\/carifive.de\/faq\//);
  assert.match(fs.readFileSync(path.join(root, "intake/index.html"), "utf8"), /no website/i);
  const product = [
    "journey/engine.js",
    "index.html",
    "intake/index.html",
    "audit/index.html",
    "checklist/index.html",
    "consulting-brief/index.html",
    "onboarding/index.html",
    "kit/index.html",
    "find-your-business/index.html"
  ];
  product.forEach(function (file) {
    assert.equal(/\b(HOLD|REFACTOR|NOT READY)\b/.test(fs.readFileSync(path.join(root, file), "utf8")), false, file);
  });
});

test("release validation includes the journey", function () {
  const result = spawnSync("python3", [path.join(root, ".github/scripts/deploy-carifive.py"), "validate"], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /58 catalogue entries/);
});

function pdfPages(file) {
  const data = fs.readFileSync(file);
  const matches = data.toString("latin1").match(/\/Type\s*\/Page(?!s)/g);
  return matches ? matches.length : 0;
}

test("legacy printable reports retain measured pagination", { timeout: 90000 }, function (t) {
  const chrome=["/usr/bin/google-chrome","/usr/bin/chromium"].find(file=>fs.existsSync(file)&&spawnSync(file,["--version"],{encoding:"utf8"}).status===0);
  if(!chrome){t.skip("Full Chrome executable is not installed; executive layout tested separately");return;}
  const audit = auditFor({ url: "https://leipzig-heizung.de" });
  const css = fs.readFileSync(path.join(root, "journey/document.css"), "utf8");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-audit-"));
  function printDocument(doc, name) {
    const htmlPath = path.join(dir, name + ".html");
    const pdfPath = path.join(dir, name + ".pdf");
    const html = "<!doctype html><html><head><meta charset=\"utf-8\"><style>" + css + "</style></head><body>" + CariFive.documentHtml(doc) + "</body></html>";
    fs.writeFileSync(htmlPath, html);
    spawnSync("timeout", [
      "25", chrome, "--headless", "--disable-gpu", "--no-sandbox",
      "--user-data-dir=" + path.join(dir, name + "-profile"),
      "--no-pdf-header-footer", "--print-to-pdf=" + pdfPath, htmlPath
    ], { encoding: "utf8" });
    assert.equal(fs.existsSync(pdfPath), true, name + " pdf missing");
    return pdfPages(pdfPath);
  }
  const summaryPages = printDocument(audit.summary, "summary");
  const detailedPages = printDocument(audit.detailed, "detailed");
  assert.ok(summaryPages >= 1, "summary pdf pages " + summaryPages);
  assert.ok(detailedPages >= summaryPages, "detailed pdf pages " + detailedPages);
  assert.equal(summaryPages, audit.pageCount.summary);
  assert.equal(detailedPages, audit.pageCount.detailed);
});

test("no website route preserves owner city and follow-up without inventing competitor evidence", function () {
  const audit = auditFor({ noWebsite: true, addonSlug: "hvac", city: "Cologne, Germany" });
  const publicAudit = CariFive.clientAudit(audit);
  assert.equal(publicAudit.ownerCity, "Cologne, Germany");
  assert.equal(publicAudit.checklist.fields.find(f => f.id === "geography").value, "Cologne, Germany");
  const html = require("../journey/marketing.js").sampleHtml(publicAudit);
  assert.match(html, /Cologne, Germany/);
  assert.match(html, /Independent competitor research is not included/);
  assert.equal((html.match(/class="draft"/g)||[]).length, 3);
  const result = CariFive.submitChecklist(audit, {goals:"Win more customers", geography:"Cologne, Germany", followUp:"Email after quotes"}, "form");
  assert.equal(result.submission.answers.followUp, "Email after quotes");
  const plan = CariFive.briefFromSubmission(audit,result.submission).brief;
  assert.ok(plan.how.some(item => item.includes("Email after quotes")));
});
