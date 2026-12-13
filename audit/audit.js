"use strict";
(function () {
  const main = document.querySelector("#main");
  const state = CariFiveStore.load();
  if (!state || !state.audit) {
    main.innerHTML = "<p class=\"kicker\">Stage 1</p><h1>No audit in this browser yet.</h1><p>The public-evidence audit is built from the intake on this device. It is not stored on a server.</p><p class=\"actions\"><a class=\"button\" href=\"/intake/\">Start the intake</a></p>";
    return;
  }
  const audit = state.audit;
  main.innerHTML = "<p class=\"noprint hint\">Summary / Decision brief, " + audit.summary.pages + " pages. Detailed audit, " + audit.detailed.pages + " pages. Length follows the evidence. Print each part on its own.</p>" + CariFive.documentHtml(audit.summary) + CariFive.documentHtml(audit.detailed) + "<div class=\"actions noprint\"><button class=\"button quiet\" type=\"button\" id=\"print-summary\">Print summary</button><button class=\"button quiet\" type=\"button\" id=\"print-detailed\">Print detailed audit</button><a class=\"button\" href=\"/checklist/\">Continue to the checklist</a></div>";
  function printPart(kind) {
    document.body.classList.remove("print-summary", "print-detailed");
    document.body.classList.add(kind === "summary" ? "print-summary" : "print-detailed");
    window.print();
  }
  document.querySelector("#print-summary").addEventListener("click", function () { printPart("summary"); });
  document.querySelector("#print-detailed").addEventListener("click", function () { printPart("detailed"); });
})();
