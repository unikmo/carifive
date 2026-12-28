"use strict";
(function () {
  const main = document.querySelector("#main");
  const params = new URLSearchParams(location.search);
  const stored = CariFiveStore.load();
  const id = params.get("id") || params.get("audit") || (stored && stored.id);

  function draftCard(item) {
    const state = item.status === "approved"
      ? "Approved. Nothing is published or sent until a connected account is in place."
      : item.status === "held"
        ? "Held. Nothing was sent or published."
        : "Draft. Waiting for your approval.";
    const actions = item.status === "draft" && item.action !== "none"
      ? "<div class=\"actions\"><button class=\"button\" type=\"button\" data-approve=\"" + CariFive.escapeHtml(item.id) + "\">Approve this draft</button><button class=\"button quiet\" type=\"button\" data-hold=\"" + CariFive.escapeHtml(item.id) + "\">Hold</button></div>"
      : "";
    return "<article class=\"draft\"><h3>" + CariFive.escapeHtml(item.title) + "</h3><p>" + CariFive.escapeHtml(item.body).replace(/\n/g, "<br>") + "</p><p class=\"hint\">" + CariFive.escapeHtml(state) + "</p>" + actions + "</article>";
  }

  function draw(kit) {
    const paid = kit.paidAllowed
      ? "<p>Paid marketing is allowed. Spend changes stay drafts until you approve them.</p>"
      : "<p>Paid marketing stays off until you allow it.</p><p class=\"actions\"><button class=\"button\" type=\"button\" id=\"allow-paid\">Allow paid marketing</button></p>";
    main.innerHTML = CariFive.kitHtml(kit)
      + "<section class=\"noprint\"><h2>Paid marketing</h2>" + paid + "</section>"
      + "<section class=\"noprint\"><h2>Your voice</h2><form id=\"voice-form\"><label class=\"field\">How you speak with customers<textarea name=\"voice\" rows=\"3\">" + CariFive.escapeHtml(kit.voice || "") + "</textarea></label><button class=\"button\" type=\"submit\">Save voice</button></form></section>"
      + "<section class=\"noprint\"><h2>This month’s figures</h2><form id=\"metrics-form\"><label class=\"field\">New customers<input name=\"newCustomers\" value=\"" + CariFive.escapeHtml((kit.metrics && kit.metrics.newCustomers) || "") + "\"></label><label class=\"field\">Revenue<input name=\"revenue\" value=\"" + CariFive.escapeHtml((kit.metrics && kit.metrics.revenue) || "") + "\"></label><label class=\"field\">Ad spend<input name=\"adSpend\" value=\"" + CariFive.escapeHtml((kit.metrics && kit.metrics.adSpend) || "") + "\"></label><label class=\"field\">Ad results<textarea name=\"adResults\" rows=\"3\">" + CariFive.escapeHtml((kit.metrics && kit.metrics.adResults) || "") + "</textarea></label><button class=\"button\" type=\"submit\">Update the monthly view</button></form></section>"
      + "<section class=\"noprint\"><h2>Approve drafts</h2>" + (kit.drafts || []).map(draftCard).join("") + "</section>"
      + "<p id=\"kit-status\" class=\"status\" role=\"status\"></p>";
    const status = document.querySelector("#kit-status");
    function refresh(next) { draw(next); }
    const allow = document.querySelector("#allow-paid");
    if (allow) allow.addEventListener("click", function () {
      fetch("/api/audits/" + encodeURIComponent(id) + "/kit/paid", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ allowed: true }) })
        .then(function (response) { return response.json(); })
        .then(function (payload) { refresh(payload.kit); })
        .catch(function () { status.textContent = "We could not save that permission."; });
    });
    document.querySelector("#voice-form").addEventListener("submit", function (event) {
      event.preventDefault();
      fetch("/api/audits/" + encodeURIComponent(id) + "/kit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ voice: event.target.voice.value }) })
        .then(function (response) { return response.json(); })
        .then(function (payload) { refresh(payload.kit); })
        .catch(function () { status.textContent = "We could not save the voice."; });
    });
    document.querySelector("#metrics-form").addEventListener("submit", function (event) {
      event.preventDefault();
      const form = event.target;
      fetch("/api/audits/" + encodeURIComponent(id) + "/kit/metrics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newCustomers: form.newCustomers.value, revenue: form.revenue.value, adSpend: form.adSpend.value, adResults: form.adResults.value })
      }).then(function (response) { return response.json(); }).then(function (payload) { refresh(payload.kit); }).catch(function () { status.textContent = "We could not save those figures."; });
    });
    main.querySelectorAll("[data-approve]").forEach(function (button) {
      button.addEventListener("click", function () {
        fetch("/api/audits/" + encodeURIComponent(id) + "/kit/drafts/" + encodeURIComponent(button.getAttribute("data-approve")), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision: "approve" }) })
          .then(function (response) { return response.json(); })
          .then(function (payload) { if (payload.kit) refresh(payload.kit); else status.textContent = "That draft could not be approved."; });
      });
    });
    main.querySelectorAll("[data-hold]").forEach(function (button) {
      button.addEventListener("click", function () {
        fetch("/api/audits/" + encodeURIComponent(id) + "/kit/drafts/" + encodeURIComponent(button.getAttribute("data-hold")), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ decision: "hold" }) })
          .then(function (response) { return response.json(); })
          .then(function (payload) { if (payload.kit) refresh(payload.kit); });
      });
    });
  }

  if (!id) {
    main.innerHTML = "<h1>Start with the reading.</h1><p><a class=\"button\" href=\"/intake/\">Start</a></p>";
    return;
  }
  fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) {
    if (!response.ok) throw new Error("missing");
    return response.json();
  }).then(function (record) {
    if (!record.onboarding) {
      main.innerHTML = "<h1>Start the monthly kit after pricing.</h1><p><a class=\"button\" href=\"/onboarding/?id=" + encodeURIComponent(id) + "\">See the price</a></p>";
      return;
    }
    if (record.kit) { draw(record.kit); return; }
    return fetch("/api/audits/" + encodeURIComponent(id) + "/kit", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(function (response) { return response.json(); }).then(function (payload) {
      if (!payload.kit) throw new Error("kit");
      draw(payload.kit);
    });
  }).catch(function () {
    main.innerHTML = "<h1>We could not open the marketing kit.</h1><p><a class=\"button\" href=\"/onboarding/?id=" + encodeURIComponent(id) + "\">Return to pricing</a></p>";
  });
})();
