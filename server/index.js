"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { openStore } = require("./store");
const { fetchPublic } = require("./fetch");
const { readPage, factsFromPages, sameOriginLinks, sitemapUrls } = require("./read-page");
const { createCheckoutSession, verifyWebhook, stripeReady } = require("./stripe");
const { maybeEnrich, writeAuditDocuments } = require("./carifive-llm");
const byot = require("./byot");
const Managed = require("./managed-audit");
const net = require("node:net");
const libre = require("./librechat");
const CariFive = require("../journey/engine.js");
const Marketing = require("../journey/marketing.js");
const { createAccountFlow } = require("./accounts");
const { createHomepageReportFlow } = require("./homepage-report");
const { createDashboardFlow } = require("./dashboard");
const { sendAdminAlert } = require("./admin-alert");

const root = path.join(__dirname, "..");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "catalogue.json"), "utf8"));
const pricing = JSON.parse(fs.readFileSync(path.join(root, "pricing.json"), "utf8"));
const playbookBook = JSON.parse(fs.readFileSync(path.join(root, "data", "playbooks.json"), "utf8"));

function auditCatalogue() {
  const copy = { entries: catalogue.entries.slice() };
  (playbookBook.playbooks || []).forEach(function (playbook) {
    if (playbook.catalogueSlug) return;
    copy.entries.push({
      industry: playbook.category,
      family: playbook.category,
      addon: playbook.name,
      url: "/playbooks/" + playbook.slug + "/"
    });
  });
  return copy;
}

function resolveBusinessType(value) {
  const slug = String(value || "").trim();
  if (!slug) return "";
  const playbook = (playbookBook.playbooks || []).find(function (item) {
    return item.slug === slug || item.catalogueSlug === slug;
  });
  if (!playbook) return slug;
  return playbook.catalogueSlug || playbook.slug;
}

function fetchOptions() {
  return {
    allowLoopback: process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK === "1",
    timeoutMs: Number(process.env.AUDIT_FETCH_TIMEOUT_MS || 8000),
    maxBytes: Number(process.env.AUDIT_FETCH_MAX_BYTES || 800000)
  };
}

function isPrivatePath(pathname) {
  return /^\/(admin|app|dashboard|api)(\/|$)/.test(pathname);
}

function send(res, status, body, type, extra) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  const headers = {
    "content-type": type || (Buffer.isBuffer(body) || typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8"),
    "content-length": payload.length,
    "cache-control": "no-store"
  };
  if (res.carifivePrivate) headers["x-robots-tag"] = "noindex, nofollow, noarchive";
  if (extra) Object.assign(headers, extra);
  res.writeHead(status, headers);
  res.end(payload);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, Buffer.alloc(a.length));
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function adminConfigured() {
  return !!process.env.CARIFIVE_ADMIN_PASSWORD;
}

function adminAuthorized(req) {
  if (!adminConfigured()) return false;
  const header = String(req.headers.authorization || "");
  if (header.slice(0, 6) !== "Basic ") return false;
  let decoded = "";
  try { decoded = Buffer.from(header.slice(6), "base64").toString("utf8"); }
  catch (error) { return false; }
  const split = decoded.indexOf(":");
  if (split < 0) return false;
  const user = decoded.slice(0, split);
  const password = decoded.slice(split + 1);
  const expectedUser = process.env.CARIFIVE_ADMIN_USER || "admin";
  return safeEqual(user, expectedUser) && safeEqual(password, process.env.CARIFIVE_ADMIN_PASSWORD);
}

function requireAdmin(req, res) {
  if (!adminConfigured()) {
    send(res, 503, { error: "admin-unconfigured", message: "Admin access is not configured." });
    return false;
  }
  if (!adminAuthorized(req)) {
    send(res, 401, "Authentication required", "text/plain; charset=utf-8", {
      "www-authenticate": 'Basic realm="CariFive admin"'
    });
    return false;
  }
  return true;
}

function clip(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function requestHost(req) {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "carifive.de").split(",")[0].trim();
  return /^[A-Za-z0-9.-]+(?::\d+)?$/.test(host) ? host : "carifive.de";
}

function saveInquiry(store, body, source) {
  const website = clip(body.website || body.url, 300);
  const businessName = clip(body.businessName, 120);
  const contactName = clip(body.contactName, 120);
  const email = clip(body.email, 180).toLowerCase();
  const phone = clip(body.phone, 40);
  const niche = clip(body.niche || body.businessType, 80);
  const city = clip(body.city, 120);
  const notes = clip(body.notes, 1000);
  if (!website && !(niche && city) && !email && !phone) {
    return { error: "missing-contact", message: "Enter a website, or a trade and city, plus a way to reach you." };
  }
  if (email && !looksLikeEmail(email)) {
    return { error: "bad-email", message: "Enter a valid email address." };
  }
  const id = newId("inq_");
  const record = {
    id: id,
    createdAt: new Date().toISOString(),
    source: clip(source || body.source, 40) || "intake",
    website: website,
    businessName: businessName,
    contactName: contactName,
    email: email,
    phone: phone,
    niche: niche,
    city: city,
    notes: notes,
    status: "new"
  };
  store.save("inquiry", id, record);
  return { record: record };
}

