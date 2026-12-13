"use strict";


function loadNiches() {
  try { return require("../content/niches"); }
  catch (error) { return {}; }
}

function findUrl(text) {
  const match = String(text || "").match(/https?:\/\/[^\s]+|(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s]*)?/i);
  if (!match) return "";
  const raw = match[0].replace(/[),.;]+$/, "");
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.indexOf(".") === -1) return "";
  return "https://" + raw;
}

function nicheFromPage(page, niches) {
  const clean = String(page || "");
  const keys = Object.keys(niches);
  for (let i = 0; i < keys.length; i += 1) {
    if (clean.indexOf("/" + keys[i]) !== -1) return niches[keys[i]];
  }
  return null;
}

function builtinReply(message, page) {
  const niches = loadNiches();
  const text = String(message || "").trim();
  const niche = nicheFromPage(page, niches);
  const url = findUrl(text);
  if (url && (text.length < 80 || /audit|website|site|read|start|check/i.test(text))) {
    return {
      reply: "I can open " + url + " and prepare the free reading of the public pages. It quotes what the site already says. A growth brief comes only after you write your goals.",
      action: { type: "start-audit", url: url }
    };
  }
  if (/no website|don't have a site|do not have a website|without a website/i.test(text)) {
    return { reply: "You can still start. On the free audit page, mark that there is no website and choose the kind of business. We will read from that choice, and we will say clearly that no public pages were opened." };
  }
  if (/price|cost|€|euro|month|year|cancel|token/i.test(text)) {
    return { reply: "Yearly support is €179 a month to start, or €1,611 for the year if you pay nine months and use twelve. You can cancel before the next cycle. You bring your own model access. Tokens are not included. The price is shown after your growth brief, with onboarding on the same page." };
  }
  if (/how (does|do)|what happens|checklist|brief|audit|flow|steps/i.test(text)) {
    return { reply: "Four steps. First we read the public website and give you a short brief and a longer audit, with nothing suggested before you state your goals. Then you correct the reading and write what you want. Then you get a growth brief that supports or challenges that aim. Then you see the yearly price and the onboarding step." };
  }
  if (niche) {
    return { reply: niche.headline + " " + niche.lead + " If you paste your website here, I can start the free reading." };
  }
  if (/what (is|does)|who are you|carifive/i.test(text)) {
    return { reply: "CariFive reads the public website of a specific kind of business, then helps the owner decide what to do next. The first reading is free and stays with what the pages already say. Paste a website address and I will start it." };
  }
  return { reply: "Paste your website address and I will start the free reading. If you have no website, say so and I will point you to the list of business types. I can also explain the yearly price." };
}

async function llmReply(history, page) {
  const key = process.env.CARIFIVE_LLM_API_KEY || process.env.OPENAI_API_KEY || "";
  if (!key) return null;
  const url = process.env.CARIFIVE_LLM_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.CARIFIVE_LLM_MODEL || "gpt-4o-mini";
  const messages = [{
    role: "system",
    content: "You are the CariFive assistant on the public website. Help a business owner understand the free public reading, the checklist, the growth brief, and yearly support at €179 a month or €1,611 a year (pay 9, use 12). The customer brings their own model access and tokens are not included. Do not give a growth plan before they have stated goals. Do not use internal words such as add-on, catalogue, retrieval, orchestration, or workflow. If they paste a website, tell them you can start the free reading. Keep answers under 120 words."
  }].concat(history.slice(-8).map(function (turn) {
    return { role: turn.role === "assistant" ? "assistant" : "user", content: String(turn.content || "").slice(0, 2000) };
  }));
  if (page) messages[0].content += " The visitor is on " + page + ".";
  const response = await fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ model: model, messages: messages, temperature: 0.3 }),
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) return null;
  const payload = await response.json();
  const reply = payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
  return reply ? String(reply).trim() : null;
}

async function answer(input) {
  const message = String(input.message || "").trim();
  if (!message) return { reply: "Tell me the website, or ask how the free reading works." };
  const builtin = builtinReply(message, input.page);
  if (builtin.action) return builtin;
  try {
    const llm = await llmReply(input.history || [], input.page);
    if (llm) return { reply: llm };
  } catch (error) { /* keep the built-in reply */ }
  return builtin;
}

module.exports = { answer, findUrl, builtinReply };
