"use strict";
(function () {
  const main = document.querySelector("#main");
  const state = CariFiveStore.load();
  if (!state || !state.audit) {
    main.innerHTML = "<h1>The brief follows the audit.</h1><p><a class=\"button\" href=\"/intake/\">Start the intake</a></p>";
    return;
  }
  if (!state.submission || !state.submission.submitted) {
    main.innerHTML = "<p class=\"kicker\">Stage 3</p><h1>The consulting brief waits for the checklist.</h1><p>Goals are read only after you submit them. The audit stays free of those goals until then.</p><p class=\"actions\"><a class=\"button\" href=\"/checklist/\">Go to the checklist</a></p>";
    return;
  }
  if (!state.brief) {
    const built = CariFive.briefFromSubmission(state.audit, state.submission);
    if (built.error) {
      main.innerHTML = "<h1>The checklist needs a goal.</h1><p><a class=\"button\" href=\"/checklist/\">Return to the checklist</a></p>";
      return;
    }
    state.brief = built.brief;
    CariFiveStore.save(state);
  }
  main.innerHTML = CariFive.briefHtml(state.brief) + "<div class=\"actions noprint\"><a class=\"button\" href=\"/onboarding/\">See yearly support and onboarding</a></div>";
})();
