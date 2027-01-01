"use strict";
(function () {
  const title = document.getElementById("auth-title");
  const lead = document.getElementById("auth-lead");
  const status = document.getElementById("auth-status");
  const signin = document.getElementById("signin-form");
  const signup = document.getElementById("signup-form");
  const verify = document.getElementById("verify-form");
  const showSignup = document.getElementById("show-signup");
  const showSignin = document.getElementById("show-signin");
  const resend = document.getElementById("resend-code");
  let pendingEmail = "";

  function setStatus(text) { status.textContent = text || ""; }

  function afterAuth() {
    const next = new URLSearchParams(location.search).get("next") || "/dashboard";
    location.href = next.charAt(0) === "/" && next.charAt(1) !== "/" ? next : "/dashboard";
  }

  function show(mode) {
    signin.hidden = mode !== "signin";
    signup.hidden = mode !== "signup";
    verify.hidden = mode !== "verify";
    showSignup.hidden = mode !== "signin";
    showSignin.hidden = mode === "signin";
    if (mode === "signup") {
      title.textContent = "Create account";
      lead.textContent = "Confirm the email we send before the account is active.";
    } else if (mode === "verify") {
      title.textContent = "Confirm email";
      lead.textContent = "Enter the 6-digit code, or open the link in the email.";
    } else {
      title.textContent = "Sign in";
      lead.textContent = "Use a verified email to open paid features.";
    }
    setStatus("");
  }

  async function post(url, body) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body)
    });
    let data = {};
    try { data = await response.json(); } catch (error) { data = {}; }
    return { ok: response.ok, status: response.status, data: data };
  }

  showSignup.addEventListener("click", function () { show("signup"); });
  showSignin.addEventListener("click", function () { show("signin"); });

  signup.addEventListener("submit", async function (event) {
    event.preventDefault();
    const button = signup.querySelector("button");
    button.disabled = true;
    try {
      const result = await post("/api/auth/signup", {
        name: signup.elements.name.value,
        email: signup.elements.email.value,
        password: signup.elements.password.value
      });
      if (!result.ok) { setStatus(result.data.message || "Could not create the account."); return; }
      pendingEmail = signup.elements.email.value.trim();
      verify.elements.email.value = pendingEmail;
      show("verify");
      setStatus(result.data.message || "Check your email for the code.");
    } catch (error) {
      setStatus("Could not create the account.");
    } finally {
      button.disabled = false;
    }
  });

  verify.addEventListener("submit", async function (event) {
    event.preventDefault();
    const button = verify.querySelector("[type=submit]");
    button.disabled = true;
    try {
      const result = await post("/api/auth/verify", {
        email: verify.elements.email.value,
        code: verify.elements.code.value
      });
      if (!result.ok) { setStatus(result.data.message || "That code is not valid."); return; }
      afterAuth();
    } catch (error) {
      setStatus("Could not confirm the email.");
    } finally {
      button.disabled = false;
    }
  });

  resend.addEventListener("click", async function () {
    resend.disabled = true;
    try {
      const result = await post("/api/auth/resend", { email: verify.elements.email.value || pendingEmail });
      setStatus(result.data.message || (result.ok ? "A new code is on the way." : "Could not resend the code."));
    } catch (error) {
      setStatus("Could not resend the code.");
    } finally {
      resend.disabled = false;
    }
  });

  signin.addEventListener("submit", async function (event) {
    event.preventDefault();
    const button = signin.querySelector("button");
    button.disabled = true;
    try {
      const result = await post("/api/auth/signin", {
        email: signin.elements.email.value,
        password: signin.elements.password.value
      });
      if (result.status === 403) {
        pendingEmail = signin.elements.email.value.trim();
        verify.elements.email.value = pendingEmail;
        show("verify");
        setStatus(result.data.message || "Confirm your email before signing in.");
        return;
      }
      if (!result.ok) { setStatus(result.data.message || "Email or password is wrong."); return; }
      afterAuth();
    } catch (error) {
      setStatus("Could not sign in.");
    } finally {
      button.disabled = false;
    }
  });
})();
