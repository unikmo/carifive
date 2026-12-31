"use strict";

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");
const CariFive = require("../journey/engine.js");

const FILE_KINDS = ["summary", "detailed", "checklist", "brief"];
const FILE_FORMATS = ["html", "json", "md", "pdf"];

function bridgeSecret() {
  return process.env.LIBRECHAT_BRIDGE_SECRET || process.env.CARIFIVE_BRIDGE_SECRET || "";
}

function authorize(header) {
  const secret = bridgeSecret();
  if (!secret) {
    if (process.env.NODE_ENV === "production") return { ok: false, reason: "not-configured" };
    return { ok: true, open: true };
  }
  const value = String(header || "");
  const token = value.toLowerCase().startsWith("bearer ") ? value.slice(7).trim() : "";
  const left = Buffer.from(token);
  const right = Buffer.from(secret);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return { ok: false, reason: "unauthorized" };
  return { ok: true };
}

function signingKey() {
  return bridgeSecret() || "carifive-dev-file-key";
}

function publicBase(requestUrl) {
  const configured = process.env.CARIFIVE_PUBLIC_URL || process.env.LIBRECHAT_PUBLIC_URL || "";
  if (configured) return configured.replace(/\/$/, "");
  if (requestUrl) return requestUrl.origin;
  return "http://127.0.0.1:" + (process.env.PORT || "8787");
}

function libreChatUrl(business, website) {
  const configured = process.env.LIBRECHAT_URL || "/chat/";
  const base = configured.endsWith("/") || configured.indexOf("?") !== -1 ? configured : configured + "/";
  const url = new URL(base, "http://carifive.local");
  if (business) url.searchParams.set("business", business);
  if (website) url.searchParams.set("website", website);
  if (/^https?:\/\//i.test(configured)) return url.toString();
  return url.pathname + url.search;
}

function signFile(payload) {
  const exp = payload.exp || Date.now() + 24 * 60 * 60 * 1000;
  const body = Buffer.from(JSON.stringify(Object.assign({}, payload, { exp: exp }))).toString("base64url");
  const sig = crypto.createHmac("sha256", signingKey()).update(body).digest("base64url");
  return body + "." + sig;
}

function readFileToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) return { ok: false, reason: "invalid" };
  const expected = crypto.createHmac("sha256", signingKey()).update(parts[0]).digest("base64url");
  const left = Buffer.from(parts[1]);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return { ok: false, reason: "invalid" };
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); }
  catch (error) { return { ok: false, reason: "invalid" }; }
  if (!payload.exp || payload.exp < Date.now()) return { ok: false, reason: "expired" };
  if (FILE_KINDS.indexOf(payload.kind) === -1) return { ok: false, reason: "invalid" };
  return { ok: true, payload: payload };
}

function textOf(message) {
  if (!message) return "";
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return "";
  return message.content.map(function (part) {
    if (typeof part === "string") return part;
    if (!part) return "";
    if (part.type === "text") return part.text || "";
    if (part.text) return part.text;
    if (part.file && part.file.file_data) return decodeFileData(part.file.file_data);
    return "";
  }).join("\n");
}

function decodeFileData(value) {
  const raw = String(value || "");
  const marker = raw.indexOf("base64,");
  const data = marker === -1 ? raw : raw.slice(marker + 7);
  try { return Buffer.from(data, "base64").toString("utf8"); }
  catch (error) { return ""; }
}

function extractChecklist(messages) {
  const blobs = [];
  (messages || []).forEach(function (message) {
    blobs.push(textOf(message));
    if (!Array.isArray(message.content)) return;
    message.content.forEach(function (part) {
      if (part && part.file && part.file.file_data) blobs.push(decodeFileData(part.file.file_data));
    });
  });
  for (let i = 0; i < blobs.length; i += 1) {
    const match = blobs[i].match(/\{[\s\S]*"kind"\s*:\s*"carifive-checklist"[\s\S]*\}/);
    if (!match) continue;
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed.kind === "carifive-checklist") return parsed;
    } catch (error) { /* keep looking */ }
  }
  return null;
}

function findUrl(text) {
  const match = String(text || "").match(/https?:\/\/[^\s)]+/i);
  return match ? match[0].replace(/[.,]+$/, "") : "";
}

function conversationId(body, headers) {
  const header = headers["x-conversation-id"] || headers["x-librechat-conversation-id"] || body.conversationId || "";
  if (header) return String(header).slice(0, 160);
  const first = (body.messages || []).find(function (message) { return message.role === "user"; });
  return "lc_" + crypto.createHash("sha256").update(textOf(first) || "new").digest("hex").slice(0, 24);
}

