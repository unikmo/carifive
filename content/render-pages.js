"use strict";

const fs = require("fs");
const path = require("path");
const niches = require("./niches");
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "catalogue.json"), "utf8"));

function esc(value) {
  return String(value).replace(/[&<>"']/g, function (char) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
  });
}

catalogue.entries.forEach(function (entry) {
  const slug = entry.url.split("/").filter(Boolean).pop();
  const copy = niches[slug];
  if (!copy) throw new Error("Missing copy for " + slug);
  const parts = entry.url.split("/").filter(Boolean);
  const familyUrl = "/" + parts.slice(0, 3).join("/") + "/";
  const industryUrl = "/" + parts.slice(0, 2).join("/") + "/";
  const pains = copy.pains.map(function (item, index) {
    return "<div class=\"step\"><small>0" + (index + 1) + "</small><h3>" + esc(item[0]) + "</h3><p>" + esc(item[1]) + "</p></div>";
  }).join("");
  const helps = copy.helps.map(function (item, index) {
    return "<div class=\"step\"><small>0" + (index + 1) + "</small><h3>" + esc(item[0]) + "</h3><p>" + esc(item[1]) + "</p></div>";
  }).join("");
  const html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>" + esc(entry.addon) + " | CariFive</title><meta name=\"description\" content=\"" + esc(copy.lead) + "\"><link rel=\"canonical\" href=\"https://carifive.de" + entry.url + "\"><link rel=\"icon\" href=\"/favicon.svg\" type=\"image/svg+xml\"><link rel=\"stylesheet\" href=\"/styles.css\"></head><body><a class=\"skip\" href=\"#main\">Skip to content</a><header class=\"site-header\"><nav class=\"container nav\" aria-label=\"Main navigation\"><a class=\"brand\" href=\"/\" aria-label=\"CariFive\"><span class=\"brand-cari\">Cari</span><span class=\"brand-five\">Five</span><span class=\"brand-dot\" aria-hidden=\"true\"></span></a><div class=\"nav-links\"><a href=\"/intake/\">Free reading</a><a href=\"/#niches\">Industries</a><a href=\"/faq/\">FAQ</a><a href=\"/#method\">How it works</a></div></nav></header><main id=\"main\"><section class=\"page-hero directory-hero\"><div class=\"container\"><nav class=\"breadcrumbs\" aria-label=\"Breadcrumb\"><a href=\"/\">CariFive</a> <span aria-hidden=\"true\">/</span> <a href=\"" + industryUrl + "\">" + esc(entry.industry) + "</a> <span aria-hidden=\"true\">/</span> <a href=\"" + familyUrl + "\">" + esc(entry.family) + "</a> <span aria-hidden=\"true\">/</span> <span aria-current=\"page\">" + esc(entry.addon) + "</span></nav><span class=\"eyebrow\">" + esc(entry.addon) + "</span><h1>" + esc(copy.headline) + "</h1><p class=\"lead\">" + esc(copy.lead) + "</p><div class=\"actions\"><a class=\"button\" href=\"/intake/?business=" + slug + "\">Start the free reading <span class=\"arrow\" aria-hidden=\"true\">↗</span></a></div></div></section><section class=\"section\" id=\"pressure\"><div class=\"container\"><h2 class=\"section-title\">Where new customers are won.</h2><div class=\"steps\">" + pains + "</div></div></section><section class=\"section\" id=\"support\"><div class=\"container\"><h2 class=\"section-title\">How CariFive helps.</h2><p class=\"section-intro\">A free reading of your public pages comes first. Your customer and revenue goals come after you have seen it. The monthly kit follows only if you want the marketing done with you. Every post, message, and spend change stays a draft until you approve it.</p><div class=\"steps\">" + helps + "</div></div></section><section class=\"section\"><div class=\"container\"><h2 class=\"section-title\">Start with what a new customer can already see.</h2><p class=\"section-intro\">We open the website and read what is public. Then you tell us the customers and revenue you want. The marketing plan comes after that.</p><a class=\"button\" href=\"/intake/?business=" + slug + "\">Start the free reading <span class=\"arrow\" aria-hidden=\"true\">↗</span></a><p class=\"fine-print\"><a class=\"text-link\" href=\"" + familyUrl + "\">Back to " + esc(entry.family) + "</a></p></div></section></main><footer class=\"footer\"><div class=\"container footer-inner\"><span>© CariFive</span><nav class=\"footer-links\" aria-label=\"Site\"><a href=\"/faq/\">FAQ</a><a href=\"/imprint/\">Imprint</a><a href=\"/privacy/\">Privacy</a><a href=\"/terms/\">Terms</a></nav></div></footer></body></html>";
  fs.writeFileSync(path.join(__dirname, "..", entry.url.replace(/^\//, ""), "index.html"), html);
});

console.log("Rendered " + catalogue.entries.length + " business pages.");
