"use strict";
(function () {
  const slot = document.querySelector("#pricing-slot");
  const form = document.querySelector("#onboarding-form");
  const status = document.querySelector("#onboard-status");
  const params = new URLSearchParams(location.search);
  const stored = CariFiveStore.load();
  const id = params.get("id") || params.get("audit") || (stored && stored.id);
  function showPricing(record, pricing, config) {
    slot.innerHTML = CariFive.pricingHtml(pricing, record.audit.niche);
    const business = form.elements.business;
    const button=form.querySelector("button[type=submit]");
    const locationsField=document.querySelector("#locations-field");
    const total=document.querySelector("#order-total");
    if (!business.value) business.value = (record.checklist && record.checklist.answers.businessName) || record.audit.niche.addon;
    function currentQuote() {
      const plan=form.elements.plan.value;
      return CariFive.billingQuote(pricing,plan,plan==="team"||plan==="enterprise"?form.elements.locations.value:1,record.audit.niche.slug);
    }
    function updateQuote() {
      const plan=form.elements.plan.value;
      locationsField.hidden = plan!=="team"&&plan!=="enterprise";
      const quote=currentQuote();
      if (quote.error) {total.textContent="Enter a valid location count.";button.disabled=true;return;}
      button.disabled=false;
      const inquiry=quote.quoteOnly || quote.plan==="team"&&!config.teamCheckoutReady;
      total.textContent=quote.quoteOnly?"Custom quote — no payment":CariFive.formatEUR(quote.amount)+" / "+quote.interval+" — billed upfront"+(quote.extraLocations?" ("+quote.extraLocations+" extra locations)":"")+(inquiry?" · subject to team onboarding":"");
      button.textContent=inquiry?"Request team onboarding":config.billingReady?"Continue to secure payment":"Save details (payments not active)";
    }
    form.addEventListener("change",updateQuote);
    form.elements.locations.addEventListener("input",updateQuote);
    updateQuote();
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      const quote=currentQuote();
      if (quote.error || button.disabled) return;
      button.disabled=true;
      status.textContent="Saving your selection…";
      const details={
        auditId:record.id,contact:form.elements.contact.value.trim(),email:form.elements.email.value.trim(),
        business:business.value.trim(),plan:quote.plan,locations:quote.locations
      };
      try {
        const savedResponse=await fetch("/api/onboarding",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(details)});
        const saved=await savedResponse.json();
        if (!savedResponse.ok || !saved.onboarding) throw new Error(saved.error==="already-subscribed"?"You already have a subscription. Contact support to make changes.":"Could not save your details.");
        const sessionResponse=await fetch("/api/checkout",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(details)});
        const session=await sessionResponse.json();
        if (!sessionResponse.ok) throw new Error("Checkout is unavailable. Nothing has been charged.");
        if (session.mode==="stripe" && session.url) {location.href=session.url;return;}
        const confirmation=document.querySelector("#confirmation");
        confirmation.hidden=false;
        const heading=session.mode==="quote"?"Team onboarding request recorded":session.mode==="demo"?"Test checkout — no money collected":"Details saved — payments not active";
        const amount=quote.quoteOnly?"Custom quote":CariFive.formatEUR(quote.amount)+" per "+quote.interval;
        confirmation.innerHTML="<h2>"+heading+"</h2><p>"+CariFive.escapeHtml(amount)+"</p><p>No card payment was collected. "+(session.mode==="quote"?"Your team scope needs confirmation before payment.":"Your subscription is not active.")+"</p>";
        status.textContent="Saved. No payment collected.";
        if(session.mode==="demo") {
          const link=document.createElement("p");
          link.innerHTML='<a class="button" href="/kit/?id='+encodeURIComponent(record.id)+'">Open demo marketing kit</a>';
          confirmation.appendChild(link);
        }
      } catch(error) {status.textContent=error.message||"Could not continue. No payment was collected by this page.";}
      finally {button.disabled=false;}
    });
  }
  if (!id) {
    slot.innerHTML = "<h1>Start with the reading.</h1><p><a class=\"button\" href=\"/intake/\">Start</a></p>";
    document.querySelector("#onboarding").hidden = true;
    return;
  }
  Promise.all([
    fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) { if (!response.ok) throw new Error("missing"); return response.json(); }),
    fetch("/pricing.json").then(function (response) { return response.json(); }),
    fetch("/api/config").then(function (response) { return response.json(); })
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
    showPricing(record, pair[1], pair[2] || {});
    if (record.onboarding && record.onboarding.business) {
      const saved = record.onboarding;
      form.elements.contact.value = saved.contact || "";
      form.elements.email.value = saved.email || "";
      form.elements.business.value = saved.business || "";
      if (saved.plan) form.elements.plan.value = saved.plan;
      if(saved.locations) form.elements.locations.value = saved.locations;
      form.dispatchEvent(new Event("change"));
      const confirmation = document.querySelector("#confirmation");
      confirmation.hidden = false;
      const paid = saved.paid && saved.paymentCollected;
      confirmation.innerHTML="<h2>"+(paid?"Subscription active":params.get("cancelled")?"Payment cancelled":params.get("session_id")?"Confirming payment":"Details saved")+"</h2><p>"+(saved.amount==null?"Custom quote":CariFive.formatEUR(saved.amount)+" per "+(saved.interval||"month"))+"</p><p>"+(paid?"Paid and confirmed.":"No paid access until payment is confirmed.")+"</p>";
      if(paid) { confirmation.innerHTML+='<p><a class="button" href="/kit/?id='+encodeURIComponent(record.id)+'">Open your marketing kit</a></p>';form.hidden=true; }

    }
  }).catch(function () {
    slot.innerHTML = "<h1>We could not load the price.</h1>";
    document.querySelector("#onboarding").hidden = true;
  });

})();
