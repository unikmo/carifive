"use strict";
(function () {
  const KEY = "carifive.journey.v1";
  function load() {
    try { return JSON.parse(sessionStorage.getItem(KEY) || "null"); }
    catch (error) { return null; }
  }
  function save(state) {
    sessionStorage.setItem(KEY, JSON.stringify(state));
  }
  window.CariFiveStore = { KEY: KEY, load: load, save: save };
})();