function readBody(req, limit) {
  return new Promise(function (resolve, reject) {
    const chunks = [];
    let total = 0;
    req.on("data", function (chunk) {
      total += chunk.length;
      if (total > limit) {
        reject(Object.assign(new Error("too-large"), { code: "too-large" }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", function () { resolve(Buffer.concat(chunks)); });
    req.on("error", reject);
  });
}

function newId(prefix) {
  return prefix + crypto.randomBytes(16).toString("hex");
}

async function openSite(url) {
  const first = await fetchPublic(url, fetchOptions());
  const page = readPage(first.html, first.url);
  const pages = [page];
  const wanted = [];
  function want(href) {
    if (!href || wanted.indexOf(href) !== -1) return;
    if (pages.some(function (item) { return item.url === href; })) return;
    wanted.push(href);
  }
  sameOriginLinks(page, 8).forEach(want);
  try {
    const sitemap = await fetchPublic(new URL("/sitemap.xml", first.url).toString(), fetchOptions());
    const indexLocs = [];
    String(sitemap.html || "").replace(/<sitemap>\s*<loc>\s*([^<]+)\s*<\/loc>/gi, function (_, loc) {
      indexLocs.push(loc.trim());
      return "";
    });
    if (indexLocs.length) {
      for (let i = 0; i < indexLocs.length && wanted.length < 23; i += 1) {
        if (!/\.xml$/i.test(indexLocs[i])) continue;
        try {
          const child = await fetchPublic(indexLocs[i], fetchOptions());
          sitemapUrls(child.html, first.url, 24).forEach(want);
        } catch (error) { /* the homepage links still stand */ }
      }
    } else {
      sitemapUrls(sitemap.html, first.url, 24).forEach(want);
    }
  } catch (error) { /* a site without a sitemap is still read from its links */ }
  (page.links || []).forEach(function (href) {
    let next;
    try { next = new URL(href, first.url); } catch (error) { return; }
    const host = new URL(first.url).hostname.replace(/^www\./, "");
    if (next.hostname.replace(/^www\./, "") !== host) return;
    if (next.pathname === "/" || next.pathname === new URL(first.url).pathname) return;
    if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|css|js)(\?|$)/i.test(next.pathname)) return;
    next.hash = "";
    next.search = "";
    want(next.toString());
  });
  const extras = wanted.slice(0, 23);
  for (let i = 0; i < extras.length; i += 6) {
    const batch = extras.slice(i, i + 6);
    const opened = await Promise.all(batch.map(function (href) {
      return fetchPublic(href, fetchOptions()).then(function (next) {
        return readPage(next.html, next.url);
      }).catch(function () { return null; });
    }));
    opened.forEach(function (item) {
      if (item && pages.length < 24 && pages.every(function (pageItem) { return pageItem.url !== item.url; })) pages.push(item);
    });
  }
  return {
    pages: pages.map(function (item) {
      return {
        url: item.url,
        title: item.title || "Public page",
        description: item.description || "",
        ogTitle: item.ogTitle || "",
        ogDescription: item.ogDescription || "",
        ogType: item.ogType || "",
        lang: item.lang || "",
        headings: item.headings || [],
        paragraphs: item.paragraphs || [],
        points: item.points || [],
        sentences: item.sentences || [],
        links: item.links || [],
        linkText: item.linkText || [],
        nav: item.nav || "",
        schema: item.schema || "",
        https: !!item.https,
        viewport: !!item.viewport,
        canonical: item.canonical || "",
        email: item.email || "",
        phone: item.phone || "",
        address: item.address || "",
        social: item.social || [],
        ctas: item.ctas || [],
        forms: item.forms || 0,
        imprint: !!item.imprint,
        privacy: !!item.privacy,
        contactPage: !!item.contactPage,
        aboutPage: !!item.aboutPage
      };
    }),
    facts: factsFromPages(pages),
    competitors: []
  };
}

async function createAudit(store, body, options={}) {
  if (!options.checklistOnly && Managed.enabled()) {
    const result=await createManagedAudit(store,body,options);
    if(result.managedSnapshot){const cached=Managed.cached(store,Managed.cacheKey(body));return cached?saveManagedRecord(store,structuredClone(cached.audit),false):{status:503,body:{error:"audit-not-ready"}};}
    return result;
  }
  const noWebsite = !!body.noWebsite;
  let retrieved = null;
  let fetchError = "";
  if (!noWebsite && body.url) {
    try { retrieved = await openSite(body.url); }
    catch (error) { fetchError = error.code || "unreachable"; }
  }
  const result = CariFive.createAudit({
    catalogue: auditCatalogue(),
    url: noWebsite ? "" : body.url,
    noWebsite: noWebsite,
    addonSlug: body.businessType || body.addonSlug || "",
    city: noWebsite && typeof body.city === "string" ? body.city.trim().slice(0, 120) : "",
    retrieved: retrieved
  });
  if (result.error) return { status: 400, body: result };
  const id = newId("audit_");
  const record = {
    id: id,
    fetchError: fetchError,
    audit: result.audit,
    checklist: null,
    brief: null,
    onboarding: null
  };
  const written = options.checklistOnly ? null : await writeAuditDocuments(result.audit);
  if (written) {
    result.audit.summary = Object.assign({}, result.audit.summary, written.summary, { kind: "summary" });
    result.audit.detailed = Object.assign({}, result.audit.detailed, written.detailed, { kind: "detailed" });
    const summaryMeasure = CariFive.measure(result.audit.summary);
    const detailedMeasure = CariFive.measure(result.audit.detailed);
    result.audit.summary.words = summaryMeasure.words;
    result.audit.summary.pages = summaryMeasure.pages;
    result.audit.detailed.words = detailedMeasure.words;
    result.audit.detailed.pages = detailedMeasure.pages;
    result.audit.pageCount = { summary: summaryMeasure.pages, detailed: detailedMeasure.pages };
  }
  record.houseSynthesis = options.checklistOnly?"checklist-only":written?"written":await maybeEnrich("audit", CariFive.auditPlainText(result.audit));
  store.save("audit", id, record);
  store.save("audit-alias", result.audit.id, { serverId: id });
  return { status: 201, body: { id: id, fetchError: fetchError, audit: CariFive.clientAudit(result.audit), houseSynthesis: record.houseSynthesis } };
}

async function createManagedAudit(store, body, options) {
  const noWebsite=!!body.noWebsite;
  if(noWebsite&&(!body.city||!body.businessType&&!body.addonSlug))return {status:400,body:{error:"niche-and-city-required"}};
  let key;
  try{key=Managed.cacheKey(body);}catch(_){return {status:400,body:{error:"bad-url"}};}
  const prior=Managed.cached(store,key);
  if(prior) return saveManagedRecord(store,structuredClone(prior.audit),true);
  try {
    const target=noWebsite?"":Managed.normalizeUrl(body.url);
    const retrieved=noWebsite?null:await (options.openSite||openSite)(target);
    const input={catalogue:auditCatalogue(),skipDocuments:true,url:target,noWebsite,addonSlug:body.businessType||body.addonSlug||"",city:noWebsite?String(body.city).trim().slice(0,120):"",retrieved};
    const built=CariFive.createAudit(input);
    if(built.error)return {status:400,body:built};
    const managed=await Managed.generate({body,retrieved,audit:built.audit,catalogue,transport:options.auditTransport,fetchCompetitor:options.fetchCompetitor,onUsage:usage=>store.save("managed-audit-usage",newId("usage_"),{at:new Date().toISOString(),...usage},key)});
    // Rebuild the niche-specific checklist using the evidence-led model's classification.
    const focused=CariFive.createAudit({...input,verifiedNicheSlug:managed.profile.nicheSlug,verifiedBusinessType:managed.profile.businessType,verifiedArchetype:managed.profile.archetype});
    if(focused.error)throw new Error("niche-rebuild");
    const audit=focused.audit;
    audit.summary=managed.summary;audit.detailed=managed.detailed;
    audit.pageCount={summary:managed.summary.pages,detailed:managed.detailed.pages};
    audit.managed={version:managed.version,status:"complete",generatedAt:managed.generatedAt,profile:managed.profile,strategy:managed.strategy,samples:managed.samples,competitors:managed.competitors,issues:managed.issues,sources:managed.sources,reviewed:managed.reviewed};
    audit.prefillName=managed.profile.name||audit.prefillName;
    audit.geography={...audit.geography,label:managed.profile.location||"",status:managed.profile.location?"SUPPORTED":"BLOCKED",note:managed.profile.location?"Area established by public evidence or supplied by the owner.":"Service geography is not established by the reviewed evidence."};
    audit.corrections=CariFive.checklistFromAudit({...audit,corrections:null}).corrections;
    // Only public evidence and model output are cached; never cache a private customer record.
    store.save("managed-public-audit",key,{generatedAt:managed.generatedAt,audit,usage:managed.usage});

    return {status:201,body:{audit:CariFive.clientAudit(audit)},managedSnapshot:true};
  } catch(error) {
    // Fail closed rather than selling a shallow or invented audit.
    return {status:503,body:{error:"audit-not-ready",reason:error.code||"quality-check-unavailable",message:"We could not establish enough reliable evidence for the full audit. Please try again later or continue with the business checklist."}};
  }
}
function saveManagedRecord(store,audit,cacheHit) {
  const id=newId("audit_");
  // Randomize both IDs to avoid deterministic alias collisions between customers.
  audit.id=newId("A-");
  const record={id,fetchError:"",audit,checklist:null,brief:null,onboarding:null,houseSynthesis:"managed",cacheHit};
  store.save("audit",id,record);store.save("audit-alias",audit.id,{serverId:id});
  return {status:201,body:{id,fetchError:"",audit:CariFive.clientAudit(audit),houseSynthesis:"managed",cacheHit}};
}
function auditIp(req) {
  const remote=req.socket.remoteAddress||"";
  // Only trust a header overwritten by our loopback Host Europe reverse proxy.
  const real=String(req.headers["x-real-ip"]||"");
  return process.env.CARIFIVE_TRUST_LOCAL_PROXY==="1" && ["127.0.0.1","::1","::ffff:127.0.0.1"].includes(remote)&&net.isIP(real)?real:remote;
}
function reserveAudit(store,req) {
  const day=new Date().toISOString().slice(0,10);
  const ip=crypto.createHash("sha256").update(day+"|"+auditIp(req)).digest("hex");
  const key=day+"-"+ip;
  const local=store.load("audit-budget",key)||{count:0};
  const global=store.load("audit-budget",day)||{count:0};
  const max=Math.min(100,Math.max(1,Number(process.env.CARIFIVE_DAILY_NEW_AUDITS)||20));
  if(local.count>=2||global.count>=max)return false;
  store.save("audit-budget",key,{count:local.count+1});
  store.save("audit-budget",day,{count:global.count+1});
  return true;
}
function publicRecord(record) {
  return {
    id: record.id,
    fetchError: record.fetchError || "",
    audit: CariFive.clientAudit(record.audit),
    checklist: record.checklist,
    brief: record.brief,
    onboarding: record.onboarding,
    kit: kitReady(record) ? record.kit || null : null,
    houseSynthesis: record.houseSynthesis || null,
    briefSynthesis: record.briefSynthesis || null
  };
}

function kitReady(record) {
  return !!(record && record.onboarding && (record.onboarding.paid === true && record.onboarding.paymentCollected === true || process.env.NODE_ENV === "test" && record.onboarding.mode === "demo"));
}

function contentType(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".txt": "text/plain; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".ico": "image/x-icon"
  })[ext] || "application/octet-stream";
}

function staticFile(urlPath) {
  const pathname = decodeURIComponent(urlPath.split("?")[0]);
  if (pathname.indexOf("\0") !== -1) return null;
  const blocked = ["/data/", "/server/", "/test/", "/.git", "/content/", "/deploy/"];
  if (blocked.some(function (prefix) { return pathname === prefix.slice(0, -1) || pathname.startsWith(prefix); })) return null;
  const relative = path.normalize(pathname).replace(/^[/\\]+/, "");
  if(relative.split(/[/\\]/).some(part=>part.startsWith(".")))return null;
  const file = path.resolve(root, relative);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  let target = file;
  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) target = path.join(target, "index.html");
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) return null;
  return target;
}

