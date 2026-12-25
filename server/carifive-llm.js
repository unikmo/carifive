"use strict";

function houseKey() {
  return process.env.CARIFIVE_LLM_API_KEY || process.env.OPENAI_API_KEY || "";
}

function houseModel() {
  return process.env.CARIFIVE_LLM_MODEL || "gpt-4o-mini";
}

function houseUrl() {
  return process.env.CARIFIVE_LLM_URL || "https://api.openai.com/v1/chat/completions";
}

async function houseComplete(messages) {
  const key = houseKey();
  if (!key) return null;
  const response = await fetch(houseUrl(), {
    method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ model: houseModel(), messages: messages, temperature: 0.2 }),
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) return null;
  const payload = await response.json();
  const text = payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
  return text ? String(text).trim() : null;
}

async function maybeEnrich(kind, sourceText) {
  if (process.env.CARIFIVE_LLM_ENRICH !== "1" || !houseKey()) return null;
  const rule = kind === "audit"
    ? "Add one short paragraph that only restates what the reading already established. Do not recommend actions or invent facts."
    : "Add one short paragraph that stays with the goals and the evidence already written. Do not invent facts.";
  try {
    return await houseComplete([
      { role: "system", content: rule },
      { role: "user", content: String(sourceText || "").slice(0, 8000) }
    ]);
  } catch (error) {
    return null;
  }
}

function parseDocuments(text) {
  if (!text) return null;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (!parsed || !parsed.summary || !parsed.detailed) return null;
    if (!Array.isArray(parsed.summary.sections) || !Array.isArray(parsed.detailed.sections)) return null;
    return parsed;
  } catch (error) {
    return null;
  }
}

async function writeAuditDocuments(audit) {
  if (process.env.CARIFIVE_LLM_ENRICH !== "1" || !houseKey()) return null;
  const source = [
    audit.url || "No website",
    audit.niche && audit.niche.addon,
    audit.summary.sections.map(function (section) { return section.heading + "\n" + section.paragraphs.join("\n"); }).join("\n\n"),
    audit.detailed.sections.map(function (section) { return section.heading + "\n" + section.paragraphs.join("\n"); }).join("\n\n")
  ].join("\n\n");
  try {
    const text = await houseComplete([
      { role: "system", content: "Write a public-evidence reading as JSON with summary and detailed documents. Each document has title, kicker, meta, and sections with heading and paragraphs. Use only the supplied reading. Do not invent facts, prices, or advice. Do not use evidence IDs, source codes, or the words VERIFIED, SUPPORTED, or BLOCKED. Aim for a summary of about 1400 words and a detailed audit of about 4800 words. If the source is thin, stay honest and shorter rather than inventing." },
      { role: "user", content: source.slice(0, 20000) }
    ]);
    return parseDocuments(text);
  } catch (error) {
    return null;
  }
}

module.exports = { houseKey: houseKey, houseComplete: houseComplete, maybeEnrich: maybeEnrich, writeAuditDocuments: writeAuditDocuments };
