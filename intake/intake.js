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

  function saveInquiry(body) {
    return fetch("/api/inquiries", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    }).then(function (response) {
      return response.json().then(function (payload) {
        if (!response.ok) throw new Error(payload.message || "inquiry");
        return payload;
      });
    });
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
    }).then(async function (response) {
      let payload=await response.json();
      const jobId=payload.jobId;
      if(response.status===202&&jobId) {
        status.textContent="Reviewing your services, checking independent competitors and preparing your campaigns…";
        for(let i=0;i<180;i++){
          await new Promise(resolve=>setTimeout(resolve,3000));
          response=await fetch("/api/audit-jobs/"+encodeURIComponent(jobId));
          payload=await response.json();
          if(response.status!==202)break;
        }
      }
      return {ok:response.ok&&response.status!==202,payload};
    }).then(function (result) {
      if (!result.ok && result.payload.error === "bad-url") {
        status.textContent = "Enter a website address.";
        return null;
      }
      if (!result.ok) {
        status.textContent = result.payload.message || "We could not complete a reliable audit. Please try again later.";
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
    const inquiry = {
      website: normalized,
      businessName: siteForm.elements.businessName.value.trim(),
      contactName: siteForm.elements.contactName.value.trim(),
      email: siteForm.elements.email.value.trim(),
      phone: siteForm.elements.phone.value.trim(),
      niche: preset,
      source: "intake"
    };
    siteStatus.textContent = "Saving your request…";
    saveInquiry(inquiry).then(function () {
      return startAudit({ url: normalized, noWebsite: false, businessType: preset, email: inquiry.email, contactName: inquiry.contactName, businessName: inquiry.businessName, phone: inquiry.phone }, siteStatus);
    }).then(function (payload) {
      if (!payload) return;
      CariFiveStore.save({ version: 2, id: payload.id, audit: payload.audit, submission: null, brief: null, fetchError: payload.fetchError || "" });
      location.href = "/audit/?id=" + encodeURIComponent(payload.id);
    }).catch(function (error) {
      siteStatus.textContent = error.message === "inquiry" ? "We could not save that request. Check the form and try again." : (error.message || "We could not save that request.");
    });
  });

  function startOffline(checklistOnly=false) {
    if (!business.value) {
      offlineStatus.textContent = "Choose the kind of business.";
      business.focus();
      return;
    }
    if (!city.value.trim()) { offlineStatus.textContent = "Enter the city or area you serve."; city.focus(); return; }
    const inquiry = {
      businessName: offlineForm.elements.businessName.value.trim(),
      contactName: offlineForm.elements.contactName.value.trim(),
      email: offlineForm.elements.email.value.trim(),
      phone: offlineForm.elements.phone.value.trim(),
      niche: business.value,
      city: city.value.trim(),
      source: "intake-no-website"
    };
    offlineStatus.textContent = "Saving your request…";
    saveInquiry(inquiry).then(function () {
      return startAudit({ url: "", noWebsite: true, businessType: business.value, city: city.value.trim(), checklistOnly, email: inquiry.email, contactName: inquiry.contactName, businessName: inquiry.businessName, phone: inquiry.phone }, offlineStatus);
    }).then(function (payload) {
      if (payload && payload.audit.managed) {CariFiveStore.save({version:2,id:payload.id,audit:payload.audit});location.href="/audit/?id="+encodeURIComponent(payload.id);} else if (payload) offerChecklist(payload);
    }).catch(function (error) {
      offlineStatus.textContent = error.message || "We could not save that request.";
    });
  }

  offlineForm.addEventListener("submit", function (event) {
    event.preventDefault();
    startOffline();
  });
  document.querySelector("#checklist-only").addEventListener("click",()=>startOffline(true));
  if (params.get("mode") === "no-website") { show("offline"); business.focus(); }
  if (params.get("url")) { show("site"); urlInput.focus(); }

  fetch("/catalogue.json").then(function (response) {
    if (!response.ok) throw new Error("list");
    return response.json();
  }).then(fill).catch(function () {
    offlineStatus.textContent = "The list of businesses did not load. Reload this page.";
  });
})();
