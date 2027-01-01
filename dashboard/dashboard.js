"use strict";
(function () {
  const status = document.getElementById("dash-status");
  const intake = document.getElementById("dash-intake");
  const queue = document.getElementById("dash-queue");
  const form = document.getElementById("dash-form");
  const urlInput = document.getElementById("dash-url");
  const description = document.getElementById("dash-description");
  const webTab = document.getElementById("dash-web-tab");
  const textTab = document.getElementById("dash-text-tab");
  const webPanel = document.getElementById("dash-web-panel");
  const textPanel = document.getElementById("dash-text-panel");
  const socialRoot = document.getElementById("dash-social");
  const draftsRoot = document.getElementById("dash-drafts");
  const prefsForm = document.getElementById("dash-prefs-form");
  const pdfLink = document.getElementById("dash-pdf");
  let offline = false;
  let state = null;

  function setStatus(text) { status.textContent = text || ""; }

  async function api(url, options) {
    const response = await fetch(url, Object.assign({ credentials: "same-origin" }, options || {}));
    if (response.status === 401) {
      location.href = "/signup/?next=/dashboard";
      throw new Error("signed-out");
    }
    let data = {};
    try { data = await response.json(); } catch (error) { data = {}; }
    return { ok: response.ok, status: response.status, data: data };
  }

  function choose(nextOffline) {
    offline = nextOffline;
    webTab.setAttribute("aria-selected", String(!offline));
    textTab.setAttribute("aria-selected", String(offline));
    webPanel.hidden = offline;
    textPanel.hidden = !offline;
  }

  webTab.addEventListener("click", function () { choose(false); });
  textTab.addEventListener("click", function () { choose(true); });
  urlInput.addEventListener("focus", function () {
    const end = urlInput.value.length;
    urlInput.setSelectionRange(end, end);
  });

  function labelStatus(item) {
    if (item.status === "connected") return "Connected";
    if (item.status === "requested") return "Requested";
    return "Not connected";
  }

  function renderSocial(items) {
    socialRoot.innerHTML = "";
    items.forEach(function (item) {
      const card = document.createElement("article");
      card.className = "dash-social-card";
      card.innerHTML = "<h2></h2><p class=\"dash-social-status\"></p><p class=\"dash-social-note\"></p>";
      card.querySelector("h2").textContent = item.name;
      card.querySelector(".dash-social-status").textContent = labelStatus(item);
      card.querySelector(".dash-social-note").textContent = item.note || "";
      if (item.status !== "connected") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "button price-cta";
        button.textContent = item.status === "requested" ? "Requested" : "Connect";
        button.disabled = item.status === "requested";
        button.addEventListener("click", async function () {
          const result = await api("/api/dashboard/social/connect", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ provider: item.id })
          });
          if (result.data.status === "redirect" && result.data.url) {
            location.href = result.data.url;
            return;
          }
          if (result.ok) renderSocial(result.data.social || []);
          else setStatus("Could not record that connection request.");
        });
        card.appendChild(button);
      }
      socialRoot.appendChild(card);
    });
  }

  function renderDrafts(drafts) {
    draftsRoot.innerHTML = "";
    drafts.filter(function (draft) { return draft.status !== "dismissed"; }).forEach(function (draft) {
      const card = document.createElement("article");
      card.className = "dash-draft";
      card.innerHTML = "<p class=\"dash-platform\"></p><p class=\"dash-text\"></p><p class=\"dash-offer\"></p><p class=\"dash-note\"></p><div class=\"dash-actions\"></div><form class=\"dash-edit\" hidden><input name=\"tweak\" maxlength=\"180\" aria-label=\"One-line edit\" placeholder=\"One-line change\"><button type=\"submit\">Update draft</button></form>";
      card.querySelector(".dash-platform").textContent = draft.platform;
      card.querySelector(".dash-text").textContent = draft.text;
      card.querySelector(".dash-offer").textContent = draft.offer;
      card.querySelector(".dash-note").textContent = draft.note || (draft.status === "approved" ? "Approved" : "");
      const actions = card.querySelector(".dash-actions");
      const edit = card.querySelector(".dash-edit");
      if (draft.status !== "approved") {
        [["Approve & Schedule", "approve"], ["Request Edit", "edit"], ["Dismiss", "dismiss"]].forEach(function (pair) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = pair[0];
          button.addEventListener("click", async function () {
            if (pair[1] === "edit") {
              edit.hidden = false;
              edit.elements.tweak.focus();
              return;
            }
            const result = await api("/api/dashboard/drafts/" + draft.id + "/" + pair[1], { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
            if (!result.ok) { setStatus("Could not update that draft."); return; }
            await load();
          });
          actions.appendChild(button);
        });
      }
      edit.addEventListener("submit", async function (event) {
        event.preventDefault();
        const result = await api("/api/dashboard/drafts/" + draft.id + "/edit", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tweak: edit.elements.tweak.value })
        });
        if (!result.ok) { setStatus(result.data.message || "Could not update that draft."); return; }
        await load();
      });
      draftsRoot.appendChild(card);
    });
  }

  async function makePdf(profile) {
    if (!window.PDFLib || !profile) return;
    const doc = await PDFLib.PDFDocument.create();
    const page = doc.addPage([595, 842]);
    const font = await doc.embedFont(PDFLib.StandardFonts.Helvetica);
    const title = profile.nicheName || "Campaign plan";
    page.drawText("CariFive executive report", { x: 56, y: 780, size: 18, font: font });
    page.drawText(String(profile.website || profile.description || "").slice(0, 80), { x: 56, y: 750, size: 12, font: font });
    page.drawText(String(title).slice(0, 80), { x: 56, y: 728, size: 12, font: font });
    const bytes = await doc.save();
    pdfLink.href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
    pdfLink.download = "CariFive-Executive-Report.pdf";
    pdfLink.hidden = false;
  }

  function render(data) {
    state = data;
    const ready = data.view === "queue";
    intake.hidden = ready;
    queue.hidden = !ready;
    if (!ready) return;
    renderSocial(data.social || []);
    prefsForm.elements.goal.value = data.preferences.goal || "";
    prefsForm.elements.tone.value = data.preferences.tone || "";
    prefsForm.elements.cadence.value = data.preferences.cadence || "";
    renderDrafts(data.drafts || []);
    makePdf(data.profile).catch(function () {});
  }

  async function load() {
    const result = await api("/api/dashboard");
    if (!result.ok) { setStatus("Could not load the dashboard."); return; }
    render(result.data);
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    const payload = offline ? { description: description.value.trim() } : { url: urlInput.value.trim() };
    setStatus("Preparing your report...");
    const result = await api("/api/dashboard/profile", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!result.ok) { setStatus(result.data.message || "Could not create the business profile."); return; }
    setStatus("");
    render(result.data);
  });

  prefsForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    const result = await api("/api/dashboard/preferences", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        goal: prefsForm.elements.goal.value,
        tone: prefsForm.elements.tone.value,
        cadence: prefsForm.elements.cadence.value
      })
    });
    setStatus(result.ok ? "Preferences saved." : "Could not save preferences.");
  });

  load().catch(function () {});
})();
