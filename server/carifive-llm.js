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

module.exports = { houseKey: houseKey, houseComplete: houseComplete, maybeEnrich: maybeEnrich };
