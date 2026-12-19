"use strict";

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CariFive = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STATUSES = ["VERIFIED", "SUPPORTED", "BLOCKED"];
  // Page bands measured from Chrome headless print of journey/document.css on A4.
  // The standard public-evidence audit sits at 5 and 15. A longer record steps up.
  function estimatePages(kind, words) {
    if (kind === "summary") {
      if (words < 1100) return 4;
      if (words < 1680) return 5;
      if (words < 1960) return 6;
      return Math.max(7, Math.round(words / 280));
    }
    if (words < 4300) return 12;
    if (words < 4700) return 13;
    if (words < 5000) return 14;
    if (words < 6100) return 15;
    if (words < 6800) return 16;
    if (words < 7500) return 17;
    if (words < 8200) return 18;
    return Math.max(19, Math.round(words / 350));
  }
  const STOP = new Set(["and", "the", "for", "with", "from", "your", "this", "that", "services", "service", "business"]);
  const TLD = {
    de: "Germany",
    at: "Austria",
    ch: "Switzerland",
    uk: "United Kingdom",
    fr: "France",
    nl: "Netherlands",
    it: "Italy",
    es: "Spain",
    pl: "Poland",
    be: "Belgium",
    ie: "Ireland",
    us: "United States",
    ca: "Canada",
    au: "Australia",
    nz: "New Zealand",
    se: "Sweden",
    dk: "Denmark",
    no: "Norway",
    fi: "Finland",
    pt: "Portugal"
  };
  const EXTRA = {
    "appliance-repair": ["appliance", "washer", "dryer"],
    cleaning: ["cleaning", "cleaner", "reinigung"],
    electrical: ["electrical", "electrician", "elektriker", "elektro"],
    "garage-doors": ["garage", "garagentor"],
    hvac: ["hvac", "heating", "heizung", "klima", "boiler", "furnace"],
    handyman: ["handyman", "hausmeister"],
    landscaping: ["landscaping", "lawn", "garten", "garden"],
    locksmith: ["locksmith", "schluessel", "schloss"],
    "pest-control": ["pest", "schaedling"],
    plumbing: ["plumbing", "plumber", "sanitaer", "klempner"],
    restoration: ["restoration", "wasserschaden"],
    roofing: ["roofing", "roofer", "dachdecker", "dach"],
    hair: ["hair", "friseur", "barber", "salon"],
    massage: ["massage"],
    "aba-providers": ["aba"],
    dentistry: ["dentistry", "dental", "dentist", "zahnarzt", "zahn"],
    "mental-health-counselling": ["counselling", "counseling", "psychotherapie"],
    pharmacies: ["pharmacy", "pharmacies", "apotheke"],
    rehabilitation: ["rehabilitation", "physio", "physiotherapy"],
    "physician-practices": ["physician", "arztpraxis", "doctor"],
    detailing: ["detailing", "detailer"],
    "mobile-mechanic": ["mechanic", "werkstatt"],
    "dog-walking": ["dogwalking", "dogwalker", "gassi"],
    grooming: ["grooming", "groomer", "hundesalon"],
    "academic-subjects": ["tutoring", "tutor", "nachhilfe"],
    languages: ["language", "sprachen", "sprachschule"],
    "hotels-accommodation": ["hotel", "hotels", "accommodation", "pension"],
    "restaurants-fb": ["restaurant", "restaurants", "bistro", "gastronomie"],
    "event-venues-spaces": ["venue", "venues"],
    "event-production-agencies": ["eventagentur"],
    "experiences-activities": ["activities"],
    "membership-recurring-experiences": ["membership", "mitglied"],
    "agency-creative": ["creative", "agentur"],
    "coaching-advisory": ["coaching", "coach"],
    "fractional-interim": ["fractional", "interim"],
    "management-consulting": ["consulting", "strategy", "beratung"],
    "productised-services": ["productised", "productized"],
    "specialist-b2b-expertise": ["b2b"],
    "mortgage-brokers": ["mortgage", "hypothek"],
    "credit-brokers": ["creditbroker"],
    "financial-intermediaries": ["intermediary", "intermediaries"],
    "retail-banks": ["retailbank", "bank"],
    "commercial-banks": ["commercialbank", "bank"],
    "consumer-lenders": ["ratenkredit"],
    "business-lenders": ["firmenkredit"],
    "credit-unions": ["creditunion"],
    "insurance-brokers": ["insurancebroker", "versicherungsmakler"],
    "insurance-agencies": ["insuranceagency"],
    "insurance-companies": ["insurer", "versicherung"],
    "asset-managers": ["assetmanager", "fonds"],
    "wealth-managers": ["wealth", "vermoegen"],
    "investment-advisers": ["investment", "anlageberater"],
    "family-offices": ["familyoffice"],
    "accounting-firms": ["accounting", "accountant", "steuerberater"],
    "tax-advisers": ["steuerberatung"],
    "bookkeeping-services": ["bookkeeping", "buchhaltung"],
    "payroll-providers": ["payroll", "lohnabrechnung"],
    "sovereign-wealth-fund-intelligence": ["sovereign"]
  };

  function wordsOf(text) {
    return String(text || "").split(/\s+/).filter(Boolean);
  }

  function measure(doc) {
    const words = doc.sections.reduce(function (n, section) {
      return n + section.paragraphs.reduce(function (m, paragraph) {
        return m + wordsOf(paragraph).length;
      }, 0);
    }, 0);
    return { words: words, pages: estimatePages(doc.kind, words) };
  }

  function slugOf(entry) {
    return entry.url.split("/").filter(Boolean).pop();
  }

  function entryBySlug(catalogue, slug) {
    const entry = (catalogue.entries || []).find(function (item) { return slugOf(item) === slug; });
    return entry ? { entry: entry, slug: slug } : null;
  }

  function keywords(entry) {
    const slug = slugOf(entry);
    const set = new Set(EXTRA[slug] || []);
    slug.split("-").forEach(function (token) {
      if (token.length >= 4 && !STOP.has(token)) set.add(token);
    });
    entry.addon.toLowerCase().split(/[^a-z0-9]+/).forEach(function (token) {
      if (token.length >= 4 && !STOP.has(token)) set.add(token);
    });
    return Array.from(set);
  }

  function parseUrl(value) {
    const raw = String(value || "").trim();
    if (!raw) return null;
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : "https://" + raw;
    let url;
    try { url = new URL(withScheme); } catch (error) { return null; }
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname || !url.hostname.includes(".")) return null;
    return url;
  }

  function geographyFromUrl(url) {
    if (!url) {
      return {
        status: "BLOCKED",
        label: "",
        tld: "",
        note: "No website address was supplied, so the audit has no country-code domain signal."
      };
    }
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const labels = host.split(".").filter(Boolean);
    let tld = labels[labels.length - 1] || "";
    if (labels.length >= 2 && labels[labels.length - 1] === "uk" && labels[labels.length - 2] === "co") tld = "uk";
    if (!TLD[tld]) {
      return {
        status: "BLOCKED",
        label: "",
        tld: tld,
        note: "The domain ." + (tld || "unknown") + " has no country-code signal in this audit. A service area is not established."
      };
    }
    return {
      status: "SUPPORTED",
      label: TLD[tld],
      tld: tld,
      note: "The domain uses ." + tld + ", a country-code signal for " + TLD[tld] + ". This does not establish the towns served."
    };
  }

  function scoreEntry(url, entry) {
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const hostTokens = host.split(/[^a-z0-9]+/).filter(Boolean);
    const pathTokens = decodeURIComponent(url.pathname).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const compactHost = hostTokens.join("");
    const slug = slugOf(entry);
    let score = 0;
    const reasons = [];
    keywords(entry).forEach(function (key) {
      if (hostTokens.indexOf(key) !== -1) {
        score += 5;
        reasons.push(key);
      } else if (pathTokens.indexOf(key) !== -1) {
        score += 2;
        reasons.push(key);
      }
    });
    if (compactHost.indexOf(slug.replace(/-/g, "")) !== -1 && slug.replace(/-/g, "").length >= 4) {
      score += 6;
      reasons.push(slug);
    }
    return { entry: entry, slug: slug, score: score, reasons: reasons };
  }

  function pageText(retrieved) {
    const pages = retrieved && retrieved.pages || [];
    return pages.map(function (page) {
      return [page.title, page.description, (page.headings || []).join(" "), (page.paragraphs || []).join(" "), (page.links || []).join(" "), page.schema || ""].join(" ");
    }).join(" ").toLowerCase();
  }

  function identifyFromPages(retrieved, catalogue) {
    const text = pageText(retrieved);
    if (!text) return null;
    const ranked = (catalogue.entries || []).map(function (entry) {
      const slug = slugOf(entry);
      let score = 0;
      (EXTRA[slug] || []).concat([String(entry.addon || "").toLowerCase()]).forEach(function (key) {
        if (!key || key.length < 4) return;
        const pattern = new RegExp("\\b" + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b");
        if (pattern.test(text)) score += 5;
      });
      if (text.indexOf(String(entry.addon || "").toLowerCase()) !== -1) score += 6;
      return { entry: entry, slug: slug, score: score };
    }).filter(function (row) { return row.score > 0; }).sort(function (a, b) {
      return b.score - a.score || a.slug.localeCompare(b.slug);
    });
    const best = ranked[0];
    const second = ranked[1] ? ranked[1].score : 0;
    return best && best.score >= 5 && best.score - second >= 3 ? best : null;
  }

  function identifyNiche(value, catalogue) {
    const url = parseUrl(value);
    if (!url) return { url: null, match: null, ranked: [], geography: geographyFromUrl(null) };
    const ranked = (catalogue.entries || []).map(function (entry) {
      return scoreEntry(url, entry);
    }).filter(function (row) { return row.score > 0; }).sort(function (a, b) {
      return b.score - a.score || a.slug.localeCompare(b.slug);
    });
    const best = ranked[0];
    const second = ranked[1] ? ranked[1].score : 0;
    const match = best && best.score >= 5 && best.score - second >= 3 ? best : null;
    return { url: url, match: match, ranked: ranked.slice(0, 3), geography: geographyFromUrl(url) };
  }

  function sourceList(pack) {
    const sources = [{
      id: "S-1",
      label: "What you told us",
      detail: pack.noWebsite
        ? "You told us there is no website and named the kind of business."
        : "You gave us the website address " + pack.url + "."
    }, {
      id: "S-3",
      label: "CariFive list of business types",
      detail: "The list of business types on this website. It names the kind of business we are reading. It is not a statement by the business."
    }];
    if (pack.url) {
      sources.push({
        id: "S-2",
        label: "Domain name",
        detail: "The host name on the supplied address is a public label. It is not the body of a page."
      });
    }
    sources.push({
      id: "S-4",
      label: "Pages we could open",
      detail: pack.retrieved
        ? "We opened public pages and kept the quotes with their addresses."
        : "No page body was retrieved. This static website does not download other origins. Items that need page text stay BLOCKED."
    });
    (pack.retrieved && pack.retrieved.pages || []).forEach(function (page, index) {
      sources.push({
        id: "S-" + (10 + index),
        label: page.title || "Retrieved public page",
        detail: page.url
      });
    });
    return sources;
  }

  function protocolQuestions(niche) {
    const name = niche ? niche.addon : "this business";
    return [
      ["business-name", "identity", "Is a business name stated on the public website for " + name + "?"],
      ["services-listed", "offer", "Which " + name + " services are listed on the public website?"],
      ["audience", "offer", "Who does the public website say the " + name + " work is for?"],
      ["service-area", "geography", "Which places does the public website name for " + name + "?"],
      ["commercial-terms", "offer", "Are prices, packages, or booking terms for " + name + " stated publicly?"],
      ["contact", "presence", "Is a public contact route for " + name + " stated?"],
      ["hours", "presence", "Are hours or availability for " + name + " stated on the public website?"],
      ["premises", "presence", "Are premises, people, or coverage for " + name + " described publicly?"],
      ["neighbouring", "offer", "Does the public website distinguish " + name + " from neighbouring services?"],
      ["third-party", "presence", "Do the supplied sources include a third-party public mention of this " + name + " business?"]
    ];
  }

  function factFor(retrieved, questionId) {
    const facts = retrieved && retrieved.facts || [];
    return facts.find(function (fact) { return fact.questionId === questionId && fact.quote; }) || null;
  }

  function sourceIdForQuote(sources, fact) {
    const hit = sources.find(function (source) { return fact.sourceUrl && source.detail === fact.sourceUrl; });
    return hit ? hit.id : "S-4";
  }

  function pushItem(items, fields) {
    items.push(Object.assign({
      id: "E-" + String(items.length + 1).padStart(3, "0"),
      swot: null
    }, fields));
  }

  function buildItems(pack, sources) {
    const items = [];
    const niche = pack.niche;
    pushItem(items, {
      topic: "website",
      group: "identity",
      question: "Which website address was supplied for the public-evidence audit?",
      status: pack.url ? "SUPPORTED" : "BLOCKED",
      sourceId: "S-1",
      observation: pack.url
        ? "You gave us the website address " + pack.url + "."
        : "You told us there is no website address.",
      establishes: pack.url
        ? "A website address is on the record."
        : "The absence of a website address is on the record.",
      doesNotEstablish: "Who operates the address, or any sentence on a page at that address."
    });
    const retrieved = !!pack.retrieved;
    pushItem(items, {
      topic: "retrieval",
      group: "presence",
      question: "Were public pages retrieved for this audit?",
      status: retrieved ? "SUPPORTED" : "BLOCKED",
      sourceId: "S-4",
      observation: retrieved
        ? "We opened public pages and kept " + (pack.retrieved.facts || []).length + " quoted passage(s)."
        : "We could not open a public page for this reading.",
      establishes: retrieved
        ? "A quote is marked VERIFIED only when it comes from a page we opened."
        : "Page text, offers, and competitor names were not read from the site.",
      doesNotEstablish: "The commercial position of the business."
    });
    pushItem(items, {
      topic: "niche",
      group: "identity",
      question: "Which business type is this audit filed under?",
      status: niche ? "SUPPORTED" : "BLOCKED",
      sourceId: niche ? "S-3" : "S-1",
      observation: niche
        ? "The business type is " + niche.addon + " in " + niche.industry + " / " + niche.family + ". " + niche.method
        : "No business type was identified from the address or selected from the checklist.",
      establishes: niche ? "The audit is filed under " + niche.addon + "." : "The audit has no business type filing.",
      doesNotEstablish: "That the business uses this label on its own pages."
    });
    pushItem(items, {
      topic: "geography",
      group: "geography",
      question: "What geography signal is on the public domain?",
      status: pack.geography.status,
      sourceId: pack.url ? "S-2" : "S-1",
      observation: pack.geography.note,
      establishes: pack.geography.status === "BLOCKED"
        ? "No country-code service area is established."
        : "A country-code signal points at " + pack.geography.label + ".",
      doesNotEstablish: "The towns, districts, or countries actually served."
    });
    if (pack.hint && niche && pack.hint.slug !== niche.slug) {
      pushItem(items, {
        topic: "niche-hint",
        group: "identity",
        question: "Did the page you opened name a different kind of business from the address?",
        status: "SUPPORTED",
        sourceId: "S-1",
        observation: "The link carried " + pack.hint.addon + ". The address match filed the audit under " + niche.addon + ".",
        establishes: "Both signals are on the record and they differ.",
        doesNotEstablish: "Which label the business would choose."
      });
    }
    protocolQuestions(niche).forEach(function (row) {
      const fact = factFor(pack.retrieved, row[0]);
      if (fact) {
        pushItem(items, {
          topic: row[0],
          group: row[1],
          question: row[2],
          status: "VERIFIED",
          sourceId: sourceIdForQuote(sources, fact),
          observation: "Quoted public wording: “" + fact.quote.trim() + "”",
          establishes: "Those words appear in the supplied public source.",
          doesNotEstablish: "Any plan, target, or claim beyond that wording.",
          swot: fact.swot || null
        });
      } else {
        pushItem(items, {
          topic: row[0],
          group: row[1],
          question: row[2],
          status: "BLOCKED",
          sourceId: "S-4",
          observation: "The public page text required for this question was not in the sources.",
          establishes: "The question stays open.",
          doesNotEstablish: "A substitute answer. None is added."
        });
      }
    });
    const competitors = pack.retrieved && pack.retrieved.competitors || [];
    if (!competitors.length) {
      pushItem(items, {
        topic: "competitor-set",
        group: "competitor",
        question: "Which competing organisations are named in the supplied public sources?",
        status: "BLOCKED",
        sourceId: "S-4",
        observation: "No competing organisation is named in the sources supplied to this audit.",
        establishes: "The competitor set is not established.",
        doesNotEstablish: "Market share, rank, or a list of organisations. No name is added to fill the gap."
      });
    } else {
      competitors.forEach(function (competitor) {
        pushItem(items, {
          topic: "competitor",
          group: "competitor",
          question: "Is " + competitor.name + " named in a supplied public source?",
          status: "VERIFIED",
          sourceId: sourceIdForQuote(sources, { sourceUrl: competitor.sourceUrl }),
          observation: "The supplied source names " + competitor.name + ". " + (competitor.note || ""),
          establishes: competitor.name + " appears in the supplied public source.",
          doesNotEstablish: "Share, rank, or a response to that organisation."
        });
      });
    }
    ["Strengths", "Weaknesses", "Opportunities", "Threats"].forEach(function (quadrant) {
      const code = quadrant[0];
      const tagged = items.filter(function (item) { return item.swot === code; });
      pushItem(items, {
        topic: "swot-" + code,
        group: "swot",
        question: "Which supplied public observations are marked as " + quadrant.toLowerCase() + "?",
        status: tagged.length ? "VERIFIED" : "BLOCKED",
        sourceId: tagged.length ? tagged[0].sourceId : "S-4",
        observation: tagged.length
          ? "Marked from quoted sources: " + tagged.map(function (item) { return item.id; }).join(", ") + "."
          : "No supplied public quote is marked as " + quadrant.toLowerCase() + ".",
        establishes: tagged.length
          ? "The quadrant cites only those evidence IDs."
          : "The quadrant is not established.",
        doesNotEstablish: "A judgement added without a source."
      });
    });
    return items;
  }

  function topicNote(topic, nicheName) {
    const name = nicheName || "the business";
    const notes = {
      website: "The address tells us which public pages to open. On its own it does not show services, prices, or the legal name. The host name can hint at the trade. That hint is kept only when one business type leads the others by a clear margin.",
      retrieval: "The words on the page are the difference between a hint and a public statement. Quotes from pages we opened can be marked VERIFIED. If a page could not be opened, the question stays open. We do not copy a typical description in as if the website had said it. Silence stays silence.",
      niche: "This is the kind of business we are reading for " + name + ". It comes from the website address, or from the type you chose when the address was not clear. The industry and the family are only there to place the reading. They are not a description of demand.",
      "niche-hint": "Two labels can arrive at once: one from the page the client opened, and one from the address. The audit keeps both. The filing label is the address match when that match is clear. The other label stays on the record so a correction can confirm either one.",
      geography: "A country-code domain is a geographic signal, not a service map. Germany on a .de address means the signal points at Germany. It does not list cities, travel limits, or licences. Towns belong on the checklist, in the client’s own words, after this audit.",
      "business-name": "A business name is established only when public wording states it. The host name is not rewritten into a legal name. Initials, a person’s name, or a trading name are not guessed from the domain.",
      "services-listed": "Services are established only from words on the public record for " + name + ". The audit does not translate a niche label into a menu of jobs. If the pages were not retrieved, the service list stays BLOCKED rather than borrowing a typical menu for the business type.",
      audience: "Audience means the people the public wording names. It is not a target we invent. If the pages do not name a customer, the audience stays open. Our own description of this kind of business is not treated as the website’s wording.",
      "service-area": "A service area is a list of places stated publicly. The country-code signal is a different evidence item and is not copied into this one. Overlap between the two is noted only when both exist. A missing page leaves the place list BLOCKED.",
      "commercial-terms": "Prices, packages, and booking terms count only when the public wording states them. A blank is not read as high, low, or missing on purpose. No rate is estimated from the niche.",
      contact: "A contact route is a public phone, form, or address on the record. The audit does not search private directories and does not invent a route from the domain. Absence of a retrieved page leaves the route BLOCKED.",
      hours: "Hours and availability are calendar facts. They are recorded when the public wording states them. They are not inferred from the trade’s usual season. A blocked item means the hours were not in the sources.",
      premises: "Premises, named people, and coverage statements are identity facts. They help a reader see whether the public record shows a place or a person. They are not a capacity study. If the pages were not read, this stays BLOCKED.",
      neighbouring: "Neighbouring services matter when the public website draws the line itself. We do not draw that line from the industry family. If the website’s own distinction was not on the pages, the item stays open.",
      "third-party": "A third-party mention has to be inside the supplied sources, with a traceable address. Reviews, directories, and articles are not added from memory. If none were supplied, the item is BLOCKED.",
      "competitor-set": "Competitor analysis lists organisations named in the supplied public sources and nowhere else. An empty set is BLOCKED. It is not filled with well-known brands for the niche, and it is not filled with businesses from other audits.",
      competitor: "A named organisation is recorded because the supplied source names it. The audit quotes that fact and stops. Share, reputation, and any response are outside this item.",
      "swot-S": "Strengths are public observations already marked on a quoted source. The quadrant does not praise the business and does not convert a niche label into a strength.",
      "swot-W": "Weaknesses are public observations already marked on a quoted source. A page we could not open is not rewritten as a weakness of the business. It is a limit of what we could read.",
      "swot-O": "Opportunities here mean public observations marked as such on a source. The word is not an invitation to act. No opening is proposed from the niche alone.",
      "swot-T": "Threats here mean public observations marked as such on a source. No outside risk is added to complete the quadrant."
    };
    return notes[topic] || "This item stays inside the public sources supplied to the audit.";
  }

  function boundary(item) {
    return "Status " + item.status + " stays on " + item.id + ". Source " + item.sourceId + " is the basis for the observation. The observation is not a goal and not a target. Where the source is silent, the status stays " + item.status + " and the silence is left visible. A later checklist can correct a fact. The correction is stored beside this record. It does not erase the status.";
  }

  function itemParagraphs(item, nicheName, mode) {
    const lead = "Evidence " + item.id + " asks: " + item.question + " Status: " + item.status + ". Source: " + item.sourceId + ".";
    const observed = "Observation. " + item.observation;
    const bounds = "This establishes: " + item.establishes + " This does not establish: " + item.doesNotEstablish;
    if (mode === "summary") {
      return [lead + " " + observed, bounds];
    }
    return [
      lead,
      observed,
      bounds,
      topicNote(item.topic, nicheName),
      boundary(item),
      "ID " + item.id + " stays with the other " + item.group + " findings. It is a finding, not a task and not a target. The growth brief may cite it after the checklist. It may not invent a second observation for it."
    ];
  }

  function groupItems(items, group) {
    return items.filter(function (item) { return item.group === group; });
  }

  function counts(items) {
    return STATUSES.reduce(function (map, status) {
      map[status] = items.filter(function (item) { return item.status === status; }).length;
      return map;
    }, {});
  }

  function filingLine(pack) {
    if (!pack.niche) return "No business type is on the filing line.";
    return pack.niche.addon + " · " + pack.niche.family + " · " + pack.niche.industry + ".";
  }

  function buildDocuments(pack) {
    const items = pack.items;
    const tally = counts(items);
    const name = pack.niche ? pack.niche.addon : "the business";
    const place = pack.geography.label || "no country-code signal";
    const summary = {
      kind: "summary",
      kicker: "Summary / Decision brief",
      title: "What the public record shows",
      meta: filingLine(pack) + " " + (pack.url || "No website supplied") + ". " + place + ".",
      sections: [
        {
          id: "how-to-read",
          heading: "How to read this brief",
          paragraphs: [
            "This brief is the short half of a public-evidence audit. It records what was supplied, what a source supports, and what stays blocked. It is a decision about the record, not a decision about the business.",
            "Goals, corrections, and uploads belong on the checklist that follows. A consulting brief is written only after that checklist is submitted. Nothing in these pages sets a target or a campaign.",
            "Three labels are used. VERIFIED means the words were in a retrieved public source supplied to the audit. SUPPORTED means a signal is on the record, such as an address the client typed or a single business type match, without a page quote. BLOCKED means the source needed for the question was not available. A blocked item is left open.",
            "Length follows the evidence. Each finding below is one item from the list. No extra finding is added to lengthen the brief, and no finding is dropped to shorten it. The detailed audit carries the same IDs with the source notes.",
            "The answer is not placed in the first lines. The labels and the business line come first, so a count is not mistaken for a conclusion about the business. VERIFIED is only a quote from a page we opened. SUPPORTED is a signal on the record, such as the address you typed, a clear match to a kind of business, or a country-code on the domain. BLOCKED is a question whose page text we could not open. Those three words are the whole vocabulary of this brief.",
            "A blocked question is not filled from what businesses of this kind often publish. The business type name is a filing label. It is not a list of services, a map, or a set of competitors. If the pages were not read, the brief says so and stops."
          ]
        },
        {
          id: "filing",
          heading: "Filing line",
          paragraphs: [
            "Address. " + (pack.url || "None supplied.") + " Business. " + (pack.niche ? pack.niche.addon : "None") + ". Industry. " + (pack.niche ? pack.niche.industry : "None") + ". Family. " + (pack.niche ? pack.niche.family : "None") + ".",
            pack.niche ? pack.niche.method : "No filing method was available.",
            "Geography signal. " + pack.geography.note,
            "Evidence counts. VERIFIED " + tally.VERIFIED + ". SUPPORTED " + tally.SUPPORTED + ". BLOCKED " + tally.BLOCKED + ". The IDs run from " + items[0].id + " to " + items[items.length - 1].id + "."
          ]
        },
        {
          id: "established",
          heading: "What is established",
          paragraphs: items.filter(function (item) { return item.status !== "BLOCKED"; }).map(function (item) {
            return itemParagraphs(item, name, "summary")[0] + " " + itemParagraphs(item, name, "summary")[1];
          })
        },
        {
          id: "open",
          heading: "What stays open",
          paragraphs: items.filter(function (item) { return item.status === "BLOCKED"; }).map(function (item) {
            return item.id + " BLOCKED. " + item.question + " " + item.observation + " " + item.doesNotEstablish;
          })
        },
        {
          id: "evidence-index",
          heading: "Findings at a glance",
          paragraphs: ["The same IDs, in the same order, with the status only. The detailed audit repeats each row in full."].concat(items.map(function (item) {
            return item.id + " · " + item.status + " · " + item.question;
          }))
        },
        {
          id: "beside-the-detail",
          heading: "Beside the detailed audit",
          paragraphs: [
            "The detailed audit repeats every ID. It adds the competitor analysis, the SWOT quadrants, the source list, and the note on how each status was applied. Read the detail when an ID in this brief is too compressed to judge.",
            "Competitor names appear only in the detailed audit, and only when a supplied source states them. This brief does not preview names that are not established. SWOT quadrants are the same: open when no quote is marked, cited when a quote is marked.",
            "The checklist that follows is pre-filled with the observations above. Red text on that checklist is an example to change. It is not a finding from this brief. After the checklist is submitted, the consulting brief can support or challenge the goals against these IDs."
          ]
        }
      ]
    };
    if (!summary.sections[2].paragraphs.length) {
      summary.sections[2].paragraphs.push("No item is VERIFIED or SUPPORTED. The open section carries the findings.");
    }

    function sectionFor(id, heading, group) {
      const grouped = groupItems(items, group);
      const intro = {
        identity: "This part covers the address, whether we could open the pages, the kind of business, and any public name. It says who the reading is about. It does not say what the business wants.",
        geography: "Geography in this audit is a signal from the domain plus any places named in public wording. The two are kept apart so a country-code is not mistaken for a service map.",
        offer: "The offer is whatever the public wording lists for " + name + ": services, audience, prices, and any line the website draws around neighbouring work. Our own description is not pasted in as the offer.",
        presence: "This part is contact, hours, premises, and mentions by other public sources. If we could not open the pages, these stay open even when the address itself is known.",
        competitor: "Competitor analysis names only organisations that appear on the public pages we opened. If those pages name nobody, the set is BLOCKED and no organisation is inserted. We list the names the page itself presents, keep the source, and stop. We do not rank them and we do not import names from memory.",
        swot: "SWOT sorts quoted public observations that the opened pages already support as a strength, a weakness, an opportunity, or a threat. Unmarked quotes stay on their own IDs and are not forced into a quadrant. Empty quadrants are BLOCKED. A quadrant is not a prompt to act."
      };
      const paragraphs = [intro[group] || "This section lists the evidence items in this group."];
      grouped.forEach(function (item) {
        itemParagraphs(item, name, "detailed").forEach(function (paragraph) { paragraphs.push(paragraph); });
      });
      if (grouped.length === 0) paragraphs.push("No evidence item is filed in this group.");
      return { id: id, heading: heading, paragraphs: paragraphs };
    }

    const detailed = {
      kind: "detailed",
      kicker: "Detailed audit",
      title: "Public evidence, item by item",
      meta: filingLine(pack) + " Registry " + items[0].id + "–" + items[items.length - 1].id + ".",
      sections: [
        {
          id: "scope",
          heading: "Scope",
          paragraphs: [
            "This is the long half of a two-part public-evidence audit for " + name + ". The summary states the same IDs in short form. This part keeps the competitor analysis, the SWOT, every finding, and the sources.",
            "We read the public record you pointed us to: the website address if there is one, the kind of business, the country signal on the domain, and any quotes from pages we opened. Private accounts, staff knowledge, and goals are outside this reading. Goals arrive later, on the checklist, and are not used here.",
            "No banner is applied to the business. An item is VERIFIED, SUPPORTED, or BLOCKED. Those words describe the source. They do not describe readiness, and they do not instruct a change.",
            "If a page could not be opened, S-4 records that limit and the questions that needed the page stay BLOCKED. The gaps stay visible, at the length of the questions asked. We do not invent the missing page."
          ]
        },
        {
          id: "method",
          heading: "Method",
          paragraphs: [
            "We read the website address and compare its words with the kinds of business CariFive already knows. A match is kept only when one kind of business leads clearly. A tie is not a match. You can then choose the kind of business yourself. That choice is SUPPORTED as your statement, not VERIFIED as words on the page.",
            "Country-code domains are read from the host. A .de address signals Germany. A generic host such as .com does not. The signal is SUPPORTED when present and BLOCKED when absent. It is never treated as the service area.",
            "Quotes are marked VERIFIED only when we opened the page and can show the address beside the words. If the page could not be opened, we leave the question BLOCKED. Inventing the page is rejected.",
            "Competitor names are copied only from those opened pages. We do not keep a private list of competitors, and we do not place a quote in SWOT unless the page itself supports that reading."
          ]
        },
        {
          id: "how-an-id-is-built",
          heading: "How an evidence ID is built",
          paragraphs: [
            "Each ID has the same parts. The question is the public fact the audit is willing to record. The status is VERIFIED, SUPPORTED, or BLOCKED. The source ID points at the source list. The observation is the wording or the signal. Two further sentences limit the claim: what the row establishes, and what it does not establish.",
            "An ID is not created to balance the SWOT labels, and it is not created to reach a page count. The set is the address, whether the pages opened, the kind of business, the geography signal, the public questions for that business, the competitor set, and the four SWOT rows. A quote from a page we opened changes the matching question from BLOCKED to VERIFIED. A named organisation on that page becomes a competitor row. No other IDs are minted.",
            "The summary uses the same IDs in fewer sentences. If the summary and this audit seem to differ, the observation in this audit is the one attached to the source. The checklist copies that observation into a box the client can edit. The ID stays. A correction is a new sentence beside the row. It does not issue a new status.",
            "When no page could be opened, questions that need page text stay BLOCKED so the gap is visible. They are not answered from what businesses of this kind usually say. A heating company does not gain a list of boiler jobs because we know the trade. A hotel does not gain a list of guest extras because other hotels sell them. The row waits.",
            "Source IDs stay put for this reading. S-1 is what you submitted. S-2 is the domain, when an address exists. S-3 is CariFive’s list of business types. S-4 is whether the pages opened, including a plain statement when they did not. Opened pages start at S-10. A sentence with no source ID is not a finding."
          ]
        },
        {
          id: "reading-competitor-and-swot",
          heading: "Reading competitor analysis and SWOT",
          paragraphs: [
            "Competitor analysis is a list, not a league table. A row exists when a supplied public source names another organisation. The row records the name, the source ID, and the limit of the claim. It does not record share, reputation, or a response. If the sources name nobody, one row records that the set is BLOCKED. Well-known brands for the business type are not imported to make the list look complete.",
            "The empty set is information. It means this audit cannot compare " + name + " with named operators. It does not mean the business has no competitors, and it does not mean the market was studied and found empty. Those would be different claims, and they are not in the sources.",
            "SWOT rows sort quotes the opened pages already support. Strengths, weaknesses, opportunities, and threats are four labels on the record, not four prompts. An unmarked quote stays on its own ID and is not pushed into a quadrant to fill a page. An empty quadrant is BLOCKED. That empty row is a limit of what we could read. It is not a criticism of " + name + " and it is not an opening we invented.",
            "When an opened page supports a quote, the quadrant cites that finding and no others. The growth brief, after the checklist, may discuss the goal in light of that ID. This audit does not start that discussion."
          ]
        },
        sectionFor("identity", "Business identity", "identity"),
        sectionFor("geography", "Geography", "geography"),
        sectionFor("offer", "Public offer", "offer"),
        sectionFor("presence", "Public presence", "presence"),
        sectionFor("competitor-analysis", "Competitor analysis", "competitor"),
        sectionFor("swot", "SWOT", "swot"),
        {
          id: "evidence-registry",
          heading: "Findings, one by one",
          paragraphs: ["Every item is listed once, with its status and source. The discussions above use the same IDs."].concat(items.map(function (item) {
            return item.id + " · " + item.status + " · " + item.sourceId + " · " + item.question;
          }))
        },
        {
          id: "sources",
          heading: "Sources",
          paragraphs: pack.sources.map(function (source) {
            return source.id + " · " + source.label + ". " + source.detail;
          })
        },
        {
          id: "status-labels",
          heading: "Status labels",
          paragraphs: [
            "VERIFIED. The wording is in a public source supplied to this audit, and the evidence item quotes it. The label does not extend past the quote.",
            "SUPPORTED. A signal or a client statement is on the record, and a page quote is not. The website address, a clear business type match, a selected business type, and a country-code domain are typical SUPPORTED items.",
            "BLOCKED. The source this question needs was not available. The item records the gap. It does not borrow a typical answer for " + name + " and it does not convert the gap into a fault of the business.",
            "Counts on this audit: VERIFIED " + tally.VERIFIED + ", SUPPORTED " + tally.SUPPORTED + ", BLOCKED " + tally.BLOCKED + "."
          ]
        },
        {
          id: "limits",
          heading: "Limits",
          paragraphs: [
            "We cannot see pages that did not open. We cannot see bookings, margins, staff hours, or licences unless those words are on a public page we opened. We cannot confirm that you control the address.",
            "A website address can use words that fit more than one kind of business. We keep a match only when one kind leads clearly, so a shared word such as insurance does not pick a single business. When the lead is missing, your own choice is what we use, and the unclear match stays visible here.",
            "Corrections on the checklist are the client’s account. They sit beside the status. They do not convert BLOCKED into VERIFIED and they do not delete a quote."
          ]
        },
        {
          id: "handoff",
          heading: "What you do next",
          paragraphs: [
            "The next page is a checklist pre-filled from these observations. The client writes goals, corrects anything the record got wrong, and submits the checklist. Example answers on that page are printed in red and marked as examples to change. They are not part of this audit.",
            "Until that submission, there is no consulting brief. The brief is the first place that lines the stated goals up with these findings, including the gaps above."
          ]
        }
      ]
    };

    [summary, detailed].forEach(function (doc) {
      const measured = measure(doc);
      doc.words = measured.words;
      doc.pages = measured.pages;
    });
    return { summary: summary, detailed: detailed };
  }

  function createAudit(input) {
    const catalogue = input.catalogue || { entries: [] };
    const noWebsite = !!input.noWebsite;
    const parsed = noWebsite ? null : parseUrl(input.url);
    if (!noWebsite && input.url && !parsed) return { error: "bad-url" };
    const identified = parsed ? identifyNiche(parsed.toString(), catalogue) : { match: null, ranked: [], geography: geographyFromUrl(null) };
    const fromPages = parsed && !identified.match ? identifyFromPages(input.retrieved, catalogue) : null;
    const hint = input.addonSlug ? entryBySlug(catalogue, input.addonSlug) : null;
    let niche = null;
    if (identified.match) {
      niche = {
        addon: identified.match.entry.addon,
        industry: identified.match.entry.industry,
        family: identified.match.entry.family,
        url: identified.match.entry.url,
        slug: identified.match.slug,
        method: "The website address matched " + identified.match.entry.addon + " more clearly than any other kind of business."
      };
    } else if (fromPages) {
      niche = {
        addon: fromPages.entry.addon,
        industry: fromPages.entry.industry,
        family: fromPages.entry.family,
        url: fromPages.entry.url,
        slug: fromPages.slug,
        method: "The public pages matched " + fromPages.entry.addon + " more clearly than any other kind of business."
      };
    } else if (hint && parsed) {
      niche = {
        addon: hint.entry.addon,
        industry: hint.entry.industry,
        family: hint.entry.family,
        url: hint.entry.url,
        slug: hint.slug,
        method: "The website did not identify one kind of business. The reading uses " + hint.entry.addon + "."
      };
    } else if (parsed) {
      niche = {
        addon: "General business",
        industry: "Business",
        family: "General",
        url: "",
        slug: "general",
        method: "The public pages did not match one listed kind of business. The reading stays with what those pages say."
      };
    } else if (hint) {
      niche = {
        addon: hint.entry.addon,
        industry: hint.entry.industry,
        family: hint.entry.family,
        url: hint.entry.url,
        slug: hint.slug,
        method: noWebsite
          ? "No website was given. You chose " + hint.entry.addon + "."
          : "The website address did not identify one kind of business. You chose " + hint.entry.addon + "."
      };
    }
    if (!niche) {
      return {
        error: "niche-required",
        ranked: identified.ranked.map(function (row) {
          return { slug: row.slug, addon: row.entry.addon, score: row.score };
        })
      };
    }
    const pack = {
      url: parsed ? parsed.toString() : "",
      noWebsite: noWebsite || !parsed,
      niche: niche,
      hint: hint ? { slug: hint.slug, addon: hint.entry.addon } : null,
      geography: identified.geography,
      retrieved: input.retrieved || null
    };
    pack.sources = sourceList(pack);
    pack.items = buildItems(pack, pack.sources);
    const documents = buildDocuments(pack);
    const audit = {
      id: auditId(pack),
      url: pack.url,
      noWebsite: pack.noWebsite,
      niche: pack.niche,
      geography: pack.geography,
      items: pack.items,
      sources: pack.sources,
      summary: documents.summary,
      detailed: documents.detailed,
      pageCount: { summary: documents.summary.pages, detailed: documents.detailed.pages }
    };
    return { audit: audit };
  }

  function auditId(pack) {
    const raw = [pack.url, pack.niche && pack.niche.slug, pack.items.map(function (item) {
      return item.id + item.status;
    }).join(",")].join("|");
    let hash = 5381;
    for (let i = 0; i < raw.length; i += 1) hash = ((hash << 5) + hash) ^ raw.charCodeAt(i);
    return "A-" + (hash >>> 0).toString(16);
  }

  function exampleGoal(niche) {
    const industry = niche && niche.industry || "";
    if (industry.indexOf("Hospitality") === 0) return "We want more direct bookings in the months that are quiet for us.";
    if (industry.indexOf("Professional") === 0) return "We want enquiries from buyers who already need the work we are set up to do.";
    if (industry.indexOf("Finance") === 0) return "We want a clearer public explanation of who we can help, without promising an outcome.";
    if (industry.indexOf("Local") === 0) return "We want a fuller diary for the work we already do, in the places we already serve.";
    return "We want more of the work we are already set up to deliver.";
  }

  function checklistFromAudit(audit) {
    const goal = exampleGoal(audit.niche);
    return {
      auditId: audit.id,
      intro: "We filled in what the public audit found. Red text is an example. Change it. It is not a finding and it is not your answer.",
      exampleGoal: goal,
      exampleCorrection: "The public website names a second town, which this audit did not retrieve.",
      exampleConstraint: "We can take four extra jobs a week, and we do not travel past 30 kilometres.",
      exampleName: "Northline Heating",
      exampleGeography: "Leipzig and the towns around it",
      fields: [
        { id: "businessName", label: "Your business name", value: "", example: "Northline Heating" },
        { id: "website", label: "Website", value: audit.url || "", example: "" },
        { id: "niche", label: "What kind of business this is", value: audit.niche ? audit.niche.addon : "", example: "" },
        {
          id: "geography",
          label: "Where you work",
          value: audit.geography && audit.geography.status === "SUPPORTED" ? audit.geography.label : "",
          hint: audit.geography && audit.geography.status === "SUPPORTED" ? "Pre-filled from the domain signal only." : "",
          example: "Leipzig and the towns around it"
        },
        { id: "goals", label: "What you want this year", value: "", example: goal, required: true },
        { id: "constraints", label: "Limits you want kept in view", value: "", example: "We can take four extra jobs a week, and we do not travel past 30 kilometres." }
      ],
      corrections: audit.items.map(function (item) {
        return {
          id: item.id,
          label: item.id + " · " + item.status + " · " + item.question,
          value: item.observation,
          example: ""
        };
      })
    };
  }

  function normaliseAnswers(raw, model) {
    const answers = raw || {};
    const corrections = {};
    (model.corrections || []).forEach(function (row) {
      const value = answers.corrections && answers.corrections[row.id];
      corrections[row.id] = typeof value === "string" ? value.trim() : row.value;
    });
    return {
      businessName: String(answers.businessName || "").trim(),
      website: String(answers.website || "").trim(),
      niche: String(answers.niche || "").trim(),
      geography: String(answers.geography || "").trim(),
      goals: String(answers.goals || "").trim(),
      constraints: String(answers.constraints || "").trim(),
      corrections: corrections
    };
  }

  function submitChecklist(audit, raw, via) {
    const model = checklistFromAudit(audit);
    const answers = normaliseAnswers(raw, model);
    if (!answers.goals) return { error: "goals-required" };
    if (answers.goals === model.exampleGoal) return { error: "example-goal" };
    return {
      submission: {
        auditId: audit.id,
        submitted: true,
        via: via || "form",
        answers: answers,
        exampleGoal: model.exampleGoal
      }
    };
  }

  function parseChecklistUpload(text, audit) {
    let data;
    try { data = JSON.parse(text); } catch (error) { return { error: "bad-file" }; }
    if (!data || data.kind !== "carifive-checklist" || data.version !== 1) return { error: "bad-file" };
    if (data.auditId && data.auditId !== audit.id) return { error: "wrong-audit" };
    return submitChecklist(audit, data.answers || data, "upload");
  }

  function checklistFile(audit, answers) {
    return JSON.stringify({
      kind: "carifive-checklist",
      version: 1,
      auditId: audit.id,
      answers: answers
    }, null, 2);
  }

  function agrees(stated, signal) {
    const a = stated.toLowerCase();
    const b = signal.toLowerCase();
    return a.indexOf(b) !== -1 || b.indexOf(a) !== -1;
  }

  function briefFromSubmission(audit, submission) {
    if (!submission || !submission.submitted) return { error: "checklist-required" };
    const answers = submission.answers;
    if (!answers || !answers.goals) return { error: "goals-required" };
    const niche = audit.niche;
    const supports = [];
    const challenges = [];
    supports.push("The goal is filed against " + niche.addon + " (" + niche.industry + ", " + niche.family + "). The audit ID for that filing is " + audit.items.find(function (item) { return item.topic === "niche"; }).id + ".");
    const geoItem = audit.items.find(function (item) { return item.topic === "geography"; });
    if (audit.geography.status === "SUPPORTED" && answers.geography) {
      if (agrees(answers.geography, audit.geography.label)) {
        supports.push("You place the work in “" + answers.geography + "”. That agrees with the country-code signal for " + audit.geography.label + " on " + geoItem.id + ". Agreement here is support for the place you named, not proof of demand there.");
      } else {
        challenges.push("You place the work in “" + answers.geography + "”. The public domain signal on " + geoItem.id + " points to " + audit.geography.label + ". Those two do not match. The brief keeps your sentence, and it does not treat the domain as your service area.");
      }
    } else if (!answers.geography) {
      challenges.push("The goal does not say where the work happens. " + geoItem.id + " is " + geoItem.status + ". A place cannot be lined up with the public record until you name one.");
    } else {
      supports.push("You place the work in “" + answers.geography + "”. " + geoItem.id + " is BLOCKED, so the public domain neither supports nor contradicts that place. Your sentence is the geography the brief will use.");
    }
    const retrieval = audit.items.find(function (item) { return item.topic === "retrieval"; });
    if (retrieval.status === "BLOCKED") {
      challenges.push("Your goal is “" + answers.goals + "”. " + retrieval.id + " is BLOCKED, so the public pages were not read. The brief can line the goal up with the niche and the place you stated. It cannot claim the website already shows this goal.");
    } else {
      supports.push("Public pages were supplied to the audit (" + retrieval.id + "). The goal is read against those quotes, not against a guessed page.");
    }
    const offer = audit.items.filter(function (item) { return item.group === "offer" && item.status === "VERIFIED"; });
    if (offer.length) {
      supports.push("Verified public offer wording the goal has to live with: " + offer.map(function (item) {
        return item.id + " (“" + item.observation.replace(/^Quoted public wording: “|”$/g, "") + "”)";
      }).join(" ") + ".");
    } else {
      const blockedOffer = audit.items.find(function (item) { return item.topic === "services-listed"; });
      challenges.push("The public offer is not verified. " + blockedOffer.id + " is " + blockedOffer.status + ". The brief does not pretend the website already lists the work in the goal.");
    }
    Object.keys(answers.corrections || {}).forEach(function (id) {
      const item = audit.items.find(function (row) { return row.id === id; });
      if (!item) return;
      if (answers.corrections[id] && answers.corrections[id] !== item.observation) {
        if (item.status === "VERIFIED") {
          challenges.push("You corrected " + id + ", which quotes a public source. The brief keeps the quote and records your correction beside it: “" + answers.corrections[id] + "”.");
        } else {
          supports.push("You corrected " + id + ". The brief uses your account (“" + answers.corrections[id] + "”) as what you say is true, and leaves the public status at " + item.status + ".");
        }
      }
    });
    const goalWords = answers.goals.toLowerCase();
    if (/\b(more|grow|growth|fuller|increase)\b/.test(goalWords) && retrieval.status === "BLOCKED") {
      challenges.push("The goal asks for more. Nothing retrieved from the public pages shows current volume, so the brief cannot say the goal is already visible on the site. The direction stands as your direction.");
    }
    return {
      brief: {
        title: "Consulting brief for growth",
        niche: niche,
        geography: answers.geography,
        goals: answers.goals,
        constraints: answers.constraints,
        businessName: answers.businessName,
        supports: supports,
        challenges: challenges,
        pagesNote: "This brief starts only after the checklist. It uses the goals, the niche, and the geography you submitted, and it cites the public audit."
      }
    };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }

  function documentHtml(doc) {
    const sections = doc.sections.map(function (section) {
      const body = section.paragraphs.map(function (paragraph) {
        return "<p>" + escapeHtml(paragraph) + "</p>";
      }).join("");
      return "<section id=\"" + escapeHtml(section.id) + "\"><h2>" + escapeHtml(section.heading) + "</h2>" + body + "</section>";
    }).join("");
    return "<article class=\"document " + doc.kind + "\" data-kind=\"" + doc.kind + "\" data-pages=\"" + doc.pages + "\"><header class=\"opening\"><p class=\"kicker\">" + escapeHtml(doc.kicker) + "</p><h1>" + escapeHtml(doc.title) + "</h1><p class=\"meta\">" + escapeHtml(doc.meta) + "</p><p class=\"page-count\">" + doc.pages + " pages at the length of this evidence.</p></header>" + sections + "</article>";
  }

  function exampleHtml(text) {
    if (!text) return "";
    return "<p class=\"example\"><span class=\"example-mark\">Example — change this:</span> " + escapeHtml(text) + "</p>";
  }

  function checklistHtml(model) {
    const fields = model.fields.map(function (field) {
      const input = field.id === "goals" || field.id === "constraints"
        ? "<textarea name=\"" + field.id + "\" rows=\"4\">" + escapeHtml(field.value) + "</textarea>"
        : "<input name=\"" + field.id + "\" value=\"" + escapeHtml(field.value) + "\"" + (field.required ? " required" : "") + ">";
      return "<label class=\"field\"><span>" + escapeHtml(field.label) + "</span>" + input + (field.hint ? "<span class=\"hint\">" + escapeHtml(field.hint) + "</span>" : "") + exampleHtml(field.example) + "</label>";
    }).join("");
    const corrections = model.corrections.map(function (row) {
      return "<label class=\"field\"><span>" + escapeHtml(row.label) + "</span><textarea name=\"correction-" + row.id + "\" rows=\"3\">" + escapeHtml(row.value) + "</textarea>" + exampleHtml(row.example) + "</label>";
    }).join("");
    return "<div class=\"checklist\"><p class=\"lede\">" + escapeHtml(model.intro) + "</p>" + fields + "<h2>Corrections</h2><p class=\"lede\">Each box starts with the audit’s observation. Change it if the public record is wrong.</p>" + corrections + "</div>";
  }

  function briefHtml(brief) {
    function list(title, rows) {
      return "<section><h2>" + title + "</h2>" + rows.map(function (row) { return "<p>" + escapeHtml(row) + "</p>"; }).join("") + "</section>";
    }
    return "<article class=\"document brief\"><header class=\"opening\"><p class=\"kicker\">After the checklist</p><h1>" + escapeHtml(brief.title) + "</h1><p class=\"meta\">" + escapeHtml(brief.niche.addon) + " · " + escapeHtml(brief.geography || "Geography not stated") + "</p><p>" + escapeHtml(brief.pagesNote) + "</p></header><section><h2>Your goal</h2><p>" + escapeHtml(brief.goals) + "</p>" + (brief.constraints ? "<p>Limits you named: " + escapeHtml(brief.constraints) + "</p>" : "") + "</section>" + list("Where the public record supports the goal", brief.supports) + list("Where the public record challenges the goal", brief.challenges) + "</article>";
  }

  function priceFor(pricing, slug) {
    const base = pricing.default || {};
    const override = pricing.byAddon && slug ? pricing.byAddon[slug] : null;
    const introMonthly = override && override.introMonthly != null ? override.introMonthly : base.introMonthly;
    const baseAnnual = base.annual || {};
    const overAnnual = (override && override.annual) || {};
    const payMonths = overAnnual.payMonths != null ? overAnnual.payMonths : baseAnnual.payMonths;
    const useMonths = overAnnual.useMonths != null ? overAnnual.useMonths : baseAnnual.useMonths;
    const amount = overAnnual.amount != null ? overAnnual.amount : introMonthly * payMonths;
    return {
      introMonthly: introMonthly,
      annual: {
        payMonths: payMonths,
        useMonths: useMonths,
        amount: amount,
        cancel: overAnnual.cancel || baseAnnual.cancel
      }
    };
  }

  function formatEUR(amount) {
    return "€" + Number(amount).toLocaleString("en-GB");
  }

  function validatePricing(pricing) {
    const slugs = [""].concat(Object.keys((pricing && pricing.byAddon) || {}));
    const errors = [];
    slugs.forEach(function (slug) {
      const price = priceFor(pricing, slug);
      const label = slug || "default";
      if (price.introMonthly * price.annual.payMonths !== price.annual.amount) errors.push(label + ": the yearly amount must equal the monthly price times the months paid.");
      if (price.annual.useMonths < price.annual.payMonths) errors.push(label + ": use months are shorter than pay months.");
    });
    if (pricing.tokensIncluded !== false) errors.push("Tokens are not included.");
    if (!pricing.modelAccess) errors.push("Model access note missing.");
    return { ok: errors.length === 0, errors: errors, price: priceFor(pricing, "") };
  }

  function pricingHtml(pricing, niche) {
    const price = priceFor(pricing, niche && niche.slug);
    const name = niche && niche.addon ? niche.addon : "this niche";
    return "<section id=\"pricing\"><p class=\"kicker\">Yearly support</p><h1>Yearly implementation support for " + escapeHtml(name) + "</h1><p>" + escapeHtml(pricing.plan) + "</p><p class=\"price\">" + formatEUR(price.introMonthly) + " per month, introductory.</p><p>Or pay for " + price.annual.payMonths + " months and use the support for " + price.annual.useMonths + " months: " + formatEUR(price.annual.amount) + " per year.</p><p>" + escapeHtml(price.annual.cancel) + "</p><p>" + escapeHtml(pricing.modelAccess) + " " + escapeHtml(pricing.tokensNote) + "</p><p class=\"hint\">" + escapeHtml(pricing.paymentNote) + "</p></section>";
  }

  function auditPlainText(audit) {
    return [audit.summary, audit.detailed].map(function (doc) {
      return doc.sections.map(function (section) {
        return section.heading + "\n" + section.paragraphs.join("\n");
      }).join("\n");
    }).join("\n");
  }

  function bannedHits(text) {
    const rules = [
      /\bHOLD\b/,
      /\bREFACTOR\b/,
      /\bNOT READY\b/,
      /recommend/i,
      /\byou should\b/i,
      /\bwe suggest\b/i,
      /\baction plan\b/i,
      /\bgrowth plan\b/i
    ];
    return rules.filter(function (rule) { return rule.test(text); }).map(function (rule) { return String(rule); });
  }

  return {
    STATUSES: STATUSES,
    slugOf: slugOf,
    entryBySlug: entryBySlug,
    parseUrl: parseUrl,
    identifyNiche: identifyNiche,
    createAudit: createAudit,
    checklistFromAudit: checklistFromAudit,
    submitChecklist: submitChecklist,
    parseChecklistUpload: parseChecklistUpload,
    checklistFile: checklistFile,
    briefFromSubmission: briefFromSubmission,
    documentHtml: documentHtml,
    checklistHtml: checklistHtml,
    briefHtml: briefHtml,
    pricingHtml: pricingHtml,
    priceFor: priceFor,
    validatePricing: validatePricing,
    formatEUR: formatEUR,
    measure: measure,
    auditPlainText: auditPlainText,
    bannedHits: bannedHits,
    escapeHtml: escapeHtml
  };
});
