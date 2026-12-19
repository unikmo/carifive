"use strict";

const http = require("http");
const { createApp } = require("../server/index.js");

const baseArg = process.argv[2] || process.env.CARIFIVE_PUBLIC_URL || "";
const secret = process.env.LIBRECHAT_BRIDGE_SECRET || process.env.CARIFIVE_BRIDGE_SECRET || "";

function headers(extra) {
  const out = Object.assign({ "content-type": "application/json" }, extra || {});
  if (secret) out.authorization = "Bearer " + secret;
  return out;
}

async function main() {
  let base = baseArg.replace(/\/$/, "");
  let server = null;
  if (!base) {
    process.env.NODE_ENV = process.env.NODE_ENV || "test";
    process.env.CARIFIVE_FETCH_ALLOW_LOOPBACK = "1";
    if (process.env.CARIFIVE_SSE_INITIAL_DELAY_MS == null) process.env.CARIFIVE_SSE_INITIAL_DELAY_MS = "0";
    if (process.env.CARIFIVE_SSE_FRAME_DELAY_MS == null) process.env.CARIFIVE_SSE_FRAME_DELAY_MS = "0";
    server = createApp({ dataDir: require("os").tmpdir() + "/carifive-verify-" + Date.now() });
    await new Promise(function (resolve) { server.listen(0, "127.0.0.1", resolve); });
    base = "http://127.0.0.1:" + server.address().port;
  }
  const steps = [];
  function ok(name) { steps.push(name); console.log("ok  " + name); }
  try {
    const models = await fetch(base + "/api/librechat/v1/models", { headers: headers() });
    if (!models.ok) throw new Error("models " + models.status);
    const modelJson = await models.json();
    if (!modelJson.data.some(function (item) { return item.id === "carifive"; })) throw new Error("missing model");
    ok("models");
    const denied = await fetch(base + "/api/librechat/v1/models", { headers: { authorization: "Bearer wrong" } });
    if (secret && denied.status !== 401) throw new Error("auth not enforced");
    if (!secret && denied.status === 401) throw new Error("auth rejected an open dev bridge");
    ok("auth");
    const config = await fetch(base + "/api/config");
    const configJson = await config.json();
    if (!configJson.libreChatUrl) throw new Error("missing conversation url");
    ok("handoff config");
    const page = await fetch(base + "/industries/local-services/trades/hvac/");
    const html = await page.text();
    if (html.indexOf("/chat/?business=hvac") === -1) throw new Error("niche page missing conversation link");
    if (html.indexOf("chat/widget.js") !== -1) throw new Error("custom chat widget still present");
    ok("page handoff");
    const completion = await fetch(base + "/api/librechat/v1/chat/completions", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ model: "carifive", messages: [{ role: "user", content: "I have no website. I run Dentistry." }] })
    });
    if (!completion.ok) throw new Error("completion " + completion.status + " " + await completion.text());
    const done = await completion.json();
    const text = done.choices[0].message.content;
    if (text.indexOf("Dentistry") === -1 || text.indexOf("/api/librechat/files/") === -1) throw new Error("completion missing files");
    ok("non-streaming audit");
    const stream = await fetch(base + "/api/librechat/v1/chat/completions", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ model: "carifive", stream: true, messages: [{ role: "user", content: "I have no website. I run Plumbing." }] })
    });
    const streamed = await stream.text();
    if (stream.headers.get("content-type").indexOf("text/event-stream") === -1 || streamed.indexOf("data: [DONE]") === -1) throw new Error("stream incomplete");
    ok("streaming audit");
    const link = filePaths(text);
    if (link.length < 2) throw new Error("missing download links");
    for (const href of link.slice(0, 3)) {
      const file = await fetch(base + href);
      if (!file.ok) throw new Error("download " + file.status + " " + (await file.text()).slice(0, 160));
      const disposition = file.headers.get("content-disposition") || "";
      if (disposition.indexOf("attachment") === -1) throw new Error("missing attachment header");
      await file.arrayBuffer();
    }
    ok("downloads");
    const checklistUrl = link[link.length - 1];
    const checklistResponse = await fetch(base + checklistUrl);
    const rawChecklist = await checklistResponse.text();
    let checklist;
    try { checklist = JSON.parse(rawChecklist); }
    catch (error) {
      const jsonLink = text.split(/\s+/).find(function (part) { return part.indexOf("checklist") !== -1 && part.indexOf("/files/") !== -1 && part.endsWith === undefined; });
      throw new Error("checklist was not json: " + rawChecklist.slice(0, 80));
    }
    checklist.answers.goals = "More of the work we already do well.";
    checklist.answers.geography = "Hamburg";
    const uploaded = await fetch(base + "/api/librechat/files/upload", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ auditId: checklist.auditId, checklist: checklist })
    });
    if (!uploaded.ok) throw new Error("upload " + uploaded.status + " " + await uploaded.text());
    const brief = await uploaded.json();
    if (!brief.text || brief.text.indexOf("More of the work") === -1) throw new Error("brief missing goal");
    if (!brief.onboardingUrl || brief.onboardingUrl.indexOf("/onboarding/?id=") === -1) throw new Error("missing onboarding link");
    if (!brief.pricing || brief.pricing.monthly !== 179) throw new Error("missing yearly price");
    ok("upload and brief");
    const attached = await fetch(base + "/api/librechat/v1/chat/completions", {
      method: "POST",
      headers: headers({ "x-conversation-id": "verify-attach" }),
      body: JSON.stringify({
        model: "carifive",
        messages: [
          { role: "user", content: "I have no website. I run Dentistry." },
          { role: "assistant", content: "reading" },
          { role: "user", content: [{ type: "text", text: JSON.stringify(checklist) }] }
        ]
      })
    });
    const attachedJson = await attached.json();
    if (!attached.ok || attachedJson.choices[0].message.content.indexOf("/onboarding/?id=") === -1) throw new Error("attachment path failed");
    ok("message attachment");
    console.log("LibreChat bridge verified at " + base);
  } finally {
    if (server) await new Promise(function (resolve) { server.close(resolve); });
  }
}

function filePaths(text) {
  const paths = [];
  const re = /\/api\/librechat\/files\/([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)/g;
  let match;
  while ((match = re.exec(text))) paths.push("/api/librechat/files/" + match[1] + "." + match[2]);
  return paths;
}

main().catch(function (error) {
  console.error(error.message || error);
  process.exit(1);
});
