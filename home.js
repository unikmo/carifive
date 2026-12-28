"use strict";
(function () {
  const panel = document.querySelector("#campaign-preview");
  const kicker = document.querySelector("#campaign-kicker");
  const title = document.querySelector("#campaign-title");
  const hook = document.querySelector("#campaign-hook");
  const offer = document.querySelector("#campaign-offer");
  const draft = document.querySelector("#campaign-draft");
  const pills = document.querySelector("#campaign-pills");
  const search = document.querySelector("#campaign-search");
  const shuffle = document.querySelector("#campaign-shuffle");
  const winning = document.querySelector("#winning-grid");
  let book = null;
  let current = null;
  let category = "Local Services";

  function show(playbook) {
    if (!playbook) return;
    current = playbook;
    category = playbook.category;
    if (search && document.activeElement !== search) search.value = "";
    kicker.textContent = playbook.name.toUpperCase() + " · " + playbook.angleTitle.toUpperCase();
    title.textContent = playbook.angleTitle;
    hook.textContent = playbook.hook;
    offer.textContent = playbook.firstOffer;
    draft.textContent = playbook.sampleDraft;
    Array.from(pills.querySelectorAll("button")).forEach(function (button) {
      button.setAttribute("aria-selected", button.getAttribute("data-category") === category ? "true" : "false");
    });
  }

  function inCategory(name) {
    return CariFivePlaybooks.list(book).filter(function (item) { return item.category === name; });
  }

  function renderWinning() {
    const featured = ["dentistry", "hvac", "boutique-hotels", "locksmith", "plumbing", "roofing", "accounting-firms", "mortgage-brokers", "transportation"];
    winning.innerHTML = featured.map(function (slug) {
      const item = CariFivePlaybooks.bySlug(book, slug);
      if (!item) return "";
      return '<button type="button" class="step winning-card" data-slug="' + item.slug + '"><small>' + CariFivePlaybooks.escapeHtml(item.name) + '</small><h3>' + CariFivePlaybooks.escapeHtml(item.angleTitle) + '</h3><p>' + CariFivePlaybooks.escapeHtml(item.hook) + "</p></button>";
    }).join("");
    winning.querySelectorAll("[data-slug]").forEach(function (button) {
      button.addEventListener("click", function () {
        show(CariFivePlaybooks.bySlug(book, button.getAttribute("data-slug")));
        panel.scrollIntoView({ block: "nearest" });
      });
    });
  }

  function boot(payload) {
    book = payload;
    pills.innerHTML = book.categories.map(function (name) {
      return '<button type="button" role="tab" data-category="' + CariFivePlaybooks.escapeHtml(name) + '">' + CariFivePlaybooks.escapeHtml(name) + "</button>";
    }).join("");
    pills.querySelectorAll("button").forEach(function (button) {
      button.addEventListener("click", function () {
        const group = inCategory(button.getAttribute("data-category"));
        show(group[0]);
      });
    });
    shuffle.addEventListener("click", function () {
      const all = CariFivePlaybooks.list(book);
      let next = all[Math.floor(Math.random() * all.length)];
      if (current && all.length > 1) {
        while (next.slug === current.slug) next = all[Math.floor(Math.random() * all.length)];
      }
      show(next);
    });
    search.addEventListener("input", function () {
      const query = search.value.trim().toLowerCase();
      if (!query) return;
      const hit = CariFivePlaybooks.list(book).find(function (item) {
        return (item.name + " " + item.angleTitle + " " + item.category).toLowerCase().indexOf(query) !== -1;
      });
      if (hit) show(hit);
    });
    renderWinning();
    show(CariFivePlaybooks.bySlug(book, "dentistry"));
  }

  fetch("/playbooks.json").then(function (response) {
    if (!response.ok) throw new Error("playbooks");
    return response.json();
  }).then(boot).catch(function () {
    hook.textContent = "Playbooks could not be loaded. Reload this page.";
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