function parseMultipart(buffer, header) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(header || "");
  if (!match) return null;
  const boundary = "--" + (match[1] || match[2]);
  const parts = buffer.toString("binary").split(boundary).slice(1, -1);
  const files = [];
  parts.forEach(function (part) {
    const splitAt = part.indexOf("\r\n\r\n");
    if (splitAt === -1) return;
    const head = part.slice(0, splitAt);
    let data = part.slice(splitAt + 4);
    if (data.endsWith("\r\n")) data = data.slice(0, -2);
    const name = (/name="([^"]+)"/.exec(head) || [])[1] || "file";
    const filename = (/filename="([^"]*)"/.exec(head) || [])[1] || "checklist.json";
    files.push({ name: name, filename: filename, bytes: Buffer.from(data, "binary") });
  });
  return files;
}

function byotMessage(code) {
  return {
    "bad-provider": "Choose OpenAI, Anthropic, xAI, or another compatible service.",
    "bad-key": "Enter the key from your model provider.",
    "model-required": "Name the model you want to use.",
    "endpoint-required": "Enter the service address.",
    "blocked-address": "That service address cannot be used.",
    "blocked-host": "That service address cannot be used.",
    "bad-port": "That service address cannot be used.",
    "bad-protocol": "The service address must start with https.",
    "dns-failed": "We could not reach that service address."
  }[code] || "We could not save that key.";
}

function readJson(req, limit) {
  return readBody(req, limit).then(function (buffer) {
    const text = buffer.toString("utf8");
    if (!text) return {};
    try { return JSON.parse(text); }
    catch (error) {
      throw Object.assign(new Error("bad-request"), { code: "bad-request" });
    }
  });
}

function requestPublicBase(req) {
  if (process.env.CARIFIVE_PUBLIC_URL) return process.env.CARIFIVE_PUBLIC_URL.replace(/\/$/, "");
  const proto = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "127.0.0.1:" + (process.env.PORT || "8787");
  return proto + "://" + host;
}