function fileLinks(auditId, base, includeBrief) {
  function link(kind, format) {
    return base + "/api/librechat/files/" + signFile({ auditId: auditId, kind: kind, format: format });
  }
  const links = {
    summaryHtml: link("summary", "html"),
    summaryPdf: link("summary", "pdf"),
    detailedHtml: link("detailed", "html"),
    detailedPdf: link("detailed", "pdf"),
    checklistJson: link("checklist", "json"),
    checklistHtml: link("checklist", "html")
  };
  if (includeBrief) {
    links.briefHtml = link("brief", "html");
    links.briefMd = link("brief", "md");
    links.briefPdf = link("brief", "pdf");
  }
  return links;
}

function priceLines(pricing, niche) {
  const price = CariFive.priceFor(pricing, niche && niche.slug);
  return {
    monthly: price.introMonthly,
    annual: price.annual.amount,
    text: "Yearly support for " + (niche ? niche.addon : "your business") + " is €" + price.introMonthly + " a month, or €" + Number(price.annual.amount).toLocaleString("en-GB") + " for the year if you pay " + price.annual.payMonths + " months and use " + price.annual.useMonths + ". You can cancel before the next cycle. Ongoing work uses your own model access."
  };
}

function replyText(record, base, pricing) {
  const audit = record.audit;
  const links = fileLinks(record.id, base, !!record.brief);
  const price = priceLines(pricing, audit.niche);
  const lines = [];
  if (!record.brief && audit.managed?.version==="executive-audit-v2") {
    lines.push("Your executive audit and three tailored campaign examples are ready.");
    lines.push("Executive decision brief: "+links.summaryHtml);
    lines.push("Detailed strategy report: "+links.detailedHtml);
    lines.push("Checklist to confirm your services and goals: "+links.checklistHtml);
    lines.push("Machine-readable checklist: "+links.checklistJson);
  } else if (!record.brief) {
    lines.push("Here is the free reading of " + audit.niche.addon + ". It quotes what is public. It does not suggest a plan.");
    lines.push("Summary (" + audit.summary.pages + " pages): " + links.summaryHtml);
    lines.push("Full audit (" + audit.detailed.pages + " pages): " + links.detailedHtml);
    lines.push("Checklist to correct and add your goals: " + links.checklistHtml);
    lines.push("Machine-readable checklist: " + links.checklistJson);
    lines.push("Edit the checklist, then send it back here. Red text on the checklist page is an example to change.");
  } else {
    lines.push(record.brief.goals ? "Your goal: " + record.brief.goals : "Your marketing plan is ready.");
    if (record.brief.geography) lines.push("Place you named: " + record.brief.geography);
    lines.push(record.brief.unusual || record.brief.supports[0] || "");
    lines.push((record.brief.how && record.brief.how[0]) || record.brief.challenges[0] || "");
    lines.push("Marketing plan: " + links.briefHtml);
    lines.push(price.text);
    lines.push("Continue to yearly support and your own model key: " + base + "/onboarding/?id=" + encodeURIComponent(record.id));
  }
  return { text: lines.filter(Boolean).join("\n\n"), links: links, price: price };
}

function completionBody(text, streamId) {
  return {
    id: streamId,
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: "carifive",
    choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }]
  };
}

function sseChunks(text) {
  const id = "chatcmpl-" + crypto.randomBytes(6).toString("hex");
  const chunks = [];
  chunks.push(JSON.stringify({ id: id, object: "chat.completion.chunk", choices: [{ index: 0, delta: { role: "assistant" }, finish_reason: null }] }));
  const size = 80;
  for (let i = 0; i < text.length; i += size) {
    chunks.push(JSON.stringify({ id: id, object: "chat.completion.chunk", choices: [{ index: 0, delta: { content: text.slice(i, i + size) }, finish_reason: null }] }));
  }
  chunks.push(JSON.stringify({ id: id, object: "chat.completion.chunk", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] }));
  return chunks.map(function (line) { return "data: " + line + "\n\n"; }).join("") + "data: [DONE]\n\n";
}

