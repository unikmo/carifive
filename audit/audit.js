"use strict";
(function () {
  const main = document.querySelector("#main");
  const params = new URLSearchParams(location.search);
  const stored = CariFiveStore.load();
  const id = params.get("id") || (stored && stored.id);
  function draw(state) {
    if (!state || !state.audit) {
      main.innerHTML = "<p class=\"kicker\">Free reading</p><h1>No reading yet.</h1><p>Start with your website. We keep the reading on this server.</p><p class=\"actions\"><a class=\"button\" href=\"/intake/\">Start the free reading</a></p>";
      return;
    }
    const audit = state.audit;
    const note = state.fetchError ? "<p class=\"hint\">We could not open the website (" + CariFive.escapeHtml(state.fetchError) + "). The questions that needed those pages stay open.</p>" : "";
    main.innerHTML = note + "<p class=\"noprint hint\">Summary, " + audit.summary.pages + " pages. Full audit, " + audit.detailed.pages + " pages. The length follows what we could read. Print each part on its own.</p>" + CariFive.documentHtml(audit.summary) + CariFive.documentHtml(audit.detailed) + "<div class=\"actions noprint\"><button class=\"button quiet\" type=\"button\" id=\"print-summary\">Print the summary</button><button class=\"button quiet\" type=\"button\" id=\"print-detailed\">Print the full audit</button><a class=\"button\" href=\"/checklist/?id=" + encodeURIComponent(state.id || "") + "\">Continue to your checklist</a></div>";
  function printPart(kind) {
    document.body.classList.remove("print-summary", "print-detailed");
    document.body.classList.add(kind === "summary" ? "print-summary" : "print-detailed");
    window.print();
  }
    document.querySelector("#print-summary").addEventListener("click", function () { printPart("summary"); });
    document.querySelector("#print-detailed").addEventListener("click", function () { printPart("detailed"); });
  }
  if (!id) { draw(null); return; }
  fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) {
    if (!response.ok) throw new Error("missing");
    return response.json();
  }).then(function (record) {
    const state = { version: 2, id: record.id, audit: record.audit, submission: record.checklist, brief: record.brief, fetchError: record.fetchError || "" };
    CariFiveStore.save(state);
    draw(state);
  }).catch(function () { draw(stored && stored.id === id ? stored : null); });
})();