async function readLibreUpload(req) {
  const type = req.headers["content-type"] || "";
  if (type.indexOf("multipart/form-data") === 0) {
    const parts = parseMultipart(await readBody(req, 250000), type) || [];
    const file = parts.find(function (part) { return part.filename && part.filename !== "checklist.json" || part.name === "file"; }) || parts[0];
    if (!file) return { error: "bad-file", message: "Attach the completed checklist." };
    if (file.bytes.length > 200000) return { error: "too-large", message: "That file is too large." };
    const raw = file.bytes.toString("utf8");
    let auditId = "";
    const field = parts.find(function (part) { return part.name === "auditId"; });
    if (field) auditId = field.bytes.toString("utf8").trim();
    try {
      const parsed = JSON.parse(raw);
      auditId = auditId || parsed.auditId || "";
      return { raw: raw, auditId: auditId };
    } catch (error) {
      return { error: "bad-file", message: "That file is not a completed checklist." };
    }
  }
  const body = await readJson(req, 200000);
  const raw = JSON.stringify(body.checklist || body);
  return { raw: raw, auditId: body.auditId || (body.checklist && body.checklist.auditId) || "" };
}

function libreReply(record, base, book) {
  const view = libre.replyText(record, base, book);
  return {
    auditId: record.id,
    brief: record.brief,
    text: view.text,
    links: view.links,
    pricing: view.price,
    onboardingUrl: base + "/onboarding/?id=" + encodeURIComponent(record.id)
  };
}

