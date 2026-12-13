"use strict";
(function () {
  if (document.getElementById("cf-chat")) return;
  const style = document.createElement("style");
  style.textContent = ".cf-chat-open{position:fixed;right:24px;bottom:24px;z-index:30;background:#141414;color:#fff;border:0;padding:14px 18px;font:600 .9rem/1 sans-serif;cursor:pointer}.cf-chat-open[aria-expanded=true]{display:none}.cf-chat-panel{position:fixed;right:24px;bottom:24px;z-index:30;width:min(380px,calc(100vw - 32px));background:#fff;color:#141414;border:1px solid #e3e3df;display:flex;flex-direction:column;max-height:min(560px,70vh);font:16px/1.5 Georgia,serif}.cf-chat-panel[hidden]{display:none !important}.cf-chat-panel header{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 18px;border-bottom:1px solid #e3e3df;font:600 .78rem/1 sans-serif;letter-spacing:.08em;text-transform:uppercase}.cf-chat-panel header p{margin:0}.cf-chat-close,.cf-chat-panel button[type=submit]{font:inherit}.cf-chat-close{background:none;border:0;cursor:pointer}.cf-chat-log{overflow:auto;padding:18px;display:flex;flex-direction:column;gap:12px;min-height:180px}.cf-chat-log p{margin:0}.cf-chat-log .user{align-self:flex-end;max-width:85%}.cf-chat-log .assistant{align-self:flex-start;max-width:92%}.cf-chat-panel form{display:flex;gap:8px;padding:12px;border-top:1px solid #e3e3df}.cf-chat-panel input{flex:1;border:1px solid #141414;padding:10px;font:inherit;width:auto}.cf-chat-panel button[type=submit]{background:#141414;color:#fff;border:0;padding:0 14px;cursor:pointer}.cf-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}@media(max-width:520px){.cf-chat-open{right:12px;bottom:12px}.cf-chat-panel{right:12px;left:12px;width:auto;bottom:12px}}";
  document.head.appendChild(style);
  const root = document.createElement("div");
  root.id = "cf-chat";
  root.innerHTML = '<button type="button" class="cf-chat-open" aria-expanded="false">Ask CariFive</button><section class="cf-chat-panel" hidden><header><p>Ask about your business</p><button type="button" class="cf-chat-close" aria-label="Close">Close</button></header><div class="cf-chat-log" role="log" aria-live="polite"></div><form><label class="cf-sr" for="cf-chat-input">Your question</label><input id="cf-chat-input" name="message" autocomplete="off" placeholder="Paste your website, or ask a question"><button type="submit">Send</button></form></section>';
  document.body.appendChild(root);
  const open = root.querySelector(".cf-chat-open");
  const panel = root.querySelector(".cf-chat-panel");
  const log = root.querySelector(".cf-chat-log");
  const form = root.querySelector("form");
  const input = root.querySelector("input");
  let sessionId = "";
  try { sessionId = localStorage.getItem("carifive.chat") || ""; } catch (error) { sessionId = ""; }

  function add(role, text) {
    const item = document.createElement("p");
    item.className = role;
    item.textContent = text;
    log.appendChild(item);
    log.scrollTop = log.scrollHeight;
  }
  function setOpen(value) {
    panel.hidden = !value;
    open.setAttribute("aria-expanded", value ? "true" : "false");
    if (value) input.focus();
  }
  open.addEventListener("click", function () { setOpen(panel.hidden); });
  root.querySelector(".cf-chat-close").addEventListener("click", function () { setOpen(false); });
  function showHistory(messages) {
    if (!messages || !messages.length) return;
    log.textContent = "";
    messages.forEach(function (turn) { add(turn.role === "assistant" ? "assistant" : "user", turn.content); });
  }
  if (sessionId) {
    fetch("/api/chat/" + encodeURIComponent(sessionId)).then(function (response) {
      if (!response.ok) throw new Error("missing");
      return response.json();
    }).then(function (payload) { showHistory(payload.messages); }).catch(function () {
      add("assistant", "Paste your website and I will start the free reading. Or ask how the yearly support is priced.");
    });
  } else {
    add("assistant", "Paste your website and I will start the free reading. Or ask how the yearly support is priced.");
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    const message = input.value.trim();
    if (!message) return;
    input.value = "";
    add("user", message);
    fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sessionId: sessionId, message: message, page: location.pathname })
    }).then(function (response) { return response.json(); }).then(function (payload) {
      if (payload.sessionId) {
        sessionId = payload.sessionId;
        try { localStorage.setItem("carifive.chat", sessionId); } catch (error) { /* private mode */ }
      }
      add("assistant", payload.reply || "I could not answer that just now.");
      if (payload.action && payload.action.type === "start-audit" && payload.action.url) {
        const target = payload.action.url;
        add("assistant", "Opening that website now.");
        fetch("/api/audits", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url: target })
        }).then(function (response) {
          return response.json().then(function (body) { return { ok: response.ok, body: body }; });
        }).then(function (result) {
          if (result.ok && result.body.id) {
            location.href = "/audit/?id=" + encodeURIComponent(result.body.id);
            return;
          }
          if (result.body && result.body.error === "niche-required") {
            location.href = "/intake/?url=" + encodeURIComponent(target);
            return;
          }
          add("assistant", "We could not open that website. Try the free reading page and choose the kind of business.");
        }).catch(function () {
          add("assistant", "We could not open that website just now. You can start from the free reading page.");
        });
      }
    }).catch(function () {
      add("assistant", "The conversation is not available right now. You can still start from the free reading page.");
    });
  });
})();
