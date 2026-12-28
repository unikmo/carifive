"use strict";

const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");

function walk(dir, files) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach(function (entry) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else if (entry.name === "index.html") files.push(full);
  });
}

const files = [];
walk(path.join(root, "industries"), files);
files.forEach(function (file) {
  let html = fs.readFileSync(file, "utf8");
  html = html.replace(/<div class="nav-links"><a href="\/#niches">Industries<\/a><a href="\/#method">How it works<\/a><\/div>/, "<div class=\"nav-links\"><a href=\"/intake/\">Free reading</a><a href=\"/#niches\">Industries</a><a href=\"/#method\">How it works</a></div>");
  html = html.replace(/More qualified local enquiries\. Better use of your team's time\./g, "More new customers for local businesses, with marketing that fits the trade.");
  html = html.replace(/Fill the schedule with the right jobs\./g, "Win more of the jobs customers already need.");
  html = html.replace(/Attract the right clients and encourage repeat visits\./g, "Win new clients and give them a reason to return.");
  html = html.replace(/Clear service information and organised patient enquiries\./g, "Win more suitable patients, with clinical decisions left to the practice.");
  html = html.replace(/Turn local vehicle service demand into prepared jobs\./g, "Win more local vehicle customers.");
  html = html.replace(/Win trust and build recurring care relationships\./g, "Win new pet owners and keep them coming back.");
  html = html.replace(/Connect learners with suitable learning support\./g, "Win more learners for the subjects you teach.");
  html = html.replace(/More direct demand and more value per guest\./g, "More guests, more direct bookings, and more revenue.");
  html = html.replace(/Make each stay more valuable\./g, "Win more guests and more revenue per stay.");
  html = html.replace(/Turn local interest into repeat visits\./g, "Fill more tables with diners who have not booked yet.");
  html = html.replace(/Turn event enquiries into prepared proposals\./g, "Win more events that fit the room and the team.");
  html = html.replace(/Grow participation and repeat engagement\./g, "Win more guests for the sessions you can run.");
  html = html.replace(/Better-fit clients\. Stronger pipelines\. Repeat engagements\./g, "More fitting clients and more revenue from the work you already do.");
  html = html.replace(/Turn expertise into qualified opportunities\./g, "Win buyers who already need that expertise.");
  html = html.replace(/Industry-aware growth and research with human oversight\./g, "More suitable new clients, with advice left to the licensed person.");
  html = html.replace(/Qualified enquiries and organised applications\./g, "More suitable first meetings and complete applications.");
  html = html.replace(/Relevant acquisition and clearer customer journeys\./g, "More suitable applicants who can finish the start.");
  html = html.replace(/Better-fit enquiries and organised renewals\./g, "More fitting enquiries, with a licensed person keeping every recommendation.");
  html = html.replace(/Clear education and stronger client relationships\./g, "More suitable clients, with personal advice left to the adviser.");
  html = html.replace(/Better-fit clients and recurring engagements\./g, "More fitting clients for the services you already offer.");
  html = html.replace(/Evidence-led research and documented investment activity\./g, "More readers who can check the note and come back for the next one.");
  html = html.replace(/<a href="\/#niches">Industries<\/a><a href="\/#method">How it works<\/a><a href="\/#focus">Our focus<\/a>/g, "<a href=\"/intake/\">Free reading</a><a href=\"/#niches\">Industries</a><a href=\"/#method\">How it works</a>");
  fs.writeFileSync(file, html);
});
console.log("Updated " + files.length + " industry pages.");
