"use strict";
(function () {
  const form = document.querySelector("#intake-form");
  const status = document.querySelector("#intake-status");
  const business = document.querySelector("#business");
  const noWebsite = document.querySelector("#no-website");
  const urlInput = document.querySelector("#url");
  const params = new URLSearchParams(location.search);
  const preset = params.get("business") || params.get("addon") || "";
  if (params.get("url")) urlInput.value = params.get("url");

  function say(message) { status.textContent = message; }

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

  fetch("/catalogue.json").then(function (response) {
    if (!response.ok) throw new Error("list");
    return response.json();
  }).then(function (list) {
    fill(list);
    if (preset && business.value) say(business.selectedOptions[0].textContent + " is selected. A website still gives us pages to read. With no website, we use this kind of business.");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const withoutSite = noWebsite.checked;
      if (withoutSite && !business.value) {
        say("Choose the kind of business. There is no website to read.");
        business.focus();
        return;
      }
      say("Opening the public pages…");
      fetch("/api/audits", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: withoutSite ? "" : urlInput.value, noWebsite: withoutSite, businessType: business.value })
      }).then(function (response) {
        return response.json().then(function (payload) { return { ok: response.ok, payload: payload }; });
      }).then(function (result) {
        const payload = result.payload;
        if (!result.ok && payload.error === "bad-url") {
          say("Enter a website address, or mark that there is no website.");
          urlInput.focus();
          return;
        }
        if (!result.ok && payload.error === "niche-required") {
          const names = (payload.ranked || []).map(function (row) { return row.addon; });
          say(names.length
            ? "That address fits more than one kind of business (" + names.join(", ") + "). Choose one."
            : "That address does not show the kind of business. Choose one from the list.");
          business.focus();
          return;
        }
        if (!result.ok) {
          say("We could not start the reading. Check the address and try again.");
          return;
        }
        CariFiveStore.save({ version: 2, id: payload.id, audit: payload.audit, submission: null, brief: null, fetchError: payload.fetchError || "" });
        location.href = "/audit/?id=" + encodeURIComponent(payload.id);
      }).catch(function () {
        say("The reading service is not available. Start it with npm start and try again.");
      });
    });
  }).catch(function () {
    say("The list of businesses did not load. Reload this page.");
  });

  noWebsite.addEventListener("change", function () {
    urlInput.disabled = noWebsite.checked;
    if (noWebsite.checked) urlInput.value = "";
  });
})();