"use strict";
(function () {
  const status = document.querySelector("#admin-status");
  const list = document.querySelector("#inquiry-list");

  function text(value) {
    return String(value || "").replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  fetch("/api/admin/inquiries", { credentials: "same-origin" }).then(function (response) {
    if (response.status === 401) throw new Error("auth");
    if (!response.ok) throw new Error("load");
    return response.json();
  }).then(function (payload) {
    const inquiries = payload.inquiries || [];
    if (!inquiries.length) {
      status.textContent = "No audit inquiries yet.";
      return;
    }
    status.textContent = inquiries.length + " inquir" + (inquiries.length === 1 ? "y" : "ies");
    list.innerHTML = inquiries.map(function (item) {
      return "<article class=\"inquiry-card\">" +
        "<p class=\"directory-kicker\">" + text(item.createdAt) + " · " + text(item.source) + "</p>" +
        "<h2>" + text(item.businessName || item.website || item.niche || "Untitled inquiry") + "</h2>" +
        "<p><strong>Contact:</strong> " + text(item.contactName || "—") + "</p>" +
        "<p><strong>Email:</strong> " + text(item.email || "—") + "</p>" +
        "<p><strong>Phone:</strong> " + text(item.phone || "—") + "</p>" +
        "<p><strong>Website:</strong> " + text(item.website || "—") + "</p>" +
        "<p><strong>Trade / city:</strong> " + text([item.niche, item.city].filter(Boolean).join(" · ") || "—") + "</p>" +
        "<p><strong>Notes:</strong> " + text(item.notes || "—") + "</p>" +
        "<p class=\"fine-print\">Next step: send a sample campaign and a Stripe or bank-transfer payment link.</p>" +
        "</article>";
    }).join("");
  }).catch(function (error) {
    status.textContent = error.message === "auth" ? "Sign in to view inquiries." : "Could not load inquiries.";
  });
})();