function renderFile(record, kind, format) {
  if(process.env.NODE_ENV!=="test"&&format==="pdf"&&["summary","detailed"].includes(kind))return {status:410,error:"Generate your Executive Growth Report from the homepage."};
  if(process.env.NODE_ENV!=="test"&&["summary","detailed"].includes(kind)&&record.audit?.managed?.version!=="executive-audit-v2")
    return {status:410,error:"This legacy evidence record is not an executive audit. Generate a fresh audit from the guided intake."};
  if (kind === "brief" && !record.brief) return { status: 404, error: "The marketing plan is not ready yet." };
  if (format === "json") {
    const body = kind === "checklist"
      ? CariFive.checklistFile(record.audit, CariFive.checklistAnswers(record.audit))
      : JSON.stringify(kind === "summary" ? record.audit.summary : kind === "detailed" ? record.audit.detailed : record.brief, null, 2);
    return { status: 200, type: "application/json; charset=utf-8", filename: kind + ".json", body: body };
  }
  if (format === "md") {
    const source = kind === "brief" ? record.brief.goals + "\n\n" + record.brief.supports.join("\n\n") + "\n\n" + record.brief.challenges.join("\n\n") : CariFive.auditPlainText(kind === "summary" ? { summary: record.audit.summary, detailed: { sections: [] } } : record.audit);
    const text = kind === "summary" ? record.audit.summary.sections.map(function (section) { return "# " + section.heading + "\n\n" + section.paragraphs.join("\n\n"); }).join("\n\n") : kind === "detailed" ? record.audit.detailed.sections.map(function (section) { return "# " + section.heading + "\n\n" + section.paragraphs.join("\n\n"); }).join("\n\n") : "# Marketing plan\n\n" + source;
    return { status: 200, type: "text/markdown; charset=utf-8", filename: kind + ".md", body: text };
  }
  const css = fs.readFileSync(path.join(__dirname, "..", "journey", "document.css"), "utf8");
  const html = kind === "checklist"
    ? "<!doctype html><html><head><meta charset=\"utf-8\"><style>" + css + "</style></head><body><main class=\"sheet\">" + CariFive.checklistHtml(CariFive.checklistFromAudit(record.audit)) + "</main></body></html>"
    : kind === "brief"
      ? "<!doctype html><html><head><meta charset=\"utf-8\"><style>" + css + "</style></head><body><main class=\"sheet\">" + CariFive.briefHtml(record.brief) + "</main></body></html>"
      : CariFive.documentFile(kind === "summary" ? record.audit.summary : record.audit.detailed, css);
  if (format === "pdf") {
    const pdf = htmlToPdf(html);
    if (!pdf) return { status: 503, error: "A PDF is not available on this server. Use the page link instead." };
    return { status: 200, type: "application/pdf", filename: kind + ".pdf", body: pdf };
  }
  return { status: 200, type: "text/html; charset=utf-8", filename: kind + ".html", body: html };
}

function htmlToPdf(html) {
  const chrome = [process.env.CARIFIVE_CHROME_BIN,"/usr/bin/google-chrome","/usr/bin/chromium"].filter(Boolean).find(file=>path.isAbsolute(file)&&fs.existsSync(file)&&spawnSync(file,["--version"],{timeout:3000}).status===0);
  if (!chrome) return null;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "carifive-pdf-"));
  try {
    const htmlPath=path.join(dir,"doc.html"),pdfPath=path.join(dir,"doc.pdf");
    fs.writeFileSync(htmlPath,html);
    const result=spawnSync("timeout",["25",chrome,"--headless","--disable-gpu","--no-sandbox","--disable-background-networking","--disable-dev-shm-usage","--user-data-dir="+path.join(dir,"profile"),"--no-pdf-header-footer","--print-to-pdf="+pdfPath,htmlPath],{timeout:30000});
    if(result.status!==0||!fs.existsSync(pdfPath))return null;
    const bytes=fs.readFileSync(pdfPath);
    return bytes.length>500&&bytes.subarray(0,5).toString()==="%PDF-"?bytes:null;
  }finally{fs.rmSync(dir,{recursive:true,force:true});}

}

function businessFromText(text, catalogue) {
  const lower = text.toLowerCase();
  return (catalogue.entries || []).find(function (entry) { return lower.indexOf(entry.addon.toLowerCase()) !== -1; }) || null;
}

