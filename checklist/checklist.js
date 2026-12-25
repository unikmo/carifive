"use strict";
(function () {
  const main = document.querySelector("#main");
  const params = new URLSearchParams(location.search);
  function render(state) {
    if (!state || !state.audit) {
      main.innerHTML = "<h1>Start with the reading.</h1><p><a class=\"button\" href=\"/intake/\">Start</a></p>";
      return;
    }
    const model = (state.audit && state.audit.checklist) || CariFive.checklistFromAudit(state.audit);
    main.innerHTML = "<h1>Correct the reading. Write what you want.</h1>" + CariFive.checklistHtml(model) + "<p id=\"check-status\" class=\"status\" role=\"status\"></p><div class=\"actions\"><button class=\"button\" type=\"button\" id=\"submit-checklist\">Send checklist</button><button class=\"button quiet\" type=\"button\" id=\"download-checklist\">Download a copy</button><label class=\"button quiet\">Upload a completed copy<input id=\"upload-checklist\" type=\"file\" accept=\"application/json,.json\" hidden></label></div>";
    const status = document.querySelector("#check-status");
    const saved = state.submission && state.submission.answers;
    if (saved) {
      ["businessName", "website", "niche", "geography", "goals", "constraints", "followUp"].forEach(function (name) {
        const field = document.querySelector("[name=\"" + name + "\"]");
        if (field && saved[name]) field.value = saved[name];
      });
      Object.keys(saved.corrections || {}).forEach(function (itemId) {
        const field = document.querySelector("[name=\"correction-" + itemId + "\"]");
        if (field && saved.corrections[itemId]) field.value = saved.corrections[itemId];
      });
    }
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
        followUp: document.querySelector("[name=\"followUp\"]").value,
        corrections: corrections
      };
    }
    function finish(result) {
      if (!result || result.error === "goals-required") {
        status.textContent = "Write what you want this year. The red example is not your answer.";
        document.querySelector("[name=\"goals\"]").focus();
        return;
      }
      if (result.error === "example-goal") {
        status.textContent = "That goal is the red example. Replace it with your own words.";
        document.querySelector("[name=\"goals\"]").focus();
        return;
      }
      if (result.error === "bad-file") {
        status.textContent = "That file is not a completed checklist.";
        return;
      }
      if (result.error === "wrong-audit") {
        status.textContent = "That file belongs to a different reading.";
        return;
      }
      if (result.error) {
        status.textContent = "We could not use that checklist. Check the file and try again.";
        return;
      }
      state.submission = result.checklist || result.submission;
      state.brief = null;
      CariFiveStore.save(state);
      location.href = "/consulting-brief/?id=" + encodeURIComponent(state.id);
    }
    document.querySelector("#submit-checklist").addEventListener("click", function () {
      const local = CariFive.submitChecklist(state.audit, answersFromForm(), "form");
      if (local.error) { finish(local); return; }
      fetch("/api/audits/" + encodeURIComponent(state.id) + "/checklist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ answers: local.submission.answers })
      }).then(function (response) { return response.json().then(function (payload) { return { ok: response.ok, payload: payload }; }); })
        .then(function (result) { finish(result.ok ? result.payload : result.payload); })
        .catch(function () { status.textContent = "We could not save the checklist. Try again in a moment."; });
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
      if (file.size > 200000) { status.textContent = "That file is too large."; return; }
      const data = new FormData();
      data.append("file", file, file.name);
      fetch("/api/audits/" + encodeURIComponent(state.id) + "/checklist", { method: "POST", body: data })
        .then(function (response) { return response.json().then(function (payload) { payload.ok = response.ok; return payload; }); })
        .then(function (payload) { finish(payload.ok ? payload : payload); })
        .catch(function () { status.textContent = "The upload did not go through."; });
    });
  }
  const stored = CariFiveStore.load();
  const id = params.get("id") || (stored && stored.id);
  if (!id) { render(null); return; }
  fetch("/api/audits/" + encodeURIComponent(id)).then(function (response) {
    if (!response.ok) throw new Error("missing");
    return response.json();
  }).then(function (record) {
    const state = { version: 2, id: record.id, audit: record.audit, submission: record.checklist, brief: record.brief };
    CariFiveStore.save(state);
    render(state);
  }).catch(function () { render(stored && stored.audit ? stored : null); });
})();