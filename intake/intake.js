"use strict";
(function () {
  const choice = document.querySelector("#site-choice");
  const siteForm = document.querySelector("#site-form");
  const offlineForm = document.querySelector("#offline-form");
  const ready = document.querySelector("#checklist-ready");
  const urlInput = document.querySelector("#url");
  const business = document.querySelector("#business");
  const city = document.querySelector("#city");
  const siteStatus = document.querySelector("#site-status");
  const offlineStatus = document.querySelector("#offline-status");
  const params = new URLSearchParams(location.search);
  const preset = params.get("business") || params.get("addon") || "";
  if (params.get("url")) urlInput.value = params.get("url");

  function fill(list) {
    const industries = [];
    list.entries.forEach(function (entry) {
      if (industries.indexOf(entry.industry) === -1) industries.push(entry.industry);
    });
    industries.forEach(function (industry) {
      const group = document.createElement("optgroup");
      group.label = industry;
      list.entries.filter(function (entry) { return entry.industry === industry; }).forEach(function (entry) {
        const option = document.createElement("option");
        option.value = CariFive.slugOf(entry);
        option.textContent = entry.addon;
        group.appendChild(option);
      });
      business.appendChild(group);
    });
    if (preset && CariFive.entryBySlug(list, preset)) business.value = preset;
  }

  function show(which) {
    choice.hidden = which !== "choice";
    siteForm.hidden = which !== "site";
    offlineForm.hidden = which !== "offline";
    ready.hidden = which !== "ready";
  }

  function offerChecklist(payload) {
    document.querySelector("#offline-campaigns").innerHTML = CariFiveMarketing.sampleHtml(payload.audit);
    const state = { version: 2, id: payload.id, audit: payload.audit, submission: null, brief: null, fetchError: payload.fetchError || "" };
    CariFiveStore.save(state);
    const model = payload.audit.checklist || CariFive.checklistFromAudit(payload.audit);
    const html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>Checklist</title></head><body>" + CariFive.checklistHtml(model) + "</body></html>";
    const htmlLink = document.querySelector("#download-html");
    const jsonLink = document.querySelector("#download-json");
    htmlLink.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    jsonLink.href = URL.createObjectURL(new Blob([CariFive.checklistFile(payload.audit, CariFive.checklistAnswers(payload.audit))], { type: "application/json" }));
    document.querySelector("#upload-next").href = "/checklist/?id=" + encodeURIComponent(payload.id);
    show("ready");
  }

  function startAudit(body, status) {
    status.textContent = "Reading your business information…";
    const button = status.closest("form").querySelector("button[type=submit]");
    if (button.disabled) return Promise.resolve(null);
    button.disabled = true;
    return fetch("/api/audits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.json().then(function (payload) { return { ok: response.ok, payload: payload }; });
    }).then(function (result) {
      if (!result.ok && result.payload.error === "bad-url") {
        status.textContent = "Enter a website address.";
        return null;
      }
      if (!result.ok) {
        status.textContent = "We could not start the reading. Try again.";
        return null;
      }
      return result.payload;
    }).catch(function () {
      status.textContent = "The reading service is not available right now. Try again in a moment.";
      return null;
    }).finally(function () { button.disabled = false; });
  }

  document.querySelector("#has-site").addEventListener("click", function () {
    show("site");
    urlInput.focus();
  });
  document.querySelector("#no-site").addEventListener("click", function () {
    show("offline");
    business.focus();
  });

  siteForm.addEventListener("submit", function (event) {
    event.preventDefault();
    const url = urlInput.value.trim();
    if (!url) return;
    const normalized = /^https?:\/\//i.test(url) ? url : "https://" + url;
    startAudit({ url: normalized, noWebsite: false, businessType: preset }, siteStatus).then(function (payload) {
      if (!payload) return;
      CariFiveStore.save({ version: 2, id: payload.id, audit: payload.audit, submission: null, brief: null, fetchError: payload.fetchError || "" });
      location.href = "/audit/?id=" + encodeURIComponent(payload.id);
    });
  });

  function startOffline() {
    if (!business.value) {
      offlineStatus.textContent = "Choose the kind of business.";
      business.focus();
      return;
    }
    if (!city.value.trim()) { offlineStatus.textContent = "Enter the city or area you serve."; city.focus(); return; }
    startAudit({ url: "", noWebsite: true, businessType: business.value, city: city.value.trim() }, offlineStatus).then(function (payload) {
      if (payload) offerChecklist(payload);
    });
  }

  offlineForm.addEventListener("submit", function (event) {
    event.preventDefault();
    startOffline();
  });
  if (params.get("mode") === "no-website") { show("offline"); business.focus(); }
  if (params.get("url")) { show("site"); siteForm.requestSubmit(); }

  fetch("/catalogue.json").then(function (response) {
    if (!response.ok) throw new Error("list");
    return response.json();
  }).then(fill).catch(function () {
    offlineStatus.textContent = "The list of businesses did not load. Reload this page.";
  });
})();