function createApp(options) {
  const store = (options && options.store) || openStore((options && options.dataDir) || process.env.DATA_DIR || path.join(root, "data"));
  const priceBook = (options && options.pricing) || pricing;
  const activeAudits=new Map();
  const auditOptions=options||{};
  const accountFlow=createAccountFlow({store,options:auditOptions,readJson,send});
  const homepageReports=createHomepageReportFlow({store,options:auditOptions,readJson,send});
  const dashboardFlow=createDashboardFlow({store,readJson,send,createAudit:function(storeArg,body){return createAudit(storeArg,body,auditOptions);},playbookBook,root});
  const server = http.createServer(async function (req, res) {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      res.carifivePrivate = isPrivatePath(url.pathname);
      if (await accountFlow.handle(req, res, url)) return;
      if (await homepageReports.handle(req, res, url)) return;
      if (await dashboardFlow.handle(req, res, url)) return;
      const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
      if (proto === "http") {
        res.writeHead(301, {
          location: "https://" + requestHost(req) + (req.url || "/"),
          "cache-control": "no-store"
        });
        res.end();
        return;
      }
      if ((url.pathname === "/imprint" || url.pathname === "/privacy" || url.pathname === "/terms" || url.pathname === "/faq" || url.pathname === "/admin" || url.pathname === "/signup" || url.pathname === "/verify" || url.pathname === "/pricing") && req.method === "GET") {
        res.writeHead(301, { location: url.pathname + "/" + url.search, "cache-control": "no-store" });
        res.end();
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/health") {
        send(res, 200, { ok: true, stripe: stripeReady() });
        return;
      }
      if (req.method === "GET" && (url.pathname === "/api/playbooks" || url.pathname === "/playbooks.json" || url.pathname === "/data/playbooks.json")) {
        send(res, 200, playbookBook, "application/json; charset=utf-8");
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/inquiries") {
        const body = await readJson(req, 20000);
        const saved = saveInquiry(store, body, body.source);
        if (saved.error) { send(res, 400, saved); return; }
        send(res, 201, { id: saved.record.id, ok: true });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/admin/inquiries") {
        if (!requireAdmin(req, res)) return;
        send(res, 200, { inquiries: store.listAll("inquiry") });
        return;
      }
      if ((url.pathname === "/admin/" || url.pathname === "/admin/index.html") && (req.method === "GET" || req.method === "HEAD")) {
        if (!requireAdmin(req, res)) return;
        const adminFile = path.join(root, "admin", "index.html");
        send(res, 200, fs.readFileSync(adminFile), "text/html; charset=utf-8");
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/audits") {
        const body = await readJson(req, 100000);
        body.businessType = resolveBusinessType(body.businessType || body.addonSlug || "");
        if(Managed.enabled() && body.checklistOnly===true && body.noWebsite===true) {
          const result=await createAudit(store,{noWebsite:true,businessType:body.businessType,city:body.city},{checklistOnly:true});
          send(res,result.status,result.body);return;
        }
        if(Managed.enabled()) {
          if(!Managed.configured() && !(process.env.NODE_ENV==="test"&&auditOptions.auditTransport)){send(res,503,{error:"audit-not-ready",message:"The full audit service is not yet available."});return;}
          let key;try{key=Managed.cacheKey(body);}catch(_){send(res,400,{error:"bad-url"});return;}
          if(body.noWebsite&&(!body.city||!body.businessType&&!body.addonSlug)){send(res,400,{error:"niche-and-city-required"});return;}
          const cached=Managed.cached(store,key);
          if(cached){const done=saveManagedRecord(store,structuredClone(cached.audit),true);send(res,done.status,done.body);return;}
          if(activeAudits.size>=2&&!activeAudits.has(key)){send(res,429,{error:"audit-busy",message:"The audit service is busy. Try again in a moment."});return;}
          if(!reserveAudit(store,req)){send(res,429,{error:"audit-limit",message:"Today's free audit limit has been reached. Try again tomorrow."});return;}
          const jobId=newId("job_");store.save("audit-job",jobId,{status:"running",startedAt:Date.now()});
          let work=activeAudits.get(key);
          const joined=!!work;
          if(!work) {
            work=createManagedAudit(store,body,auditOptions).finally(()=>activeAudits.delete(key));
            activeAudits.set(key,work);
          }
          work.then(done=>{
            if(done.status===201) {
              // Each simultaneous visitor has a separate record, even when sharing calculation.
              const snapshot=Managed.cached(store,key);
              done=snapshot?saveManagedRecord(store,structuredClone(snapshot.audit),joined):{status:503,body:{error:"audit-not-ready"}};
            }
            store.save("audit-job",jobId,{status:"finished",result:done});
          }).catch(()=>store.save("audit-job",jobId,{status:"finished",result:{status:503,body:{error:"audit-not-ready"}}}));
          send(res,202,{jobId,status:"running"});return;
        }
        const created = await createAudit(store, body);
        send(res, created.status, created.body);
        return;
      }
      const jobMatch=url.pathname.match(/^\/api\/audit-jobs\/(job_[a-f0-9]{32})$/);
      if(req.method==="GET"&&jobMatch) {
        const job=store.load("audit-job",jobMatch[1]);
        if(!job){send(res,404,{error:"not-found"});return;}
        if(job.status==="finished"){send(res,job.result.status,job.result.body);return;}
        if(Date.now()-job.startedAt>10*60*1000){send(res,503,{error:"audit-not-ready",message:"The audit timed out. Please try later."});return;}
        send(res,202,{status:"running"});return;
      }
      const auditPdf=url.pathname.match(/^\/api\/audits\/(audit_[a-f0-9]{16,32})\/documents\/(summary|detailed)\.pdf$/);
      if(req.method==="GET"&&auditPdf){
        const record=store.load("audit",auditPdf[1]);
        if(!record||!record.audit.managed){send(res,404,{error:"not-found"});return;}
        const pdf=libre.renderFile(record,auditPdf[2],"pdf");
        if(pdf.status!==200){send(res,503,{error:"pdf-not-ready",message:"Use the printable report instead."});return;}
        res.writeHead(200,{"content-type":"application/pdf","content-disposition":"attachment; filename="+auditPdf[2]+".pdf","cache-control":"private, no-store"});
        res.end(pdf.body);return;
      }
      const auditMatch = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)$/);
      if (req.method === "GET" && auditMatch) {
        const record = store.load("audit", auditMatch[1]);
        if (!record) { send(res, 404, { error: "not-found" }); return; }
        send(res, 200, publicRecord(record));
        return;
      }
      const checklistMatch = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)\/checklist$/);
      if (req.method === "POST" && checklistMatch) {
        const record = store.load("audit", checklistMatch[1]);
        if (!record) { send(res, 404, { error: "not-found" }); return; }
        const type = req.headers["content-type"] || "";
        let submission;
        if (type.indexOf("multipart/form-data") === 0) {
          const files = parseMultipart(await readBody(req, 250000), type) || [];
          const file = files[0];
          if (!file) { send(res, 400, { error: "bad-file" }); return; }
          const uploadId = newId("file_");
          store.saveUpload(uploadId, record.id, file.filename, file.bytes);
          submission = CariFive.parseChecklistUpload(file.bytes.toString("utf8"), record.audit);
          if (!submission.error) submission.submission.uploadId = uploadId;
        } else {
          const body = await readJson(req, 200000);
          submission = body.setup ? CariFive.submitSmartSetup(record.audit,body.setup) : body.kind === "carifive-checklist"
            ? CariFive.parseChecklistUpload(JSON.stringify(body), record.audit)
            : CariFive.submitChecklist(record.audit, body.answers || body, "form");
        }
        if (submission.error) { send(res, 400, submission); return; }
        record.checklist = submission.submission;
        if(record.audit.managed) {
          const a=record.checklist.answers;
          record.brandProfile={version:(record.brandProfile?.version||0)+1,confirmedAt:new Date().toISOString(),name:a.businessName,niche:record.audit.niche.slug,geography:a.geography,goals:a.goals,constraints:a.constraints,followUp:a.followUp,brandTone:a.brandTone||"",channels:a.channels||[],smartSetup:a.smartSetup||null,archetype:record.audit.managed.profile.archetype,corrections:a.corrections,publicFacts:record.audit.managed.profile.serviceEvidence};
        }
        record.brief = null;
        store.save("audit", record.id, record);
        send(res, 200, { checklist: record.checklist });
        return;
      }
      const briefMatch = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)\/brief$/);
      if (req.method === "POST" && briefMatch) {
        const record = store.load("audit", briefMatch[1]);
        if (!record) { send(res, 404, { error: "not-found" }); return; }
        const built = CariFive.briefFromSubmission(record.audit, record.checklist);
        if (built.error) { send(res, 400, built); return; }
        record.brief = built.brief;
        record.briefSynthesis = await maybeEnrich("brief", built.brief.goals + "\n" + (built.brief.how || []).join("\n") + "\n" + built.brief.supports.join("\n") + "\n" + built.brief.challenges.join("\n"));
        store.save("audit", record.id, record);
        store.save("brief", record.id, built.brief, record.id);
        send(res, 200, { brief: built.brief });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/checkout") {
        const paidGate=accountFlow.requireVerifiedSession(req,res);
        if(paidGate.blocked)return;
        if(Managed.enabled()&&process.env.NODE_ENV!=="test"&&process.env.CARIFIVE_MANAGED_PAID_READY!=="1") {
          send(res,503,{error:"paid-service-not-ready"});return;
        }
        const body = await readJson(req, 50000);
        const record = store.load("audit", body.auditId || "");
        if (!record || !record.brief) { send(res, 400, { error: "brief-required" }); return; }
        const quote = CariFive.billingQuote(priceBook, body.plan, body.locations, record.audit.niche.slug);
        if (quote.error) { send(res, 400, quote); return; }
        if (record.onboarding?.paid) { send(res, 409, { error: "already-subscribed" }); return; }
        if (process.env.NODE_ENV !== "test" && (!record.onboarding || record.onboarding.plan !== quote.plan || record.onboarding.locations !== quote.locations)) {
          send(res,400,{error:"confirm-order-first"});return;
        }
        const previous = store.load("checkout-attempt", record.id);
        if (previous?.session?.mode === "stripe" && (!previous.session.expiresAt || previous.session.expiresAt*1000 > Date.now())) {
          if (previous.quote.plan !== quote.plan || previous.quote.locations !== quote.locations) {
            send(res,409,{error:"checkout-open"});return;
          }
          send(res,200,previous.session);return;
        }
        // A pending attempt gets the same idempotency key on retry. No second subscription.
        if (previous && !previous.session && (previous.quote.plan !== quote.plan || previous.quote.locations !== quote.locations)) {send(res,409,{error:"checkout-pending"});return;}
        const attempt = previous && !previous.session ? previous : {id:newId("cf_checkout_"),quote,integrationIdentifier:"carifive-"+Array.from(crypto.randomBytes(8), b=>String.fromCharCode(97+b%26)).join("")};
        store.save("checkout-attempt",record.id,attempt);
        const origin = process.env.CARIFIVE_PUBLIC_URL ? requestPublicBase(req) : process.env.NODE_ENV === "test" ? "http://127.0.0.1:"+req.socket.localPort : "https://carifive.de";
        let session;
        try {
          session = await createCheckoutSession({
            quote, team:priceBook.team, attemptId:attempt.id,integrationIdentifier:attempt.integrationIdentifier,
            slug: record.audit.niche.slug,
            auditId: record.id,
            email: record.onboarding?.email || (process.env.NODE_ENV === "test" ? body.email || "" : ""),
            successUrl: origin + "/onboarding/?audit=" + encodeURIComponent(record.id),
            cancelUrl: origin + "/onboarding/?audit=" + encodeURIComponent(record.id) + "&cancelled=1"
          }, options?.stripeTransport);
        } catch (error) {
          send(res,503,{error:"billing-unavailable"});return;
        }
        if (session.id) store.save("checkout", session.id, {id:session.id,auditId:record.id,quote,attempt:attempt.id,mode:session.mode}, record.id);
        store.save("checkout-attempt",record.id,{...attempt,session});
        send(res, 200, session);
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/stripe/webhook") {
        const raw = await readBody(req, 200000);
        const checked = verifyWebhook(raw.toString("utf8"), req.headers["stripe-signature"]);
        if (!checked.ok) { send(res, 400, { error: checked.reason }); return; }
        const event = checked.event;
        if (!event.id || !Number.isFinite(event.created) || typeof event.livemode !== "boolean") {send(res,400,{error:"invalid-event"});return;}
        if (event.livemode !== String(process.env.STRIPE_SECRET_KEY||"").includes("_live_")) {send(res,400,{error:"mode-mismatch"});return;}
        if (store.load("webhook",event.id)) {send(res,200,{received:true,duplicate:true});return;}
        const obj=event.data?.object || {};
        if (["checkout.session.completed","checkout.session.async_payment_succeeded"].includes(event.type)) {
          const session=store.load("checkout",obj.id);
          const record=session && store.load("audit",session.auditId);
          if (record && session.mode==="stripe" && obj.metadata?.auditId===session.auditId && obj.metadata?.attempt===session.attempt && obj.metadata?.plan===session.quote.plan && obj.metadata?.locations===String(session.quote.locations) && obj.mode==="subscription" && obj.payment_status==="paid" && obj.currency==="eur" && obj.amount_subtotal===session.quote.amount*100 && typeof obj.subscription==="string") {
            if (!record.onboarding?.stripeSubscription) {
              record.onboarding={...record.onboarding,plan:session.quote.plan,locations:session.quote.locations,amount:session.quote.amount,interval:session.quote.interval,paid:true,paymentCollected:true,mode:"stripe",paymentStatus:"paid",stripeSession:obj.id,stripeSubscription:obj.subscription,lastBillingEventAt:event.created};
              store.save("audit",record.id,record);
              store.save("onboarding",record.id,record.onboarding,record.id);
              store.save("subscription",obj.subscription,{auditId:record.id},record.id);
              sendAdminAlert({
                eventType:"Paid Checkout",
                userName:record.onboarding.contact,
                userEmail:record.onboarding.email,
                websiteOrDescription:record.audit?.url||record.onboarding.business,
                actionTaken:"Payment confirmed for "+(record.onboarding.plan||"plan")
              }, auditOptions.mailTransport);
            }
          }
        } else if (["invoice.paid","invoice.payment_failed","customer.subscription.deleted","customer.subscription.paused","customer.subscription.updated"].includes(event.type)) {
          const subId=event.type.startsWith("customer.subscription.") ? obj.id : obj.parent?.subscription_details?.subscription || obj.subscription;
          const linked=typeof subId==="string" && store.load("subscription",subId);
          const record=linked && store.load("audit",linked.auditId);
          if (record?.onboarding?.stripeSubscription===subId && event.created >= (record.onboarding.lastBillingEventAt||0)) {
            const ending=event.type==="customer.subscription.deleted" || event.type==="customer.subscription.paused" || (event.type==="customer.subscription.updated" && ["canceled","unpaid","incomplete_expired","paused"].includes(obj.status));
            const failure=event.type==="invoice.payment_failed";
            const renewal=event.type==="invoice.paid" && obj.status==="paid" && obj.currency==="eur" && obj.amount_paid>0 && obj.billing_reason==="subscription_cycle";
            if (ending || failure || renewal) {
              if (record.onboarding.paymentStatus!=="ended" || ending) {
                record.onboarding={...record.onboarding,paid:renewal&&!ending&&!failure,paymentCollected:renewal&&!ending&&!failure,paymentStatus:ending?"ended":failure?"payment-failed":"paid",lastBillingEventAt:event.created};
                store.save("audit",record.id,record);
                store.save("onboarding",record.id,record.onboarding,record.id);
              }
            }
          }
        }
        // Store only safe event metadata, not payment or contact records.
        store.save("webhook",event.id,{id:event.id,type:event.type,created:event.created});
        send(res, 200, { received: true });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/onboarding") {
        const paidGate=accountFlow.requireVerifiedSession(req,res);
        if(paidGate.blocked)return;
        const body = await readJson(req, 50000);
        const record = store.load("audit", body.auditId || "");
        if (!record || !record.brief) { send(res, 400, { error: "brief-required" }); return; }
        if (record.onboarding?.paid || record.onboarding?.stripeSubscription) {send(res,409,{error:"already-subscribed"});return;}
        const quote=CariFive.billingQuote(priceBook,body.plan,body.locations,record.audit.niche.slug);
        if (quote.error) {send(res,400,quote);return;}
        const contact=String(body.contact||"").trim().slice(0,120), email=String(body.email||"").trim().slice(0,160), business=String(body.business||"").trim().slice(0,160);
        if (!contact || !business || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {send(res,400,{error:"details-required"});return;}
        record.onboarding={
          contact,email,business,niche:record.audit.niche.addon,
          plan:quote.plan,locations:quote.locations,seats:quote.seats||0,extraLocations:quote.extraLocations||0,
          amount:quote.amount??null,interval:quote.interval||null,currency:"EUR",
          modelAccess:priceBook.modelAccess,tokensIncluded:false,cancel:priceBook.default.annual.cancel,
          paymentCollected:false,paid:false,mode:process.env.NODE_ENV==="test"?"demo":"pending",
          paymentStatus:quote.quoteOnly || quote.plan==="team" && process.env.CARIFIVE_TEAM_READY!=="1"?"quote-required":"pending"
        };
        store.save("audit", record.id, record);
        store.save("onboarding", record.id, record.onboarding, record.id);
        send(res, 200, { onboarding: record.onboarding });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/config") {
        send(res, 200, { libreChatUrl: libre.libreChatUrl(), publicUrl: requestPublicBase(req), billingReady:stripeReady() && (!Managed.enabled()||process.env.CARIFIVE_MANAGED_PAID_READY==="1"), teamCheckoutReady:stripeReady() && (!Managed.enabled()||process.env.CARIFIVE_MANAGED_PAID_READY==="1") && process.env.CARIFIVE_TEAM_READY==="1" });
        return;
      }
      if(Managed.enabled()&&(url.pathname.startsWith("/api/librechat/")||url.pathname.startsWith("/api/byot"))) {send(res,410,{error:"structured-workflow-only"});return;}
      if (req.method === "GET" && (url.pathname === "/api/librechat/v1/models" || url.pathname === "/api/librechat/openapi.json")) {
        const auth = libre.authorize(req.headers.authorization);
        if (!auth.ok) { send(res, auth.reason === "not-configured" ? 503 : 401, { error: { message: auth.reason === "not-configured" ? "The conversation bridge is not configured." : "The conversation sign-in was not accepted.", type: "auth" } }); return; }
        if (url.pathname.indexOf("openapi") !== -1) { send(res, 200, libre.openapi(requestPublicBase(req))); return; }
        send(res, 200, { object: "list", data: [{ id: "carifive", object: "model", owned_by: "carifive" }] });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/librechat/v1/chat/completions") {
        const auth = libre.authorize(req.headers.authorization);
        if (!auth.ok) { send(res, auth.reason === "not-configured" ? 503 : 401, { error: { message: "The conversation sign-in was not accepted.", type: "auth" } }); return; }
        const body = await readJson(req, 500000);
        const text = await libre.complete({
          store: store,
          catalogue: catalogue,
          pricing: priceBook,
          publicBase: requestPublicBase(req),
          runAudit: function (input) { return createAudit(store, input); }
        }, body, req.headers);
        if (body.stream) {
          await writeLibreSse(res, text);
          return;
        }
        send(res, 200, libre.completionBody(text, "chatcmpl-" + crypto.randomBytes(4).toString("hex")));
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/librechat/files/upload") {
        const auth = libre.authorize(req.headers.authorization);
        if (!auth.ok) { send(res, 401, { error: { message: "The conversation sign-in was not accepted.", type: "auth" } }); return; }
        const uploaded = await readLibreUpload(req);
        if (uploaded.error) { send(res, 400, { error: uploaded.error, message: uploaded.message }); return; }
        let record = store.load("audit", uploaded.auditId);
        if (!record) {
          const alias = store.load("audit-alias", uploaded.auditId);
          if (alias) record = store.load("audit", alias.serverId);
        }
        if (!record) { send(res, 404, { message: "We could not find that reading." }); return; }
        const parsed = CariFive.parseChecklistUpload(uploaded.raw, record.audit);
        if (parsed.error) { send(res, 400, { error: parsed.error, message: parsed.error === "goals-required" ? "Add what you want this year." : parsed.error === "wrong-audit" ? "That file belongs to a different reading." : "That file is not a completed checklist." }); return; }
        record.checklist = parsed.submission;
        const built = CariFive.briefFromSubmission(record.audit, record.checklist);
        if (built.error) { send(res, 400, { error: built.error, message: "The checklist needs a goal in your own words." }); return; }
        record.brief = built.brief;
        store.save("audit", record.id, record);
        const view = libreReply(record, requestPublicBase(req), priceBook);
        send(res, 200, view);
        return;
      }
      const libreFile = url.pathname.match(/^\/api\/librechat\/files\/([^/]+)\/?$/);
      if (req.method === "GET" && libreFile) {
        let tokenText = libreFile[1];
        try { tokenText = decodeURIComponent(tokenText); } catch (error) { send(res, 403, { message: "This download link is not valid." }); return; }
        const token = libre.readFileToken(tokenText.replace(/\.+$/, ""));
        if (!token.ok) { send(res, token.reason === "expired" ? 410 : 403, { message: token.reason === "expired" ? "This download link has expired." : "This download link is not valid." }); return; }
        const record = loadReading(store, token.payload.auditId);
        if (!record) { send(res, 404, { message: "We could not find that reading." }); return; }
        const format = url.searchParams.get("format") || token.payload.format || "html";
        const file = libre.renderFile(record, token.payload.kind, format);
        if (file.status !== 200) { send(res, file.status, { message: file.error }); return; }
        res.writeHead(200, {
          "content-type": file.type,
          "content-disposition": "attachment; filename=\"" + file.filename + "\"",
          "content-length": Buffer.isBuffer(file.body) ? file.body.length : Buffer.byteLength(file.body),
          "cache-control": "no-store"
        });
        res.end(file.body);
        return;
      }
      const kitMatch = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)\/kit$/);
      if (kitMatch && (req.method === "GET" || req.method === "POST")) {
        const paidGate=accountFlow.requireVerifiedSession(req,res);
        if(paidGate.blocked)return;
        const record = store.load("audit", kitMatch[1]);
        if (!record) { send(res, 404, { error: "not-found" }); return; }
        if (!kitReady(record)) { send(res, 400, { error: "onboarding-required", message: "Save your details and start the monthly kit first." }); return; }
        if (req.method === "POST" || !record.kit) {
          const body = req.method === "POST" ? await readJson(req, 20000) : {};
          if (!record.kit) {
            record.kit = Marketing.kitFrom(record.audit, record.checklist, record.brief, {
              paidAllowed: !!body.paidAllowed,
              voice: body.voice || "",
              metrics: body.metrics
            });
          }
          if (body.voice) {
            record.kit.voice = String(body.voice).slice(0, 800);
            record.kit.drafts = record.kit.drafts.map(function (item) {
              if (item.id === "voice-1") item.body = record.kit.voice;
              return item;
            });
          }
          store.save("audit", record.id, record);
        }
        send(res, 200, { kit: record.kit });
        return;
      }
      const kitPaid = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)\/kit\/paid$/);
      if (req.method === "POST" && kitPaid) {
        const record = store.load("audit", kitPaid[1]);
        if (!record || !kitReady(record)) { send(res, 400, { error: "onboarding-required" }); return; }
        const body = await readJson(req, 10000);
        record.kit = Marketing.kitFrom(record.audit, record.checklist, record.brief, {
          paidAllowed: !!body.allowed,
          voice: record.kit && record.kit.voice,
          metrics: record.kit && record.kit.metrics
        });
        store.save("audit", record.id, record);
        send(res, 200, { kit: record.kit });
        return;
      }
      const kitDraft = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)\/kit\/drafts\/([A-Za-z0-9_-]+)$/);
      if (req.method === "POST" && kitDraft) {
        const record = store.load("audit", kitDraft[1]);
        if (!record || !kitReady(record) || !record.kit) { send(res, 400, { error: "kit-required" }); return; }
        const body = await readJson(req, 10000);
        const decided = Marketing.approveDraft(record.kit, kitDraft[2], body.decision === "hold" ? "hold" : "approve");
        if (decided.error) { send(res, 400, decided); return; }
        record.kit = decided.kit;
        store.save("audit", record.id, record);
        send(res, 200, { kit: record.kit, published: false, sent: false, spendChanged: false });
        return;
      }
      const kitMetrics = url.pathname.match(/^\/api\/audits\/([A-Za-z0-9_-]+)\/kit\/metrics$/);
      if (req.method === "POST" && kitMetrics) {
        const record = store.load("audit", kitMetrics[1]);
        if (!record || !kitReady(record)) { send(res, 400, { error: "onboarding-required" }); return; }
        const body = await readJson(req, 10000);
        if (!record.kit) record.kit = Marketing.kitFrom(record.audit, record.checklist, record.brief, {});
        record.kit.metrics = {
          newCustomers: String(body.newCustomers || "").slice(0, 40),
          revenue: String(body.revenue || "").slice(0, 40),
          adSpend: String(body.adSpend || "").slice(0, 40),
          adResults: String(body.adResults || "").slice(0, 400)
        };
        const customers = record.kit.metrics.newCustomers || "not entered yet";
        const revenue = record.kit.metrics.revenue || "not entered yet";
        record.kit.drafts = record.kit.drafts.map(function (item) {
          if (item.id === "month-1") item.body = "This month: " + customers + " new customers, revenue " + revenue + ". Ad spend " + (record.kit.metrics.adSpend || "not entered") + ". " + (record.kit.metrics.adResults || "Add ad results when you have them.") + " Upgrade advice follows these figures. Any spend change stays a draft until you approve it.";
          if (item.id === "ads-1" && record.kit.paidAllowed) item.body = "Current ad figures: spend " + (record.kit.metrics.adSpend || "not entered") + ". Results: " + (record.kit.metrics.adResults || "not entered") + ". If the figures are thin, the next draft can narrow the audience or the offer. Spend stays unchanged until you approve a change.";
          return item;
        });
        store.save("audit", record.id, record);
        send(res, 200, { kit: record.kit });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/byot") {
        const body = await readJson(req, 20000);
        const record = store.load("audit", body.auditId || "");
        if (!record || !record.onboarding) { send(res, 400, { error: "onboarding-required", message: "Save your details before connecting model access." }); return; }
        try {
          send(res, 200, await byot.saveClientKey(store, record.id, body));
        } catch (error) {
          send(res, 400, { error: error.code || "bad-request", message: byotMessage(error.code) });
        }
        return;
      }
      const byotTest = url.pathname.match(/^\/api\/byot\/([A-Za-z0-9_-]+)\/test$/);
      if (req.method === "POST" && byotTest) {
        const record = store.load("audit", byotTest[1]);
        if (!record || !record.onboarding) { send(res, 400, { error: "onboarding-required", message: "Save your details before connecting model access." }); return; }
        const result = await byot.testClientKey(store, record.id);
        send(res, result.ok ? 200 : 400, result);
        return;
      }
      const byotOne = url.pathname.match(/^\/api\/byot\/([A-Za-z0-9_-]+)$/);
      if (byotOne && (req.method === "GET" || req.method === "DELETE")) {
        const record = store.load("audit", byotOne[1]);
        if (!record) { send(res, 404, { error: "not-found", message: "We could not find that reading." }); return; }
        if (req.method === "DELETE") { send(res, 200, byot.revokeClientKey(store, record.id)); return; }
        send(res, 200, byot.readClientKey(store, record.id));
        return;
      }
      if (req.method==="GET"&&Managed.enabled()&&url.pathname.startsWith("/chat/")){res.writeHead(302,{location:"/intake/","cache-control":"no-store"});res.end();return;}
      if (req.method === "GET") {
        const file = staticFile(url.pathname === "/" ? "/index.html" : url.pathname);
        if (!file) { send(res, 404, "Not found"); return; }
        send(res, 200, fs.readFileSync(file), contentType(file));
        return;
      }
      send(res, 405, { error: "method" });
    } catch (error) {
      if (error.code === "too-large") { send(res, 413, { error: "too-large" }); return; }
      if (error.code === "bad-request") { send(res, 400, { error: "bad-request" }); return; }
      send(res, 500, { error: "unavailable" });
    }
  });
  server.store = store;
  return server;
}

