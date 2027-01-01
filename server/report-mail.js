"use strict";

const Mail = require("./mailer");

function configured() {
  return Mail.configured();
}

async function sendReport({ email, pdf, downloadUrl }, transport) {
  const link = downloadUrl || "";
  const text = "Your Executive Growth & Conversion Report is attached." +
    (link ? "\n\nDownload: " + link : "") +
    "\n\nCariFive";
  const html = "<p>Your Executive Growth &amp; Conversion Report is attached.</p>" +
    (link ? "<p><a href=\"" + link + "\">Download the PDF</a></p>" : "") +
    "<p>CariFive</p>";
  await Mail.sendMail({
    to: email,
    subject: "Your CariFive Executive Growth Report",
    text: text,
    html: html,
    attachments: [{ filename: "CariFive-Executive-Growth-Report.pdf", content: pdf, contentType: "application/pdf" }]
  }, { transport: transport });
  return true;
}

module.exports = { configured, sendReport };
