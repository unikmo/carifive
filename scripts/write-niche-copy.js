"use strict";

const fs = require("fs");
const path = require("path");
const Marketing = require("../journey/marketing.js");
const catalogue = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "catalogue.json"), "utf8"));

const names = {};
catalogue.entries.forEach(function (entry) {
  names[entry.url.split("/").filter(Boolean).pop()] = entry.addon;
});

const lines = ["\"use strict\";", "", "module.exports = {"];
Object.keys(Marketing.PLAYBOOKS).forEach(function (slug, index, list) {
  const book = Marketing.PLAYBOOKS[slug];
  const name = names[slug] || slug;
  const copy = {
    headline: "Win the next customer for " + name + ".",
    lead: "CariFive helps " + name + " win new customers and grow revenue. The first reading stays with what is public. After your goals, the plan includes unusual approaches for this work, then drafts you approve.",
    pains: [
      ["The next customer", "The people to win are " + book.customers + ". They decide from what they can see, hear, and ask."],
      ["An unusual way in", book.unusual],
      ["A first step that earns revenue", "The offer that wins that customer is " + book.offer + "."]
    ],
    helps: [
      ["Read what a new customer can already see", "The free reading quotes the public pages, or starts from the kind of business if there is no website. It does not write a marketing plan yet."],
      ["Turn your goals into a marketing plan", "You name the customers and revenue you want. The plan supports or challenges that aim, then shows how to win those customers."],
      ["Run the month as drafts you approve", "Social posts, first contact, follow-up, community replies, email, reviews, page copy, and customer stories stay drafts. Paid marketing runs only if you allow it."]
    ]
  };
  lines.push("  " + JSON.stringify(slug) + ": " + JSON.stringify(copy, null, 2).replace(/\n/g, "\n  ") + (index === list.length - 1 ? "" : ","));
});
lines.push("};", "");
fs.writeFileSync(path.join(__dirname, "..", "content", "niches.js"), lines.join("\n"));
console.log("Wrote copy for " + Object.keys(Marketing.PLAYBOOKS).length + " businesses.");
