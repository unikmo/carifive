"use strict";
(function () {
  const slot = document.querySelector("#pricing-slot");
  const form = document.querySelector("#onboarding-form");
  const status = document.querySelector("#onboard-status");
  const params = new URLSearchParams(location.search);
  const stored = CariFiveStore.load();
  const id = params.get("id") || params.get("audit") || (stored && stored.id);
  function showPricing(record, pricing) {
    slot.innerHTML = CariFive.pricingHtml(pricing, record.audit.niche);
    const business = form.elements.business;
    if (!business.value) business.value = (record.checklist && record.checklist.answers.businessName) || record.audit.niche.addon;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const plan = form.elements.plan.value;
      const details = {
        auditId: record.id,
        contact: form.elements.contact.value.trim(),
        email: form.elements.email.value.trim(),
        business: business.value.trim(),
        plan: plan,
        origin: location.origin
      };
      if (!details.contact || !details.email || !details.business) {
        status.textContent = "Name, email, and business are required.";
        return;
      }
      fetch("/api/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(details)
      }).then(function (response) { return response.json(); }).then(function (saved) {
        return fetch("/api/checkout", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(details)
        }).then(function (response) { return response.json(); }).then(function (session) {
          return { saved: saved, session: session };
        });
      }).then(function (result) {
        if (result.session.mode === "stripe" && result.session.url) {
          location.href = result.session.url;
          return;
        }
        const recordText = result.saved.onboarding;
        const confirmation = document.querySelector("#confirmation");
        confirmation.hidden = false;
        confirmation.innerHTML = "<h2>You are on the list</h2><p>" + CariFive.escapeHtml(recordText.business) + " · " + CariFive.escapeHtml(recordText.niche) + "</p><p>" + (plan === "annual" ? "Yearly support, pay 9 months and use 12, " : "Monthly support, ") + CariFive.formatEUR(recordText.amount) + ".</p><p>" + CariFive.escapeHtml(recordText.modelAccess) + " Tokens are not included.</p><p>" + CariFive.escapeHtml(recordText.cancel) + " Card payment is not taken until Stripe is connected. This record is saved here.</p>";
        status.textContent = "Saved. Payment is in demo mode until Stripe keys are set.";
        showModelAccess(record.id);
        const kitLink = document.createElement("p");
        kitLink.innerHTML = "<a class=\"button\" href=\"/kit/?id=" + encodeURIComponent(record.id) + "\">Open the monthly marketing kit</a>";
        confirmation.appendChild(kitLink);
      }).catch(function () {
        status.textContent = "We could not save that. Try again in a moment.";
      });
    });
  }
  if (!id) {
    slot.innerHTML = "<h1>Start with the reading.</h1><p><a class=\"button\" href=\"/intake/\">Start</a></p>";
    document.querySelector("#onboarding").hidden = true;
    return;
  }
  Promise.all([
    fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) { if (!response.ok) throw new Error("missing"); return response.json(); }),
    fetch("/pricing.json").then(function (response) { return response.json(); })
  ]).then(function (pair) {
    const record = pair[0];
    if (!record.brief) {
      slot.innerHTML = "<h1>Read your marketing plan first.</h1><p><a class=\"button\" href=\"/consulting-brief/?id=" + encodeURIComponent(id) + "\">Open the plan</a></p>";
      document.querySelector("#onboarding").hidden = true;
      return;
    }
    const check = CariFive.validatePricing(pair[1]);
    if (!check.ok) {
      slot.innerHTML = "<h1>The price file does not balance.</h1>";
      document.querySelector("#onboarding").hidden = true;
      return;
    }
    showPricing(record, pair[1]);
    if (record.onboarding) showModelAccess(record.id);
    if (record.onboarding && record.onboarding.business) {
      const saved = record.onboarding;
      form.elements.contact.value = saved.contact || "";
      form.elements.email.value = saved.email || "";
      form.elements.business.value = saved.business || "";
      if (saved.plan) form.elements.plan.value = saved.plan;
      const confirmation = document.querySelector("#confirmation");
      confirmation.hidden = false;
      confirmation.innerHTML = "<h2>You are on the list</h2><p>" + CariFive.escapeHtml(saved.business) + " · " + CariFive.escapeHtml(saved.niche) + "</p><p>" + (saved.plan === "annual" ? "Yearly support, pay 9 months and use 12, " : "Monthly support, ") + CariFive.formatEUR(saved.amount) + ".</p><p>Tokens are not included. " + CariFive.escapeHtml(saved.cancel || "") + "</p>";
    }
  }).catch(function () {
    slot.innerHTML = "<h1>We could not load the price.</h1>";
    document.querySelector("#onboarding").hidden = true;
  });

  const models = { openai: "gpt-4o-mini", anthropic: "claude-sonnet-4-5", xai: "grok-3", custom: "" };
  function showModelAccess(auditId) {
    const section = document.querySelector("#model-access");
    const form = document.querySelector("#model-form");
    const status = document.querySelector("#model-status");
    const endpointField = document.querySelector("#endpoint-field");
    section.hidden = false;
    function paint(connection) {
      if (!connection || !connection.connected) {
        status.textContent = "No key saved yet.";
        return;
      }
      const checked = connection.verified ? "Checked and working." : "Saved. Not checked yet.";
      status.textContent = connection.providerLabel + ", model " + connection.model + ", key ending " + connection.last4 + ". " + checked;
    }
    function syncProvider() {
      const provider = form.elements.provider.value;
      endpointField.hidden = provider !== "custom";
      if (!form.elements.model.value || Object.values(models).indexOf(form.elements.model.value) !== -1) {
        form.elements.model.value = models[provider];
      }
    }
    form.elements.provider.addEventListener("change", syncProvider);
    syncProvider();
    fetch("/api/byot/" + encodeURIComponent(auditId)).then(function (response) { return response.json(); }).then(paint).catch(function () { status.textContent = "We could not load the connection."; });
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      fetch("/api/byot", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          auditId: auditId,
          provider: form.elements.provider.value,
          model: form.elements.model.value,
          endpoint: form.elements.endpoint.value,
          apiKey: form.elements.apiKey.value
        })
      }).then(function (response) { return response.json().then(function (body) { return { ok: response.ok, body: body }; }); }).then(function (result) {
        if (!result.ok) { status.textContent = result.body.message || "We could not save that key."; return; }
        form.elements.apiKey.value = "";
        paint(result.body);
      }).catch(function () { status.textContent = "We could not save that key."; });
    });
    document.querySelector("#test-key").addEventListener("click", function () {
      fetch("/api/byot/" + encodeURIComponent(auditId) + "/test", { method: "POST" }).then(function (response) {
        return response.json().then(function (body) { return { ok: response.ok, body: body }; });
      }).then(function (result) {
        const detail = result.body.message || (result.ok ? "The key works." : "That key was not accepted.");
        if (result.body.connection) paint(result.body.connection);
        if (!result.ok) status.textContent = detail;
      }).catch(function () { status.textContent = "We could not reach that model service."; });
    });
    document.querySelector("#remove-key").addEventListener("click", function () {
      fetch("/api/byot/" + encodeURIComponent(auditId), { method: "DELETE" }).then(function (response) { return response.json(); }).then(function () {
        form.elements.apiKey.value = "";
        paint({ connected: false });
      }).catch(function () { status.textContent = "We could not remove the key."; });
    });
  }
})();