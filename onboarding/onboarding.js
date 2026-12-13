"use strict";
(function () {
  const slot = document.querySelector("#pricing-slot");
  const form = document.querySelector("#onboarding-form");
  const status = document.querySelector("#onboard-status");
  const state = CariFiveStore.load();
  if (!state || !state.audit || !state.brief) {
    slot.innerHTML = "<h1>Pricing follows the consulting brief.</h1><p><a class=\"button\" href=\"/intake/\">Start the intake</a></p>";
    document.querySelector("#onboarding").hidden = true;
    return;
  }
  fetch("/pricing.json").then(function (response) {
    if (!response.ok) throw new Error("pricing");
    return response.json();
  }).then(function (pricing) {
    const check = CariFive.validatePricing(pricing);
    if (!check.ok) {
      slot.innerHTML = "<h1>The pricing file does not balance.</h1><p>" + CariFive.escapeHtml(check.errors.join(" ")) + "</p>";
      document.querySelector("#onboarding").hidden = true;
      return;
    }
    slot.innerHTML = CariFive.pricingHtml(pricing, state.audit.niche);
    const business = form.elements.business;
    if (!business.value) business.value = (state.submission && state.submission.answers.businessName) || state.audit.niche.addon;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const plan = form.elements.plan.value;
      const price = CariFive.priceFor(pricing, state.audit.niche.slug);
      const record = {
        contact: form.elements.contact.value.trim(),
        email: form.elements.email.value.trim(),
        business: business.value.trim(),
        niche: state.audit.niche.addon,
        plan: plan,
        amount: plan === "annual" ? price.annual.amount : price.introMonthly,
        currency: "EUR",
        modelAccess: "Customer brings their own model access.",
        tokensIncluded: false,
        cancel: price.annual.cancel,
        paymentCollected: false
      };
      if (!record.contact || !record.email || !record.business) {
        status.textContent = "Name, email, and business are required.";
        return;
      }
      state.onboarding = record;
      CariFiveStore.save(state);
      const confirmation = document.querySelector("#confirmation");
      confirmation.hidden = false;
      confirmation.innerHTML = "<h2>Onboarding record</h2><p>" + CariFive.escapeHtml(record.business) + " · " + CariFive.escapeHtml(record.niche) + "</p><p>" + (plan === "annual" ? "Annual support, pay 9 months and use 12, " : "Introductory monthly support, ") + CariFive.formatEUR(record.amount) + ".</p><p>" + CariFive.escapeHtml(record.modelAccess) + " Tokens are not included.</p><p>" + CariFive.escapeHtml(record.cancel) + " Card payment is not taken on this page.</p>";
      status.textContent = "Saved in this browser. Nothing was sent to a server.";
      confirmation.scrollIntoView();
    });
  }).catch(function () {
    slot.innerHTML = "<h1>Pricing did not load.</h1>";
    document.querySelector("#onboarding").hidden = true;
  });
})();