function sseDelay(name, fallback) {
  if (process.env[name] == null || process.env[name] === "") return fallback;
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function sleep(ms) {
  return new Promise(function (resolve) { setTimeout(resolve, ms); });
}

async function writeLibreSse(res, text) {
  const frames = libre.sseChunks(text).split("\n\n").filter(Boolean).map(function (frame) { return frame + "\n\n"; });
  let closed = false;
  function onClose() { closed = true; }
  res.on("close", onClose);
  res.writeHead(200, {
    "content-type": "text/event-stream; charset=utf-8",
    "cache-control": "no-store",
    connection: "keep-alive"
  });
  if (typeof res.flushHeaders === "function") res.flushHeaders();
  try {
    const initial = sseDelay("CARIFIVE_SSE_INITIAL_DELAY_MS", 260);
    if (initial) await sleep(initial);
    const configuredFrame = process.env.CARIFIVE_SSE_FRAME_DELAY_MS;
    for (let i = 0; i < frames.length; i++) {
      if (closed || res.writableEnded || res.destroyed) return;
      try { res.write(frames[i]); }
      catch (error) { return; }
      const frameDelay = configuredFrame == null || configuredFrame === ""
        ? 4 + (i % 15)
        : sseDelay("CARIFIVE_SSE_FRAME_DELAY_MS", 0);
      if (frameDelay) await sleep(frameDelay);
    }
    if (!closed && !res.writableEnded && !res.destroyed) res.end();
  } catch (error) {
    if (!closed && !res.writableEnded && !res.destroyed) {
      try { res.end(); } catch (endError) { /* the client already left */ }
    }
  } finally {
    res.removeListener("close", onClose);
  }
}

function loadReading(store, id) {
  if (!id) return null;
  const direct = store.load("audit", id);
  if (direct) return direct;
  const alias = store.load("audit-alias", id);
  if (alias && alias.serverId) return store.load("audit", alias.serverId);
  return null;
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || "127.0.0.1";
  createApp().listen(port, host, function () {
    console.log("CariFive listening on " + host + ":" + port);
  });
}

module.exports = { createApp };