async function handleTurn(deps, state, latest, checklistPayload) {
  const catalogue = deps.catalogue;
  const base = deps.publicBase;
  if (checklistPayload) {
    let record = state.auditId ? deps.store.load("audit", state.auditId) : null;
    if (!record && checklistPayload.auditId) {
      const alias = deps.store.load("audit-alias", checklistPayload.auditId);
      if (alias) record = deps.store.load("audit", alias.serverId);
    }
    if (!record) return { text: "That checklist does not match a reading we still have." };
    if (checklistPayload.auditId && checklistPayload.auditId !== record.audit.id) return { text: "That checklist belongs to a different reading." };
    const parsed = CariFive.parseChecklistUpload(JSON.stringify(checklistPayload), record.audit);
    if (parsed.error) return { text: parsed.error === "goals-required" ? "Add what you want this year before sending the checklist." : "That file is not a completed checklist." };
    record.checklist = parsed.submission;
    const built = CariFive.briefFromSubmission(record.audit, record.checklist);
    if (built.error) return { text: "The checklist needs a goal in your own words." };
    record.brief = built.brief;
    deps.store.save("audit", record.id, record);
    state.auditId = record.id;
    deps.store.save("librechat", state.id, state, record.id);
    return replyText(record, base, deps.pricing);
  }
  const url = findUrl(latest);
  const noWebsite = /no website|without a website|don't have a website|do not have a website/i.test(latest);
  if (url || noWebsite) {
    const chosen = businessFromText(latest, catalogue);
    const created = await deps.runAudit({
      url: noWebsite ? "" : url,
      noWebsite: noWebsite && !url,
      businessType: chosen ? chosen.url.split("/").filter(Boolean).pop() : ""
    });
    if (created.status !== 201) {
      if (created.body?.error==="use-guided-audit")return {text:"Start the executive report through the guided audit at "+base+"/intake/."};
      if (created.body && created.body.error === "niche-required") {
        return { text: "That address fits more than one kind of business. Name the business, or say you have no website and name it, for example dentistry or heating." };
      }
      return { text: "Enter a website address, or say you have no website and name the kind of business." };
    }
    state.auditId = created.body.id;
    deps.store.save("librechat", state.id, state, state.auditId);
    const record = deps.store.load("audit", state.auditId);
    return replyText(record, base, deps.pricing);
  }
  if (state.auditId) {
    const record = deps.store.load("audit", state.auditId);
    if (record) {
      const price = priceLines(deps.pricing, record.audit.niche);
      if (/price|cost|€|year|month/i.test(latest)) return { text: price.text + "\n\nContinue here: " + base + "/onboarding/?id=" + encodeURIComponent(record.id) };
      return replyText(record, base, deps.pricing);
    }
  }
  return { text: "Paste your website address and I will read the public pages. If you have no website, say so and name the kind of business." };
}

async function complete(deps, body, headers) {
  const id = conversationId(body, headers || {});
  const state = deps.store.load("librechat", id) || { id: id, auditId: "", updatedAt: new Date().toISOString() };
  const messages = body.messages || [];
  const latestMessage = messages.slice().reverse().find(function (message) { return message.role === "user"; }) || {};
  const latest = textOf(latestMessage);
  const checklistPayload = extractChecklist(messages);
  const result = await handleTurn(deps, state, latest, checklistPayload);
  state.updatedAt = new Date().toISOString();
  deps.store.save("librechat", id, state, state.auditId || null);
  return result.text;
}

function openapi(base) {
  return {
    openapi: "3.1.0",
    info: { title: "CariFive conversation bridge", version: "1.0.0" },
    servers: [{ url: base }],
    paths: {
      "/api/audits": {
        post: {
          operationId: "startAudit",
          summary: "Start a reading from a website or a kind of business",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", properties: { url: { type: "string" }, noWebsite: { type: "boolean" }, businessType: { type: "string" } } } } } },
          responses: { "201": { description: "Reading, with the short brief and the longer audit" } }
        }
      },
      "/api/audits/{id}/checklist": {
        post: {
          operationId: "submitChecklist",
          summary: "Save a completed checklist for a reading",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object" } }, "multipart/form-data": { schema: { type: "object" } } } },
          responses: { "200": { description: "Saved checklist" } }
        }
      },
      "/api/audits/{id}/brief": {
        post: {
          operationId: "growthBrief",
          summary: "Build the growth brief after the checklist",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Consulting brief for growth" } }
        }
      },
      "/api/librechat/v1/chat/completions": {
        post: {
          operationId: "talk",
          summary: "Start or continue a reading in the conversation",
          requestBody: { required: true, content: { "application/json": { schema: { type: "object" } } } },
          responses: { "200": { description: "Assistant reply with download links" } }
        }
      },
      "/api/librechat/files/upload": {
        post: {
          operationId: "uploadChecklist",
          summary: "Upload a completed checklist and return the growth brief",
          requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object" } }, "application/json": { schema: { type: "object" } } } },
          responses: { "200": { description: "Growth brief, yearly price, and onboarding link" } }
        }
      },
      "/api/librechat/files/{token}": {
        get: {
          operationId: "downloadFile",
          summary: "Download a summary, detailed audit, checklist, or growth brief",
          parameters: [{ name: "token", in: "path", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "File" } }
        }
      },
      "/onboarding/": {
        get: {
          operationId: "onboardingHandoff",
          summary: "Open yearly support checkout and model-key setup for a reading",
          parameters: [{ name: "id", in: "query", required: true, schema: { type: "string" } }],
          responses: { "200": { description: "Onboarding page" } }
        }
      }
    }
  };
}

module.exports = {
  replyText: replyText,
  authorize: authorize,
  signFile: signFile,
  readFileToken: readFileToken,
  complete: complete,
  renderFile: renderFile,
  extractChecklist: extractChecklist,
  libreChatUrl: libreChatUrl,
  publicBase: publicBase,
  openapi: openapi,
  sseChunks: sseChunks,
  completionBody: completionBody,
  conversationId: conversationId
};
