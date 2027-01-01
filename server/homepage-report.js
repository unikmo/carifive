"use strict";

const crypto = require("crypto");
const Mail = require("./mailer");
const { sendAdminAlert } = require("./admin-alert");

const MAX_PDF_BYTES = 1500000;
const DOWNLOAD_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function clip(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function looksLikeEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function publicOrigin() {
  return String(process.env.CARIFIVE_PUBLIC_URL || "https://carifive.de").replace(/\/$/, "");
}

function decodePdf(value) {
  if (!value || typeof value !== "string") return null;
  const raw = value.replace(/^data:application\/pdf;base64,/, "");
  let bytes;
  try { bytes = Buffer.from(raw, "base64"); }
  catch (error) { return null; }
  if (!bytes.length || bytes.length > MAX_PDF_BYTES) return null;
  if (bytes.subarray(0, 5).toString() !== "%PDF-") return null;
  return bytes;
}

function createHomepageReportFlow({ store, options, readJson, send }) {
  const mailTransport = options && options.mailTransport;

  async function handle(req, res, url) {
    if (req.method === "POST" && url.pathname === "/api/homepage-reports/deliver") {
      const body = await readJson(req, MAX_PDF_BYTES * 2);
      const name = clip(body.contactName || body.name, 120);
      const email = clip(body.email, 180).toLowerCase();
      const website = clip(body.website, 300);
      const description = clip(body.notes || body.description, 1800);
      const pdf = decodePdf(body.pdf);
      if (!name || !looksLikeEmail(email) || !pdf) {
        send(res, 400, { error: "invalid-delivery", message: "Enter your name, a valid email, and a generated PDF." });
        return true;
      }
      const id = "hpr_" + crypto.randomBytes(16).toString("hex");
      const token = crypto.randomBytes(18).toString("hex");
      const fileId = "file_" + crypto.randomBytes(16).toString("hex");
      store.saveUpload(fileId, id, "CariFive-Executive-Report.pdf", pdf);
      const record = {
        id: id,
        fileId: fileId,
        tokenHash: crypto.createHash("sha256").update(token).digest("hex"),
        name: name,
        email: email,
        website: website,
        description: description,
        createdAt: Date.now(),
        emailSent: false
      };
      store.save("homepage-report", id, record);
      const downloadPath = "/api/homepage-reports/" + id + "/download?token=" + encodeURIComponent(token);
      const downloadUrl = publicOrigin() + downloadPath;
      let emailed = false;
      try {
        await Mail.sendMail({
          to: email,
          subject: "Your CariFive Executive Report",
          text: "Your executive PDF is attached.\n\nDownload: " + downloadUrl + "\n\nCariFive",
          html: "<p>Your executive PDF is attached.</p><p><a href=\"" + downloadUrl + "\">Download the PDF</a></p><p>CariFive</p>",
          attachments: [{ filename: "CariFive-Executive-Report.pdf", content: pdf, contentType: "application/pdf" }]
        }, { transport: mailTransport });
        emailed = true;
        record.emailSent = true;
        store.save("homepage-report", id, record);
      } catch (error) {
        Mail.logMail("homepage PDF email failed", error.code || error.message);
      }
      sendAdminAlert({
        eventType: "PDF Report",
        userName: name,
        userEmail: email,
        websiteOrDescription: website || description,
        actionTaken: emailed ? "Executive PDF emailed with download link" : "Executive PDF stored; email failed"
      }, mailTransport);
      send(res, 200, {
        ok: true,
        emailSent: emailed,
        downloadUrl: downloadPath
      });
      return true;
    }

    const download = url.pathname.match(/^\/api\/homepage-reports\/(hpr_[a-f0-9]{32})\/download$/);
    if (req.method === "GET" && download) {
      const record = store.load("homepage-report", download[1]);
      const token = url.searchParams.get("token") || "";
      const hashed = crypto.createHash("sha256").update(token).digest("hex");
      if (!record || record.tokenHash !== hashed || Date.now() - record.createdAt > DOWNLOAD_TTL_MS) {
        send(res, 404, { error: "not-found" });
        return true;
      }
      const file = store.readUpload(record.fileId);
      if (!file) {
        send(res, 404, { error: "not-found" });
        return true;
      }
      const bytes = Buffer.from(file.bytes);
      res.writeHead(200, {
        "content-type": "application/pdf",
        "content-disposition": "attachment; filename=\"CariFive-Executive-Report.pdf\"",
        "content-length": bytes.length,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff"
      });
      res.end(bytes);
      return true;
    }

    return false;
  }

  return { handle };
}

module.exports = { createHomepageReportFlow };
