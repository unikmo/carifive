"use strict";
(function () {
  const kicker = document.querySelector("#campaign-kicker");
  const hook = document.querySelector("#campaign-hook");
  const draft = document.querySelector("#campaign-draft");
  const search = document.querySelector("#campaign-search");
  const next = document.querySelector("#campaign-next");
  const list = document.querySelector("#campaign-trades");
  let book = null;
  let index = 0;

  function twoSentences(text) {
    const parts = String(text || "").match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
    return parts.slice(0, 2).join(" ").replace(/\s+/g, " ").trim();
  }

  function show(playbook) {
    if (!playbook) return;
    const all = CariFivePlaybooks.list(book);
    index = Math.max(0, all.findIndex(function (item) { return item.slug === playbook.slug; }));
    kicker.textContent = playbook.name;
    hook.textContent = playbook.hook;
    draft.textContent = twoSentences(playbook.sampleDraft);
    if (search && document.activeElement !== search) search.value = playbook.name;
  }

  function findTrade(query) {
    const needle = String(query || "").trim().toLowerCase();
    if (!needle) return null;
    const all = CariFivePlaybooks.list(book);
    return all.find(function (item) { return item.name.toLowerCase() === needle; })
      || all.find(function (item) { return (item.name + " " + item.angleTitle).toLowerCase().indexOf(needle) !== -1; })
      || null;
  }

  fetch("/playbooks.json").then(function (response) {
    if (!response.ok) throw new Error("playbooks");
    return response.json();
  }).then(function (payload) {
    book = payload;
    const all = CariFivePlaybooks.list(book);
    list.innerHTML = all.map(function (item) {
      return '<option value="' + CariFivePlaybooks.escapeHtml(item.name) + '"></option>';
    }).join("");
    show(CariFivePlaybooks.bySlug(book, "dentistry") || all[0]);
    next.addEventListener("click", function () {
      if (!all.length) return;
      show(all[(index + 1) % all.length]);
    });
    search.addEventListener("input", function () {
      const hit = findTrade(search.value);
      if (hit) show(hit);
    });
    search.addEventListener("change", function () {
      const hit = findTrade(search.value);
      if (hit) show(hit);
    });
  }).catch(function () {
    hook.textContent = "Campaign examples could not be loaded. Reload this page.";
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
