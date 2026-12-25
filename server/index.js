"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { openStore } = require("./store");
const { fetchPublic } = require("./fetch");
const { readPage, factsFromPages, sameOriginLinks, sitemapUrls } = require("./read-page");
const { createCheckoutSession, verifyWebhook } = require("./stripe");
const { maybeEnrich, writeAuditDocuments } = require("./carifive-llm");
const byot = require("./byot");
const libre = require("./librechat");
const CariFive = require("../journey/engine.js");
const Marketing = require("../journey/marketing.js");

const root = path.join(__dirname, "..");
const catalogue = JSON.parse(fs.readFileSync(path.join(root, "catalogue.json"), "utf8"));
const pricing = JSON.parse(fs.readFileSync(path.join(root, "pricing.json"), "utf8"));

function fetchOptions() {
  return {
    allowLoopback: process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK === "1",
    timeoutMs: Number(process.env.AUDIT_FETCH_TIMEOUT_MS || 8000),
    maxBytes: Number(process.env.AUDIT_FETCH_MAX_BYTES || 800000)
  };
}

function send(res, status, body, type) {
  const payload = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  res.writeHead(status, {
    "content-type": type || (Buffer.isBuffer(body) || typeof body === "string" ? "text/plain; charset=utf-8" : "application/json; charset=utf-8"),
    "content-length": payload.length,
    "cache-control": "no-store"
  });
  res.end(payload);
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
  return prefix + crypto.randomBytes(8).toString("hex");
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

async function createAudit(store, body) {
  const noWebsite = !!body.noWebsite;
  let retrieved = null;
  let fetchError = "";
  if (!noWebsite && body.url) {
    try { retrieved = await openSite(body.url); }
    catch (error) { fetchError = error.code || "unreachable"; }
  }
  const result = CariFive.createAudit({
    catalogue: catalogue,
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
  const written = await writeAuditDocuments(result.audit);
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
  record.houseSynthesis = written ? "written" : await maybeEnrich("audit", CariFive.auditPlainText(result.audit));
  store.save("audit", id, record);
  store.save("audit-alias", result.audit.id, { serverId: id });
  return { status: 201, body: { id: id, fetchError: fetchError, audit: CariFive.clientAudit(result.audit), houseSynthesis: record.houseSynthesis } };
}

function publicRecord(record) {
  return {
    id: record.id,
    fetchError: record.fetchError || "",
    audit: CariFive.clientAudit(record.audit),
    checklist: record.checklist,
    brief: record.brief,
    onboarding: record.onboarding,
    kit: record.kit || null,
    houseSynthesis: record.houseSynthesis || null,
    briefSynthesis: record.briefSynthesis || null
  };
}

function kitReady(record) {
  return !!(record && record.onboarding);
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
  const blocked = ["/data/", "/server/", "/test/", "/.git", "/content/"];
  if (blocked.some(function (prefix) { return pathname === prefix.slice(0, -1) || pathname.startsWith(prefix); })) return null;
  const relative = path.normalize(pathname).replace(/^[/\\]+/, "");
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
  const server = http.createServer(async function (req, res) {
    try {
      const url = new URL(req.url, "http://127.0.0.1");
      if (req.method === "GET" && url.pathname === "/api/health") {
        send(res, 200, { ok: true, stripe: !!(process.env.STRIPE_SECRET_KEY) });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/audits") {
        const body = await readJson(req, 100000);
        const created = await createAudit(store, body);
        send(res, created.status, created.body);
        return;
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
          submission = body.kind === "carifive-checklist"
            ? CariFive.parseChecklistUpload(JSON.stringify(body), record.audit)
            : CariFive.submitChecklist(record.audit, body.answers || body, "form");
        }
        if (submission.error) { send(res, 400, submission); return; }
        record.checklist = submission.submission;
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
        const body = await readJson(req, 50000);
        const record = store.load("audit", body.auditId || "");
        if (!record || !record.brief) { send(res, 400, { error: "brief-required" }); return; }
        const origin = body.origin || (req.headers.origin || "");
        const session = await createCheckoutSession({
          plan: body.plan,
          slug: record.audit.niche.slug,
          business: record.audit.niche.addon,
          auditId: record.id,
          email: body.email || "",
          successUrl: origin + "/onboarding/?audit=" + encodeURIComponent(record.id),
          cancelUrl: origin + "/onboarding/?audit=" + encodeURIComponent(record.id) + "&cancelled=1"
        });
        store.save("checkout", session.id, { id: session.id, auditId: record.id, plan: body.plan, mode: session.mode }, record.id);
        send(res, 200, session);
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/stripe/webhook") {
        const raw = await readBody(req, 200000);
        const checked = verifyWebhook(raw.toString("utf8"), req.headers["stripe-signature"]);
        if (!checked.ok) { send(res, 400, { error: checked.reason }); return; }
        store.save("webhook", newId("evt_"), checked.event);
        if (checked.event.type === "checkout.session.completed") {
          const auditId = checked.event.data && checked.event.data.object && checked.event.data.object.metadata && checked.event.data.object.metadata.auditId;
          const record = auditId && store.load("audit", auditId);
          if (record) {
            record.onboarding = Object.assign({}, record.onboarding, { paid: true, stripeSession: checked.event.data.object.id });
            store.save("audit", record.id, record);
          }
        }
        send(res, 200, { received: true });
        return;
      }
      if (req.method === "POST" && url.pathname === "/api/onboarding") {
        const body = await readJson(req, 50000);
        const record = store.load("audit", body.auditId || "");
        if (!record || !record.brief) { send(res, 400, { error: "brief-required" }); return; }
        const plan = body.plan === "annual" ? "annual" : "monthly";
        const price = CariFive.priceFor(priceBook, record.audit.niche.slug);
        record.onboarding = {
          contact: String(body.contact || "").slice(0, 120),
          email: String(body.email || "").slice(0, 160),
          business: String(body.business || "").slice(0, 160),
          niche: record.audit.niche.addon,
          plan: plan,
          amount: plan === "annual" ? price.annual.amount : price.introMonthly,
          currency: "EUR",
          modelAccess: priceBook.modelAccess,
          tokensIncluded: false,
          cancel: price.annual.cancel,
          paymentCollected: false,
          mode: body.mode || "demo"
        };
        store.save("audit", record.id, record);
        store.save("onboarding", record.id, record.onboarding, record.id);
        send(res, 200, { onboarding: record.onboarding });
        return;
      }
      if (req.method === "GET" && url.pathname === "/api/config") {
        send(res, 200, { libreChatUrl: libre.libreChatUrl(), publicUrl: requestPublicBase(req) });
        return;
      }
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
        if (!record || !record.kit) { send(res, 400, { error: "kit-required" }); return; }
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
