"use strict";
(function () {
  const campaigns = {
    dental: {
      kicker: "DENTAL · EMPTY HYGIENE CHAIR RECALL",
      title: "Open chairs<br>this week.",
      body: "A six-month cleaning reminder for patients who are due, with the next hygiene times your office can actually fill.",
      cta: "Book a hygiene visit ›",
      chips: ["Recall text", "Hygiene follow-up", "Review before publishing"],
      tab: "tab-dental"
    },
    trades: {
      kicker: "HVAC / PLUMBING · QUIET TUESDAY TUNE-UPS",
      title: "Fill Tuesday<br>before the rush.",
      body: "A seasonal tune-up offer for homeowners on the routes you already run, sized to the tech hours you have open.",
      cta: "Check Tuesday availability ›",
      chips: ["Local post", "Service follow-up", "Review before publishing"],
      tab: "tab-trades"
    },
    hotel: {
      kicker: "BOUTIQUE HOTEL · PRE-ARRIVAL ROOM & DINING UPGRADES",
      title: "The stay is booked.<br>Raise the ticket.",
      body: "Offer a room upgrade, dinner reservation, or late checkout to guests before they arrive.",
      cta: "See upgrade options ›",
      chips: ["Pre-arrival email", "Guest follow-up", "Review before publishing"],
      tab: "tab-hotel"
    }
  };

  const panel = document.querySelector("#campaign-preview");
  const kicker = document.querySelector("#campaign-kicker");
  const title = document.querySelector("#campaign-title");
  const body = document.querySelector("#campaign-body");
  const cta = document.querySelector("#campaign-cta");
  const chips = document.querySelector("#campaign-chips");
  const tabs = Array.from(document.querySelectorAll(".campaign-tabs [role=tab]"));

  function show(key) {
    const campaign = campaigns[key];
    if (!campaign) return;
    kicker.textContent = campaign.kicker;
    title.innerHTML = campaign.title;
    body.textContent = campaign.body;
    cta.textContent = campaign.cta;
    chips.innerHTML = campaign.chips.map(function (chip) { return "<span>" + chip + "</span>"; }).join("");
    panel.setAttribute("aria-labelledby", campaign.tab);
    tabs.forEach(function (tab) {
      tab.setAttribute("aria-selected", tab.getAttribute("data-campaign") === key ? "true" : "false");
    });
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () { show(tab.getAttribute("data-campaign")); });
  });

  const form = document.querySelector("#hero-audit");
  if (!form) return;
  form.addEventListener("submit", function (event) {
    const url = (form.elements.url.value || "").trim();
    if (!url) return;
    event.preventDefault();
    const website = /^https?:\/\//i.test(url) ? url : "https://" + url;
    fetch("/api/inquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ website: website, source: "homepage" })
    }).catch(function () { /* the audit can still start if inquiry capture is unavailable */ })
      .finally(function () {
        location.href = "/intake/?url=" + encodeURIComponent(url);
      });
  });
})();
