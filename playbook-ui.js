"use strict";
(function (root) {
  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, function (ch) {
      return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch];
    });
  }

  function list(book) {
    return (book && book.playbooks) || [];
  }

  function bySlug(book, slug) {
    return list(book).find(function (item) {
      return item.slug === slug || item.catalogueSlug === slug;
    }) || null;
  }

  function matchUrl(book, value) {
    const hay = String(value || "").toLowerCase();
    let best = null;
    let score = 0;
    list(book).forEach(function (item) {
      let next = 0;
      (item.keywords || []).concat([item.slug.replace(/-/g, " "), item.name.toLowerCase()]).forEach(function (keyword) {
        const token = String(keyword || "").toLowerCase();
        if (token.length >= 4 && hay.indexOf(token) !== -1) next += token.length;
      });
      if (next > score) {
        score = next;
        best = item;
      }
    });
    return score >= 4 ? best : null;
  }

  function previewHtml(playbook, guardrail) {
    if (!playbook) return "";
    return '<section class="playbook-preview">' +
      '<p class="directory-kicker">' + escapeHtml(playbook.category) + " · " + escapeHtml(playbook.name) + "</p>" +
      "<h2>" + escapeHtml(playbook.angleTitle) + "</h2>" +
      "<p><strong>Hook:</strong> " + escapeHtml(playbook.hook) + "</p>" +
      "<p><strong>Capacity trigger:</strong> " + escapeHtml(playbook.capacityTrigger) + "</p>" +
      "<p><strong>First revenue offer:</strong> " + escapeHtml(playbook.firstOffer) + "</p>" +
      "<p><strong>Ready-to-approve sample draft:</strong></p>" +
      '<p class="sample-post">' + escapeHtml(playbook.sampleDraft) + "</p>" +
      '<p class="fine-print">' + escapeHtml(guardrail || "These examples adapt to your verified services, capacity, pricing, and local regulations. They do not invent outcomes, availability, medical advice, legal advice, or guaranteed approvals. Nothing publishes or sends until you click approve.") + "</p>" +
      "</section>";
  }

  root.CariFivePlaybooks = {
    escapeHtml: escapeHtml,
    list: list,
    bySlug: bySlug,
    matchUrl: matchUrl,
    previewHtml: previewHtml
  };
})(typeof window !== "undefined" ? window : globalThis);
