"use strict";
(function () {
  const KEY = "carifive.journey.v1";
  function load() {
    try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); }
    catch (error) { return null; }
  }
  function currentId() {
    const params = new URLSearchParams(location.search);
    const stored = load();
    return params.get("id") || params.get("audit") || (stored && stored.id) || "";
  }
  function linkStages(id) {
    if (!id) return;
    document.querySelectorAll(".stages a").forEach(function (link) {
      const url = new URL(link.getAttribute("href"), location.origin);
      if (url.pathname === "/intake/" && link.textContent.indexOf("Audit") !== -1) url.pathname = "/audit/";
      url.searchParams.set("id", id);
      link.setAttribute("href", url.pathname + "?" + url.searchParams.toString());
    });
  }
  function save(state) {
    sessionStorage.setItem(KEY, JSON.stringify(state));
    if (state && state.id) linkStages(state.id);
  }
  linkStages(currentId());
  window.CariFiveStore = { KEY: KEY, load: load, save: save, currentId: currentId };
})();
