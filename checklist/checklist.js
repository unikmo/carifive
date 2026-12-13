"use strict";
(function () {
  const main = document.querySelector("#main");
  const state = CariFiveStore.load();
  if (!state || !state.audit) {
    main.innerHTML = "<h1>The checklist follows the audit.</h1><p><a class=\"button\" href=\"/intake/\">Start the intake</a></p>";
    return;
  }
  const model = CariFive.checklistFromAudit(state.audit);
  main.innerHTML = "<p class=\"kicker\">Stage 2 · Checklist</p><h1>Goals, corrections, and your copy of the audit.</h1>" + CariFive.checklistHtml(model) + "<p id=\"check-status\" class=\"status\" role=\"status\"></p><div class=\"actions\"><button class=\"button\" type=\"button\" id=\"submit-checklist\">Submit checklist</button><button class=\"button quiet\" type=\"button\" id=\"download-checklist\">Download checklist</button><label class=\"button quiet\">Upload completed checklist<input id=\"upload-checklist\" type=\"file\" accept=\"application/json,.json\" hidden></label></div>";
  const status = document.querySelector("#check-status");

  function answersFromForm() {
    const corrections = {};
    model.corrections.forEach(function (row) {
      corrections[row.id] = document.querySelector("[name=\"correction-" + row.id + "\"]").value;
    });
    return {
      businessName: document.querySelector("[name=\"businessName\"]").value,
      website: document.querySelector("[name=\"website\"]").value,
      niche: document.querySelector("[name=\"niche\"]").value,
      geography: document.querySelector("[name=\"geography\"]").value,
      goals: document.querySelector("[name=\"goals\"]").value,
      constraints: document.querySelector("[name=\"constraints\"]").value,
      corrections: corrections
    };
  }

  function finish(result) {
    if (result.error === "goals-required") {
      status.textContent = "Write what you want this year. The red example is not an answer.";
      document.querySelector("[name=\"goals\"]").focus();
      return;
    }
    if (result.error === "example-goal") {
      status.textContent = "That goal is the red example. Replace it with your own words.";
      document.querySelector("[name=\"goals\"]").focus();
      return;
    }
    if (result.error === "bad-file") {
      status.textContent = "That file is not a CariFive checklist.";
      return;
    }
    if (result.error === "wrong-audit") {
      status.textContent = "That checklist belongs to a different audit. Build the audit again, or upload the file that matches this one.";
      return;
    }
    state.submission = result.submission;
    state.brief = null;
    CariFiveStore.save(state);
    location.href = "/consulting-brief/";
  }

  document.querySelector("#submit-checklist").addEventListener("click", function () {
    finish(CariFive.submitChecklist(state.audit, answersFromForm(), "form"));
  });
  document.querySelector("#download-checklist").addEventListener("click", function () {
    const blob = new Blob([CariFive.checklistFile(state.audit, answersFromForm())], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "carifive-checklist.json";
    link.click();
    URL.revokeObjectURL(link.href);
  });
  document.querySelector("#upload-checklist").addEventListener("change", function (event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 200000) {
      status.textContent = "That file is too large to be a checklist.";
      return;
    }
    file.text().then(function (text) {
      finish(CariFive.parseChecklistUpload(text, state.audit));
    });
  });
})();
