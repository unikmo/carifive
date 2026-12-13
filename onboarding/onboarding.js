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
      }).catch(function () {
        status.textContent = "We could not save that. Try again in a moment.";
      });
    });
  }
  if (!id) {
    slot.innerHTML = "<h1>The price follows your growth brief.</h1><p><a class=\"button\" href=\"/intake/\">Start the free reading</a></p>";
    document.querySelector("#onboarding").hidden = true;
    return;
  }
  Promise.all([
    fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) { if (!response.ok) throw new Error("missing"); return response.json(); }),
    fetch("/pricing.json").then(function (response) { return response.json(); })
  ]).then(function (pair) {
    const record = pair[0];
    if (!record.brief) {
      slot.innerHTML = "<h1>Read your growth brief first.</h1><p><a class=\"button\" href=\"/consulting-brief/?id=" + encodeURIComponent(id) + "\">Open the brief</a></p>";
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
})();