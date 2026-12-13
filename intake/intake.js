"use strict";
(function () {
  const form = document.querySelector("#intake-form");
  const status = document.querySelector("#intake-status");
  const addon = document.querySelector("#addon");
  const noWebsite = document.querySelector("#no-website");
  const urlInput = document.querySelector("#url");
  const preset = new URLSearchParams(location.search).get("addon") || "";

  function say(message) { status.textContent = message; }

  function fill(catalogue) {
    const industries = [];
    catalogue.entries.forEach(function (entry) {
      if (industries.indexOf(entry.industry) === -1) industries.push(entry.industry);
    });
    industries.forEach(function (industry) {
      const group = document.createElement("optgroup");
      group.label = industry;
      catalogue.entries.filter(function (entry) { return entry.industry === industry; }).forEach(function (entry) {
        const option = document.createElement("option");
        option.value = CariFive.slugOf(entry);
        option.textContent = entry.addon;
        group.appendChild(option);
      });
      addon.appendChild(group);
    });
    if (preset && CariFive.entryBySlug(catalogue, preset)) addon.value = preset;
  }

  fetch("/catalogue.json").then(function (response) {
    if (!response.ok) throw new Error("catalogue");
    return response.json();
  }).then(function (catalogue) {
    fill(catalogue);
    if (preset && addon.value) say("The link names " + addon.selectedOptions[0].textContent + ". A website address is still the public record. With no website, the audit uses this add-on.");
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      const withoutSite = noWebsite.checked;
      if (withoutSite && !addon.value) {
        say("Choose an add-on. There is no website address to identify one.");
        addon.focus();
        return;
      }
      const result = CariFive.createAudit({
        catalogue: catalogue,
        url: withoutSite ? "" : urlInput.value,
        noWebsite: withoutSite,
        addonSlug: addon.value
      });
      if (result.error === "bad-url") {
        say("Enter a website address, or mark that there is no website.");
        urlInput.focus();
        return;
      }
      if (result.error === "niche-required") {
        const names = (result.ranked || []).map(function (row) { return row.addon; });
        say(names.length
          ? "The address matches more than one add-on (" + names.join(", ") + "). Choose one from the list."
          : "The address does not identify an add-on. Choose one from the list.");
        addon.focus();
        return;
      }
      CariFiveStore.save({ version: 1, audit: result.audit, submission: null, brief: null, onboarding: null });
      location.href = "/audit/";
    });
  }).catch(function () {
    say("The add-on catalogue did not load. Reload this page and try again.");
  });

  noWebsite.addEventListener("change", function () {
    urlInput.disabled = noWebsite.checked;
    if (noWebsite.checked) urlInput.value = "";
  });
})();
