"use strict";

const Mail = require("./mailer");

function clip(value, max) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);
}

function escapeHtml(value) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function adminAddress() {
  return String(process.env.ADMIN_NOTIFY_EMAIL || "").trim();
}

function alertFields(input) {
  return {
    eventType: clip(input.eventType, 80) || "Event",
    userName: clip(input.userName, 120) || "Unknown",
    userEmail: clip(input.userEmail, 180).toLowerCase() || "unknown",
    websiteOrDescription: clip(input.websiteOrDescription, 1800) || "—",
    actionTaken: clip(input.actionTaken, 240) || "Recorded",
    timestamp: input.timestamp || new Date().toISOString()
  };
}

function alertSubject(fields) {
  return "[CariFive] New " + fields.eventType + ": " + fields.userName + " (" + fields.userEmail + ")";
}

function alertText(fields) {
  return [
    "Timestamp: " + fields.timestamp,
    "User Name: " + fields.userName,
    "User Email: " + fields.userEmail,
    "Submitted Website/Business Description: " + fields.websiteOrDescription,
    "Action Taken: " + fields.actionTaken
  ].join("\n");
}

function alertHtml(fields) {
  return "<pre style=\"font:14px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap\">" +
    escapeHtml(alertText(fields)) +
    "</pre>";
}

function sendAdminAlert(input, transport) {
  const to = adminAddress();
  if (!to) {
    Mail.logMail("ADMIN_NOTIFY_EMAIL unset");
    return;
  }
  const fields = alertFields(input);
  Mail.notify(function () {
    return Mail.sendMail({
      to: to,
      subject: alertSubject(fields),
      text: alertText(fields),
      html: alertHtml(fields)
    }, { transport: transport });
  });
}

module.exports = { sendAdminAlert, alertSubject, alertText, alertFields, adminAddress };
