"use strict";
(function () {
  const main = document.querySelector("#main");
  const params = new URLSearchParams(location.search);
  const stored = CariFiveStore.load();
  const id = params.get("id") || (stored && stored.id);

  function download(name, type, body) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([body], { type: type }));
    link.download = name;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function draw(state) {
    if (!state || !state.audit) {
      main.innerHTML = "<h1>Start with the reading.</h1><p class=\"actions\"><a class=\"button\" href=\"/intake/\">Start</a></p>";
      return;
    }
    const audit = state.audit;
    if(audit.managed?.version!=="executive-audit-v2" || audit.summary?.executiveVersion!=="executive-audit-v2") {
      // Preserve older customer records and checklist links, but never present
      // an inventory of scraped text as a completed strategy audit.
      main.innerHTML='<h1>Refresh your executive audit</h1><p>This record predates the new strategy and conversion audit. It is not a completed executive report.</p><div class="actions"><a class="button" href="/intake/">Generate a fresh audit</a><a class="button quiet" href="/checklist/?id='+encodeURIComponent(state.id||"")+'">Open existing checklist</a></div>';
      return;
    }

    const note = state.fetchError
      ? "<p class=\"hint\">We could not open that website. The reading says what could not be read.</p>"
      : (!audit.url ? "<p class=\"hint\">There is no website on this reading. It uses the kind of business you chose.</p>" : "");
    main.innerHTML = note + CariFive.documentHtml(audit.summary)
      + "<div class=\"actions noprint\">"
      + (audit.managed ? "<a class=\"button quiet\" href=\"/api/audits/"+encodeURIComponent(state.id)+"/documents/summary.pdf\">Summary PDF</a><a class=\"button quiet\" href=\"/api/audits/"+encodeURIComponent(state.id)+"/documents/detailed.pdf\">Full audit PDF</a>" : "")
      + "<button class=\"button quiet\" type=\"button\" id=\"download-summary\">Printable summary</button>"
      + "<button class=\"button quiet\" type=\"button\" id=\"download-detailed\">Printable full audit</button>"
      + "<a class=\"button\" href=\"/checklist/?id=" + encodeURIComponent(state.id || "") + "\">Step 2: Smart setup</a>"
      + "</div>"
      + "<details class=\"noprint\"><summary>Detailed audit</summary>" + CariFive.documentHtml(audit.detailed) + "</details>";
    function downloadDocument(name, doc) {
      fetch("/journey/document.css").then(function (response) { return response.text(); }).then(function (css) {
        download(name, "text/html", CariFive.documentFile(doc, css));
      });
    }
    document.querySelector("#download-summary").addEventListener("click", function () {
      downloadDocument("executive-summary.html", audit.summary);
    });
    document.querySelector("#download-detailed").addEventListener("click", function () {
      downloadDocument("executive-detailed-audit.html", audit.detailed);
    });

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
