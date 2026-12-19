"use strict";
(function () {
  const main = document.querySelector("#main");
  const params = new URLSearchParams(location.search);
  const stored = CariFiveStore.load();
  const id = params.get("id") || (stored && stored.id);
  function draw(state) {
    if (!state || !state.audit) {
      main.innerHTML = "<h1>Start with the reading.</h1><p><a class=\"button\" href=\"/intake/\">Start</a></p>";
      return;
    }
    if (!state.submission) {
      main.innerHTML = "<h1>Send the checklist first.</h1><p class=\"actions\"><a class=\"button\" href=\"/checklist/?id=" + encodeURIComponent(state.id) + "\">Open the checklist</a></p>";
      return;
    }
    if (!state.brief) {
      main.innerHTML = "<h1>The checklist needs a goal.</h1><p><a class=\"button\" href=\"/checklist/?id=" + encodeURIComponent(state.id) + "\">Return to the checklist</a></p>";
      return;
    }
    main.innerHTML = CariFive.briefHtml(state.brief) + "<div class=\"actions noprint\"><a class=\"button\" href=\"/onboarding/?id=" + encodeURIComponent(state.id) + "\">See the yearly price and start</a></div>";
  }
  if (!id) { draw(null); return; }
  fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) {
    if (!response.ok) throw new Error("missing");
    return response.json();
  }).then(function (record) {
    if (record.checklist && !record.brief) {
      return fetch("/api/audits/" + encodeURIComponent(id) + "/brief", { method: "POST" }).then(function (response) {
        return response.json().then(function (payload) {
          record.brief = payload.brief || null;
          return record;
        });
      });
    }
    return record;
  }).then(function (record) {
    const state = { version: 2, id: record.id, audit: record.audit, submission: record.checklist, brief: record.brief };
    CariFiveStore.save(state);
    draw(state);
  }).catch(function () { draw(stored); });
})();