"use strict";

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CariFive = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const Marketing = (function () {
    try { return require("./marketing.js"); } catch (error) {
      return (typeof globalThis !== "undefined" && globalThis.CariFiveMarketing) || null;
    }
  })();
  const STATUSES = ["VERIFIED", "SUPPORTED", "BLOCKED"];
  // Page bands measured from Chrome headless print of journey/document.css on A4.
  // The standard public-evidence audit sits at 5 and 15. A longer record steps up.
  function estimatePages(kind, words) {
    if (words < 220) return 1;
    if (words < 480) return 2;
    if (words < 780) return 3;
    return Math.max(4, Math.round(words / 240));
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
    "experiences-activities": ["guidedtour"],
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
      return [page.title, page.ogTitle, page.description, page.ogDescription, page.ogType, page.lang, (page.headings || []).join(" "), (page.paragraphs || []).join(" "), page.nav, (page.linkText || []).join(" "), (page.links || []).join(" "), page.schema || ""].join(" ");
    }).join(" ").toLowerCase();
  }

  function identifyFromPages(retrieved, catalogue) {
    const page = retrieved && retrieved.pages && retrieved.pages[0] || {};
    const text = [page.title, page.ogTitle, page.description, page.ogDescription, (page.headings || []).slice(0, 3).join(" ")].join(" ").toLowerCase();
    if (!text.trim()) return null;
    if (/softwareapplication|businessapplication|white-label|guest-experience layer/i.test([page.schema, page.title, page.description, page.ogDescription].join(" "))) return null;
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
        ? "Opened " + ((pack.retrieved.pages || []).length) + " public page(s). Quotes stay attached to those addresses."
        : "No public page was opened. Items that need page text stay BLOCKED."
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

  function protocolQuestions() {
    return [
      ["business-name", "identity", "What name does the public site state for itself?"],
      ["services-listed", "offer", "Which core sections, services, or products are listed on the opened pages?"],
      ["audience", "offer", "Who do the opened pages say the site is for?"],
      ["navigation", "offer", "Which navigation paths are published on the opened pages?"],
      ["conversion", "offer", "Which calls to action or forms are on the opened pages?"],
      ["commercial-terms", "offer", "Are prices, packages, or booking terms stated on the opened pages?"],
      ["service-area", "geography", "Which place, address, or service area is named on the opened pages?"],
      ["contact", "presence", "Which contact route is published on the opened pages?"],
      ["hours", "presence", "Are hours or availability stated on the opened pages?"],
      ["premises", "presence", "Who or what stands behind the site on the opened pages?"],
      ["trust", "presence", "Which legal or trust pages are linked, such as Impressum or Datenschutz?"],
      ["proof", "presence", "Which social profiles or external proof are linked from the opened pages?"],
      ["technical", "presence", "Which technical and structured-data signals are on the opened pages?"],
      ["content-depth", "offer", "What headings and page text show the depth of the opened pages?"]
    ];
  }

  function checkedPages(pack) {
    const pages = pack.retrieved && pack.retrieved.pages || [];
    if (!pages.length) return pack.url ? "The public website could not be opened, so no page text was checked." : "No website was supplied, so no public page was opened.";
    return "Checked " + pages.length + " opened page(s): " + pages.map(function (page) { return page.url; }).join(", ") + ".";
  }

  function deriveFacts(pack) {
    const facts = (pack.retrieved && pack.retrieved.facts || []).slice();
    const have = {};
    facts.forEach(function (fact) { if (fact && fact.questionId && fact.quote) have[fact.questionId] = true; });
    const pages = pack.retrieved && pack.retrieved.pages || [];
    function add(questionId, quote, sourceUrl) {
      if (have[questionId] || !quote) return;
      have[questionId] = true;
      facts.push({ questionId: questionId, quote: quote, sourceUrl: sourceUrl });
    }
    pages.forEach(function (page) {
      if (page.ogTitle || page.title) add("business-name", page.ogTitle || page.title, page.url);
      const offering = (page.headings || []).slice(0, 8).concat(page.description ? [page.description] : []).join(". ");
      if (offering) add("services-listed", offering, page.url);
      if (page.nav) add("navigation", page.nav, page.url);
      if ((page.ctas || []).length) add("conversion", page.ctas.join(", "), page.url);
      if (page.email || page.phone || page.address) add("contact", [page.email, page.phone, page.address].filter(Boolean).join(". "), page.url);
      if (page.address) add("service-area", page.address, page.url);
      if (page.imprint || page.privacy) add("trust", [page.imprint ? "Impressum" : "", page.privacy ? "Datenschutz" : ""].filter(Boolean).join(". "), page.url);
      if ((page.social || []).length) add("proof", page.social.join(" "), page.url);
      const technical = [page.https ? "HTTPS" : "", page.viewport ? "viewport" : "", page.canonical ? "canonical " + page.canonical : "", page.lang ? "lang " + page.lang : "", page.schema ? "structured data" : ""].filter(Boolean);
      if (technical.length) add("technical", technical.join(". "), page.url);
      if ((page.headings || []).length || (page.paragraphs || []).length) add("content-depth", (page.headings || []).slice(0, 6).join("; "), page.url);
    });
    return facts;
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
    const retrieved = !!pack.retrieved;
    const facts = { facts: deriveFacts(pack) };
    if (!retrieved && pack.url) {
      pushItem(items, {
        topic: "retrieval",
        group: "presence",
        question: "Could the public website be opened?",
        status: "BLOCKED",
        sourceId: "S-4",
        observation: "The public website could not be opened, so page text is not on this reading.",
        establishes: "The pages were not read.",
        doesNotEstablish: "What those pages say."
      });
    }
    pushItem(items, {
      topic: "niche",
      group: "identity",
      question: "What kind of site or business do the public pages and the address show?",
      status: niche && niche.slug !== "general" ? "SUPPORTED" : (niche ? "SUPPORTED" : "BLOCKED"),
      sourceId: niche && niche.slug === "general" && retrieved && (pack.retrieved.pages || []).length ? "S-10" : (niche ? "S-3" : "S-1"),
      observation: niche
        ? niche.addon + ". " + niche.method
        : "The address and the opened pages did not identify one kind of site.",
      establishes: niche ? "The reading is filed as " + niche.addon + "." : "No site type is filed.",
      doesNotEstablish: "A service list, a market position, or a claim the pages do not make."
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
    protocolQuestions().filter(row=>!["b2b","ecommerce"].includes(pack.archetype)||!["hours","premises"].includes(row[0])).forEach(function (row) {
      const fact = factFor(facts, row[0]);
      if (fact) {
        pushItem(items, {
          topic: row[0],
          group: row[1],
          question: row[2],
          status: "VERIFIED",
          sourceId: sourceIdForQuote(sources, fact),
          observation: "“" + fact.quote.trim() + "”" + (fact.sourceUrl ? " " + fact.sourceUrl : ""),
          establishes: "Those words appear on " + (fact.sourceUrl || "an opened public page") + ".",
          doesNotEstablish: "Any plan, target, or claim beyond that wording.",
          swot: fact.swot || null
        });
      } else {
        pushItem(items, {
          topic: row[0],
          group: row[1],
          question: row[2],
          status: "BLOCKED",
          sourceId: retrieved ? "S-10" : "S-4",
          observation: checkedPages(pack) + " This point was not stated on those pages.",
          establishes: "The opened pages do not state this point.",
          doesNotEstablish: "Any wording from outside the opened pages."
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

  function quote(value) {
    const text = String(value || "").replace(/\s+/g, " ").trim();
    return text.length > 700 ? text.slice(0, 697) + "…" : text;
  }

  function pagesOf(pack) {
    return pack.retrieved && pack.retrieved.pages || [];
  }

  function factOf(pack, topic) {
    const item = (pack.items || []).find(function (row) { return row.topic === topic && row.status === "VERIFIED"; });
    return item ? item.observation : "";
  }

  function snapshotLines(pack) {
    const pages = pagesOf(pack);
    const page = pages[0] || {};
    const name = page.ogTitle || page.title || "";
    const stated = page.description || page.ogDescription || page.title || "";
    const lang = page.lang || (pack.geography && pack.geography.label) || "";
    const lines = [];
    lines.push((pack.niche ? pack.niche.addon : "Public website") + ". " + (pack.url || "No website was supplied."));
    if (name) lines.push("The site names itself “" + quote(name) + "”.");
    if (stated) lines.push("The public description says: “" + quote(stated) + "”");
    if (lang) lines.push("Language or region: " + lang + ".");
    if (pack.niche && pack.niche.slug === "general") {
      lines.push("CariFive does not yet cover this kind of business as a named specialism. The public reading of this website is still completed below.");
    }
    if (pages.length) lines.push("Pages reviewed: " + pages.map(function (item) { return plain(item.title || "Public page"); }).join("; ") + ".");
    else if (pack.url) lines.push("The public pages could not be opened, so this reading has no page quotes.");
    else lines.push("No website was supplied. The reading uses the kind of business that was chosen.");
    return lines;
  }

  function plain(value) {
    return String(value || "")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, "\"")
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function pageAccount(page, detailed) {
    const lines = [];
    const title = plain(page.title || "Public page");
    const description = plain(page.description || page.ogDescription || "");
    lines.push(title + ". " + page.url);
    if (description) lines.push("The page describes itself as: “" + quote(description) + "”");
    const headings = (page.headings || []).map(plain).filter(function (line) { return line && line !== title; }).slice(0, detailed ? 12 : 0);
    if (headings.length) lines.push("Headings on this page: " + headings.join("; ") + ".");
    const points = (page.points || []).map(plain).filter(Boolean).slice(0, detailed ? 16 : 2);
    if (!detailed && points.length) lines.push("This page lists: " + points.join("; ") + ".");
    if (detailed && points.length) lines.push("The page lists: “" + points.slice(0, 8).join("; ") + "”");
    const paragraphs = (page.paragraphs || []).map(plain).filter(function (line) { return line && line !== description; });
    if (detailed) {
      const spoken = (page.sentences || []).map(plain).filter(function (line) {
        return line && line !== description && paragraphs.indexOf(line) === -1 && points.indexOf(line) === -1;
      });
      const spokenLines = paragraphs.concat(spoken).slice(0, 18);
      if (spokenLines.length) lines.push("The page says: “" + spokenLines.join(" ") + "”");
    }
    const facts = [page.email ? "email " + page.email : "", page.phone ? "phone " + page.phone : "", page.address ? "address " + plain(page.address) : ""].filter(Boolean);
    if (facts.length) lines.push("Contact details on this page: " + facts.join("; ") + ".");
    return lines;
  }

  function technicalLines(pack) {
    const page = pagesOf(pack)[0] || {};
    const lines = [];
    if (!pagesOf(pack).length) return lines;
    const bits = [];
    if (page.https) bits.push("the homepage is served over HTTPS");
    if (page.viewport) bits.push("it declares a mobile viewport");
    if (page.canonical) bits.push("the canonical address is " + page.canonical);
    if (page.lang) bits.push("the declared language is " + page.lang);
    const types = String(page.schema || "").match(/"@type"\s*:\s*"([^"]+)"/g) || [];
    const names = types.map(function (row) { return row.replace(/"@type"\s*:\s*"/, "").replace(/"$/, ""); }).filter(function (value, index, list) { return list.indexOf(value) === index; });
    if (names.length) bits.push("structured data names " + names.slice(0, 6).join(", "));
    if (page.schema && /cruise/i.test(page.schema)) bits.push("that structured data says the product is for cruise lines");
    if (bits.length) lines.push(bits.map(function (bit) { return bit.charAt(0).toUpperCase() + bit.slice(1); }).join(". ") + ".");
    return lines;
  }

  function pageBlob(pack) {
    return pagesOf(pack).map(function (page) {
      return [page.title, page.description, page.ogDescription, (page.headings || []).join(" "), (page.paragraphs || []).join(" "), (page.points || []).join(" "), (page.sentences || []).join(" ")].join(" ");
    }).join(" ");
  }

  function statedPrice(pack) {
    return /(?:€|eur|\$|£)\s?\d|\d+\s?(?:€|eur|euro)|(?:from|ab|price|preis|pricing)\s+(?:€|eur|\$|£)?\s?\d/i.test(pageBlob(pack));
  }

  function showLines(pack, detailed) {
    const pages = pagesOf(pack);
    const lines = [];
    const page = pages[0] || {};
    const name = plain(page.ogTitle || page.title || "");
    if (name) lines.push("A visitor first meets “" + quote(name) + "” on " + (page.url || pack.url || "the public site") + ".");
    const offering = factOf(pack, "services-listed") || factOf(pack, "business-name");
    if (offering) lines.push("The opened pages describe the offer as " + offering.replace(/\s+https?:\/\/\S+$/, "") + ".");
    const audience = factOf(pack, "audience");
    if (audience) lines.push("The pages say who the site is for: " + audience.replace(/\s+https?:\/\/\S+$/, "") + ".");
    const nav = factOf(pack, "navigation");
    if (nav) lines.push("The published path through the site is " + nav.replace(/\s+https?:\/\/\S+$/, "") + ".");
    const cta = factOf(pack, "conversion");
    if (cta) lines.push("A visitor is invited to act through: " + cta.replace(/\s+https?:\/\/\S+$/, "") + ".");
    if (statedPrice(pack)) lines.push("A price or priced offer appears in the opened page text.");
    technicalLines(pack).forEach(function (line) { lines.push(line); });
    pages.slice(0, detailed ? pages.length : Math.min(pages.length, 6)).forEach(function (item) {
      const title = plain(item.title || "Public page");
      const description = plain(item.description || item.ogDescription || "");
      lines.push(title + " is published at " + item.url + ".");
      if (description) lines.push("That page describes itself as: “" + quote(description) + "”");
      if (detailed) {
        const headings = (item.headings || []).map(plain).filter(function (line) { return line && line !== title; }).slice(0, 8);
        if (headings.length) lines.push("Headings a reader sees on that page: " + headings.join("; ") + ".");
        const spoken = (item.paragraphs || []).map(plain).filter(Boolean).slice(0, 4);
        if (spoken.length) lines.push("The page tells a visitor: “" + spoken.join(" ") + "”");
      }
    });
    if (!lines.length) lines.push(pack.url ? "No public page text was available to read." : "No website was supplied, so there is no public page text to read.");
    return lines;
  }

  function gapLines(pack) {
    const lines = [];
    const pages = pagesOf(pack);
    const page = pages[0] || {};
    if (pack.url && !pages.length) lines.push("The website could not be opened, so the page text is not in this reading.");
    if (!pack.url) lines.push("No website was supplied, so contact details, legal pages, and page text were not read.");
    if (pages.length && !(page.description || page.ogDescription)) lines.push("The homepage has no meta description.");
    if (pages.length && !page.schema) lines.push("The homepage has no structured data.");
    if (pages.length && !page.viewport) lines.push("The homepage has no mobile viewport tag.");
    const identity = [pack.niche && pack.niche.addon, page.title, page.description].join(" ");
    const local = /\b(restaurant|hotel|clinic|dental|practice|salon|shop|heating|plumb|hours|öffnungszeiten)\b/i.test(identity);
    const gaps = [
      ["services-listed", "The reviewed pages do not state what the site offers."],
      ["audience", "The reviewed pages do not say who the site is for."],
      ["contact", "The reviewed pages do not publish an email address, phone number, or contact form."],
      ["trust", "The reviewed pages do not include an imprint, Impressum, privacy notice, or Datenschutz page."],
      ["premises", "The reviewed pages do not name the operator behind the site."]
    ];
    if (local) {
      gaps.push(["hours", "The reviewed pages do not state opening hours."]);
      gaps.push(["commercial-terms", "The reviewed pages do not state a price or booking term."]);
      gaps.push(["service-area", "The reviewed pages do not name a service area."]);
    } else if (!statedPrice(pack) && /\b(pilot|pricing|price|book|buy|subscribe|demo)\b/i.test(pageBlob(pack))) {
      gaps.push(["commercial-terms", "The reviewed pages invite an enquiry, and the opened text does not state a price."]);
    }
    if (pages.length) {
      gaps.forEach(function (row) {
        if (row[0] === "commercial-terms" && statedPrice(pack)) return;
        const item = pack.items.find(function (entry) { return entry.topic === row[0]; });
        if (item && item.status !== "VERIFIED") lines.push(row[1]);
      });
    }
    if (!lines.length) lines.push("The reviewed pages cover the points this reading checks.");
    return lines;
  }

  function competitorLines(pack) {
    const text = pagesOf(pack).map(function (page) {
      return [page.title, page.description, (page.paragraphs || []).join(" "), (page.points || []).join(" ")].join(" ");
    }).join(" ");
    const named = text.match(/\b(?:compared with|unlike|versus|vs\.?)\s+([A-Z][A-Za-z0-9&.-]{2,40})/g) || [];
    if (!named.length) return ["The reviewed pages do not name another organisation as a comparison."];
    return named.slice(0, 6).map(function (line) { return "A reviewed page says: “" + plain(line) + "”"; });
  }

  function checklistAnswers(audit) {
    const model = checklistFromAudit(audit);
    const corrections = {};
    model.corrections.forEach(function (row) { corrections[row.label] = plain(String(row.value).replace(/\s+https?:\/\/\S+$/, "")); });
    const nameItem = (audit.items || []).find(function (item) { return item.topic === "business-name" && item.status === "VERIFIED"; });
    return {
      businessName: audit.prefillName || (nameItem ? plain(String(nameItem.observation).replace(/^“|”\s+https?:\/\/\S+$/g, "")) : ""),
      website: audit.url || "",
      niche: audit.niche ? audit.niche.addon : "",
      geography: audit.ownerCity || (audit.geography && audit.geography.label ? audit.geography.label : ""),
      goals: "",
      constraints: "",
      followUp: "",
      corrections: corrections
    };
  }

  function fitLength(doc, pack, detailed) {
    const shows = doc.sections.find(function (section) { return section.id === "shows"; });
    const pages = pagesOf(pack);
    let guard = 0;
    function refresh() {
      const measured = measure(doc);
      doc.words = measured.words;
      doc.pages = measured.pages;
    }
    refresh();
    while (guard < 30 && pages.length && shows) {
      guard += 1;
      const low = detailed ? 4500 : 1250;
      const high = detailed ? 5300 : 1680;
      if (doc.words >= low && doc.words <= high) break;
      if (doc.words < low) {
        let added = false;
        pages.forEach(function (page) {
          const sentence = (page.sentences || []).concat(page.paragraphs || []).find(function (line) {
            return line && shows.paragraphs.every(function (row) { return row.indexOf(line) === -1; });
          });
          if (!sentence || doc.words >= low) return;
          shows.paragraphs.push("On " + page.url + ", a visitor can read: “" + plain(sentence) + "”");
          added = true;
          refresh();
        });
        if (!added) break;
      } else {
        let removed = 0;
        for (let i = shows.paragraphs.length - 1; i >= 0 && doc.words > high; i -= 1) {
          if (!/^The page (says|lists):/.test(shows.paragraphs[i])) continue;
          shows.paragraphs.splice(i, 1);
          removed += 1;
          refresh();
        }
        if (!removed) break;
      }
    }
    refresh();
  }

  function buildDocuments(pack) {
    const next = ["The next step is the checklist. It is filled from this reading. Download it, correct anything the pages got wrong, and write the customers and revenue you want. A marketing plan is written only after that upload. This reading stays with what is public."];
    const meta = (pack.niche ? pack.niche.addon : "Public website") + ". " + (pack.url || "No website supplied") + ".";
    const summary = {
      kind: "summary",
      kicker: "Summary",
      title: "Public-evidence summary",
      meta: meta,
      sections: [
        { id: "snapshot", heading: "Site snapshot", paragraphs: snapshotLines(pack) },
        { id: "shows", heading: "What a visitor can read", paragraphs: showLines(pack, false) },
        { id: "gaps", heading: "What is missing or unclear", paragraphs: gapLines(pack) },
        { id: "next", heading: "Next step", paragraphs: next }
      ]
    };
    const detailed = {
      kind: "detailed",
      kicker: "Detailed audit",
      title: "Detailed public-evidence audit",
      meta: meta,
      sections: [
        { id: "snapshot", heading: "Site snapshot", paragraphs: snapshotLines(pack) },
        { id: "shows", heading: "What a visitor can read", paragraphs: showLines(pack, true) },
        { id: "competitors", heading: "Other organisations named on the pages", paragraphs: competitorLines(pack) },
        { id: "gaps", heading: "What is missing or unclear", paragraphs: gapLines(pack) },
        { id: "next", heading: "Next step", paragraphs: next }
      ]
    };
    fitLength(summary, pack, false);
    fitLength(detailed, pack, true);
    return { summary: summary, detailed: detailed };
  }

  function describeSite(retrieved, url) {
    const page = retrieved && retrieved.pages && retrieved.pages[0] || {};
    const blob = [page.title, page.ogTitle, page.description, page.ogDescription, page.ogType, page.schema, (page.headings || []).join(" ")].join(" ");
    const lang = String(page.lang || "");
    const language = /^de/i.test(lang) || (url && /\.de$/i.test(url.hostname)) ? "German" : /^en/i.test(lang) ? "English" : "";
    let kind = "Public website";
    if (/NewsMediaOrganization|NewsArticle/i.test(page.schema || "") || /\b(nachrichten|schlagzeilen|news)\b/i.test(blob)) kind = "News portal / media publisher";
    else if (/SoftwareApplication|BusinessApplication/i.test(page.schema || "") || /white-label|guest-experience layer|\bsoftware\b/i.test(blob)) kind = /cruise/i.test(blob) ? "Guest-experience software for cruise lines" : "Software product";
    else if (/hike|hiking|wanderung|wanderweg|\bwalk(?:ing)?\b/i.test(blob)) kind = "Walking event site";
    else if (page.ogType === "article") kind = "Published article";
    const stated = (page.ogTitle || page.title || (url && url.hostname) || "This website").split(/[|–—]/)[0].trim();
    const label = kind === "Public website" ? stated : kind + (language ? " (" + language + ")" : "");
    const statement = page.description || page.ogDescription || page.title
      ? "The public pages say: “" + String(page.description || page.ogDescription || page.title).slice(0, 220) + "”"
      : "The pages did not state what the site is for. The reading stays with the address and the pages that opened.";
    return { label: label, kind: kind, language: language, statement: statement, name: stated };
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
    const verified = input.verifiedNicheSlug && entryBySlug(catalogue,input.verifiedNicheSlug);
    if(input.verifiedNicheSlug==="general"&&input.verifiedBusinessType&&parsed) {
      niche={addon:input.verifiedBusinessType,industry:"Unlisted specialism",family:input.verifiedArchetype||"Business",url:"",slug:"general",method:"Business model classified from reviewed site evidence."};
    } else if(verified) {
      niche={addon:verified.entry.addon,industry:verified.entry.industry,family:verified.entry.family,url:verified.entry.url,slug:verified.slug,method:"Matched to the business services documented in public evidence."};
    } else if (identified.match) {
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
      const described = describeSite(input.retrieved, parsed);
      niche = {
        addon: described.label,
        industry: described.language || "Public website",
        family: described.kind,
        url: "",
        slug: "general",
        method: described.statement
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
      archetype: input.verifiedArchetype || "",
      geography: identified.geography,
      retrieved: input.retrieved || null
    };
    pack.sources = sourceList(pack);
    pack.items = buildItems(pack, pack.sources);
    const documents = input.skipDocuments ? {summary:{kind:"summary",sections:[],words:0,pages:0},detailed:{kind:"detailed",sections:[],words:0,pages:0}} : buildDocuments(pack);
    const audit = {
      id: auditId(pack),
      url: pack.url,
      noWebsite: pack.noWebsite,
      niche: pack.niche,
      archetype: pack.archetype,
      geography: pack.geography,
      items: pack.items,
      sources: pack.sources,
      summary: documents.summary,
      detailed: documents.detailed,
      pageCount: { summary: documents.summary.pages, detailed: documents.detailed.pages },
      pagesOpened: !!(pack.retrieved && (pack.retrieved.pages || []).length),
      ownerCity: pack.noWebsite ? String(input.city || "").trim().slice(0, 120) : ""
    };
    const model = checklistFromAudit(audit);
    audit.corrections = model.corrections;
    audit.prefillName = (model.fields.find(function (field) { return field.id === "businessName"; }) || {}).value || "";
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
    if (industry.indexOf("Hospitality") === 0) return "We want more direct bookings and more revenue from guests who have not stayed with us yet.";
    if (industry.indexOf("Professional") === 0) return "We want more new clients and more revenue from buyers who already need this work.";
    if (industry.indexOf("Finance") === 0) return "We want more suitable new clients, without promising an outcome.";
    if (industry.indexOf("Local") === 0) return "We want more new customers and more revenue in the places we already serve.";
    return "We want more new customers and more revenue from the work we already do.";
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
        { id: "businessName", label: "Your business name", value: (function () {
          if (audit.prefillName) return audit.prefillName;
          const nameItem = (audit.items || []).find(function (item) { return item.topic === "business-name" && item.status === "VERIFIED"; });
          return nameItem ? plain(String(nameItem.observation).replace(/^“/, "").replace(/”\s+https?:\/\/\S+$/, "")) : "";
        }()), example: "Northline Heating" },
        { id: "website", label: "Website", value: audit.url || "", example: "" },
        { id: "niche", label: "What kind of business this is", value: audit.niche ? audit.niche.addon : "", example: "" },
        {
          id: "geography",
          label: "Where you work",
          value: audit.ownerCity || (audit.geography && audit.geography.status === "SUPPORTED" ? audit.geography.label : ""),
          hint: audit.ownerCity ? "Pre-filled from the area you provided." : (audit.geography && audit.geography.status === "SUPPORTED" ? "Pre-filled from public evidence; please confirm." : ""),
          example: "Leipzig and the towns around it"
        },
        { id: "goals", label: "The customers and revenue you want", value: "", example: goal, required: true },
        { id: "constraints", label: "Limits you want kept in view", value: "", example: "We can take four extra jobs a week, and we do not travel past 30 kilometres." },
        { id: "followUp", label: "How do you currently follow up with customers?", value: "", example: "We send an email after a quote; customers sometimes reply on WhatsApp. We do not use SMS." }
      ],
      corrections: (audit.corrections || (audit.items || []).map(function (item) {
        return {
          id: item.topic,
          label: item.question,
          value: String(item.observation || "").replace(/\bE-\d{3}\b/g, "").replace(/\bS-\d+\b/g, "").replace(/\b(?:VERIFIED|SUPPORTED|BLOCKED)\b/g, "").replace(/\s+/g, " ").trim(),
          example: ""
        };
      }))
    };
  }

  function auditItemsId(model, row) {
    return row && row.legacyId;
  }

  function normaliseAnswers(raw, model) {
    const answers = raw || {};
    const corrections = {};
    (model.corrections || []).forEach(function (row) {
      const value = answers.corrections && answers.corrections[row.id];
      const legacy = (auditItemsId(model, row) && answers.corrections) ? answers.corrections[auditItemsId(model, row)] : undefined;
      const chosen = typeof value === "string" ? value : legacy;
      corrections[row.id] = typeof chosen === "string" ? chosen.trim() : row.value;
    });
    return {
      businessName: String(answers.businessName || "").trim(),
      website: String(answers.website || "").trim(),
      niche: String(answers.niche || "").trim(),
      geography: String(answers.geography || "").trim(),
      goals: String(answers.goals || "").trim(),
      constraints: String(answers.constraints || "").trim(),
      followUp: String(answers.followUp || "").trim(),
      corrections: corrections
    };
  }

  const SMART_GOALS={
    leads:"Win new leads/bookings", reengage:"Re-engage past customers",
    launch:"Launch a new offer", authority:"Strengthen brand authority"
  };
  const SMART_TONES={warm:"Warm & approachable",direct:"Direct & practical",executive:"Refined & executive"};
  const SMART_CHANNELS={followup:"Customer follow-up emails",social:"Social drafts",offer:"Offer / announcement copy"};
  const SMART_ARCHETYPES={local:"Local Service",b2b:"B2B Platform",hospitality:"Hospitality/Travel",ecommerce:"E-Commerce",regulated:"Regulated Practice",other:"Other specialism"};
  function smartSetupFromAudit(audit) {
    const p=audit.managed?.profile||{};
    const archetype=p.archetype||audit.archetype||"";
    return {
      businessName:p.name||audit.prefillName||"Not established in public evidence",
      archetype:SMART_ARCHETYPES[archetype]||"Not yet confirmed",
      niche:p.businessType||audit.niche?.addon||"Not yet confirmed",
      goals:SMART_GOALS,tones:SMART_TONES,channels:SMART_CHANNELS,
      defaultTone:archetype==="b2b"||archetype==="regulated"?"executive":archetype==="hospitality"?"warm":"direct"
    };
  }
  function submitSmartSetup(audit,raw) {
    const model=smartSetupFromAudit(audit), setup=raw||{};
    if(!Object.hasOwn(SMART_GOALS,setup.goal)||!Object.hasOwn(SMART_TONES,setup.tone))return {error:"choose-goal-tone"};
    if(!Array.isArray(setup.channels)||setup.channels.length<1||setup.channels.length>3||new Set(setup.channels).size!==setup.channels.length||!setup.channels.every(c=>Object.hasOwn(SMART_CHANNELS,c)))return {error:"invalid-channels"};
    if(setup.note!=null&&(typeof setup.note!=="string"||setup.note.length>240||/[\r\n]/.test(setup.note)))return {error:"invalid-note"};
    const note=(setup.note||"").trim(), channels=Object.keys(SMART_CHANNELS).filter(c=>setup.channels.includes(c));
    const selected={goal:setup.goal,tone:setup.tone,channels,note};
    // Identity is server-derived. Browser input has no authority over detected
    // business, trade, geography, or archetype.
    const answers={businessName:model.businessName,website:audit.url||"",niche:model.niche,geography:audit.managed?.profile?.location||audit.ownerCity||"",
      goals:SMART_GOALS[setup.goal],constraints:note,followUp:channels.includes("followup")?"Draft customer follow-up emails; confirm permission and current workflow before sending.":"",
      corrections:{},smartSetup:selected,brandTone:SMART_TONES[setup.tone],channels:channels.map(c=>SMART_CHANNELS[c]),archetype:model.archetype};
    return {submission:{auditId:audit.id,submitted:true,via:"smart-setup",answers}};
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
    const answers = data.answers || data;
    const model = checklistFromAudit(audit);
    const corrections = {};
    model.corrections.forEach(function (row) {
      const raw = answers.corrections || {};
      corrections[row.id] = raw[row.id] || raw[row.label] || row.value;
    });
    return submitChecklist(audit, Object.assign({}, answers, { corrections: corrections }), "upload");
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
    if (!Marketing) return { error: "plan-unavailable" };
    const brief = Marketing.planFrom(audit, submission);
    Object.keys(answers.corrections || {}).forEach(function (id) {
      const item = (audit.items || []).find(function (row) { return row.topic === id || row.id === id; });
      if (!item) return;
      const correction = answers.corrections[id];
      if (correction && correction !== item.observation) {
        brief.challenges.push("You corrected the reading of “" + item.question + "”. The plan keeps your words: “" + correction + "”.");
      }
    });
    return { brief: brief };
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char];
    });
  }

  function executiveDocumentHtml(doc) {
    const prefix=doc.kind+"-";
    const refs=new Set((doc.sources||[]).map(x=>x.id));
    const safeText=v=>escapeHtml(v).replace(/\[(E\d+)\]/g,(m,id)=>refs.has(id)?'<a class="evidence-ref" href="#'+prefix+'source-'+id+'">'+id+'</a>':m);
    const blocks=section=>(section.blocks||[]).map(b=>{
      if(b.type==="card")return '<div class="strategy-card"><p class="strategy-label">'+escapeHtml(b.label)+'</p><h3>'+safeText(b.title)+'</h3>'+b.lines.map(t=>'<p>'+safeText(t)+'</p>').join("")+'</div>';
      if(b.type==="table")return '<div class="strategy-table-wrap"><table class="strategy-table"><thead><tr>'+b.headers.map(h=>'<th scope="col">'+escapeHtml(h)+'</th>').join("")+'</tr></thead><tbody>'+b.rows.map(row=>'<tr>'+row.map((v,i)=>i===0?'<th scope="row">'+safeText(v)+'</th>':'<td>'+safeText(v)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
      return '<p class="strategy-note">'+safeText(b.text)+'</p>';
    }).join("");
    const sections=doc.sections.map(section=>'<section class="strategy-section" id="'+prefix+escapeHtml(section.id)+'"><h2>'+escapeHtml(section.heading)+'</h2>'+blocks(section)+'</section>').join("");
    const sources=(doc.sources||[]).filter(s=>/^https?:\/\//i.test(s.url)).map(s=>'<li id="'+prefix+'source-'+escapeHtml(s.id)+'"><span class="source-number">'+escapeHtml(s.id)+'</span> <a href="'+escapeHtml(s.url)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(s.label)+'</a></li>').join("");
    return '<article class="document executive-report '+escapeHtml(doc.kind)+'" data-kind="'+escapeHtml(doc.kind)+'"><header class="opening"><p class="report-brand">CARIFIVE <span>STRATEGY &amp; GROWTH</span></p><p class="kicker">'+escapeHtml(doc.kicker)+'</p><h1>'+escapeHtml(doc.title)+'</h1><p class="meta">'+escapeHtml(doc.meta)+'</p></header>'+sections+(sources?'<section class="strategy-section evidence-register"><h2>Evidence register</h2><p>Only references used in this report are included.</p><ol>'+sources+'</ol></section>':'')+'</article>';
  }

  function documentHtml(doc) {
    if(doc.executiveVersion&&doc.sections.every(s=>Array.isArray(s.blocks)))return executiveDocumentHtml(doc);
    const sections = doc.sections.map(function (section) {
      const body = section.paragraphs.map(function (paragraph) {
        const safe = escapeHtml(paragraph).replace(/https?:\/\/[^\s<]+/g, function (url) {
          const clean = url.replace(/[.,;:)]+$/, "");
          return "<a href=\"" + clean + "\">" + clean + "</a>" + url.slice(clean.length);
        });
        return "<p>" + safe + "</p>";
      }).join("");
      return "<section id=\"" + escapeHtml(section.id) + "\"><h2>" + escapeHtml(section.heading) + "</h2>" + body + "</section>";
    }).join("");
    return "<article class=\"document " + doc.kind + "\" data-kind=\"" + doc.kind + "\" data-pages=\"" + doc.pages + "\"><header class=\"opening\"><p class=\"kicker\">" + escapeHtml(doc.kicker) + "</p><h1>" + escapeHtml(doc.title) + "</h1><p class=\"meta\">" + escapeHtml(doc.meta) + "</p></header>" + sections + "</article>";
  }

  function documentFile(doc, css) {
    return "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>" + escapeHtml(doc.title || "Audit") + "</title><style>" + String(css || "") + "</style></head><body><main class=\"sheet\">" + documentHtml(doc) + "</main></body></html>";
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
    if (Marketing && Marketing.planHtml) return Marketing.planHtml(brief);
    function list(title, rows) {
      return "<section><h2>" + title + "</h2>" + (rows || []).map(function (row) { return "<p>" + escapeHtml(row) + "</p>"; }).join("") + "</section>";
    }
    return "<article class=\"document brief\"><header class=\"opening\"><p class=\"kicker\">After the checklist</p><h1>" + escapeHtml(brief.title) + "</h1><p class=\"meta\">" + escapeHtml(brief.niche.addon) + " · " + escapeHtml(brief.geography || "Place not stated") + "</p><p>" + escapeHtml(brief.pagesNote) + "</p></header><section><h2>Your goal</h2><p>" + escapeHtml(brief.goals) + "</p>" + (brief.constraints ? "<p>Limits you named: " + escapeHtml(brief.constraints) + "</p>" : "") + "</section>" + list("Where the plan supports your goal", brief.supports) + list("Where the plan challenges your goal", brief.challenges) + "</article>";
  }

  function clientAudit(audit) {
    if (!audit) return null;
    return {
      id: audit.id,
      url: audit.url,
      noWebsite: audit.noWebsite,
      niche: audit.niche,
      archetype: audit.archetype || "",
      geography: audit.geography ? { label: audit.geography.label || "", tld: audit.geography.tld || "", note: audit.geography.note || "" } : null,
      summary: audit.summary,
      detailed: audit.detailed,
      pageCount: audit.pageCount,
      pagesOpened: !!audit.pagesOpened,
      ownerCity: audit.ownerCity || "",
      prefillName: audit.prefillName || "",
      managed: audit.managed || null,
      smartSetup: smartSetupFromAudit(audit),
      corrections: audit.corrections || checklistFromAudit(audit).corrections,
      checklist: checklistFromAudit(audit)
    };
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

  function billingQuote(pricing, plan, locations, slug) {
    if (!["monthly", "annual", "team", "enterprise"].includes(plan)) return { error: "invalid-plan" };
    const n = locations == null || locations === "" ? (plan === "team" ? 3 : 1) : Number(locations);
    if (!Number.isSafeInteger(n) || n < 1 || n > 1000) return { error: "invalid-locations" };
    if (plan === "enterprise") return { plan, locations: n, quoteOnly: true, currency: "EUR" };
    const standard = priceFor(pricing, slug);
    if (plan !== "team") {
      if (n !== 1) return { error: "single-location-only" };
      return { plan, locations: 1, seats: 1, extraLocations: 0, amount: plan === "annual" ? standard.annual.amount : standard.introMonthly, interval: plan === "annual" ? "year" : "month", currency: "EUR" };
    }
    const team = pricing.team;
    if (!team || !Number.isSafeInteger(team.monthly) || !Number.isSafeInteger(team.extraLocationMonthly) || !Number.isSafeInteger(team.includedLocations)) return { error: "team-unavailable" };
    const extra = Math.max(0, n - team.includedLocations);
    return { plan, locations: n, seats: team.seats, extraLocations: extra, amount: team.monthly + extra * team.extraLocationMonthly, interval: "month", currency: "EUR" };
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
    return "<section id=\"pricing\"><p class=\"kicker\">Choose your plan</p><h1>Your CariFive marketing team for " + escapeHtml(name) + "</h1><p>" + escapeHtml(pricing.plan) + "</p><p class=\"price\">" + formatEUR(price.introMonthly) + " per month, billed upfront for one location.</p><p>Or pay for " + price.annual.payMonths + " months and use the support for " + price.annual.useMonths + " months: " + formatEUR(price.annual.amount) + " per year.</p><p>" + escapeHtml(price.annual.cancel) + "</p><p>" + escapeHtml(pricing.modelAccess) + " " + escapeHtml(pricing.tokensNote) + "</p><p class=\"hint\">" + escapeHtml(pricing.paymentNote) + "</p>" + (pricing.team ? "<section><h2>Multi-Location / Team</h2><p class=\"price\">" + formatEUR(pricing.team.monthly) + " per month</p><p>Up to " + pricing.team.includedLocations + " locations sharing one brand and up to " + pricing.team.seats + " team users. Additional locations " + formatEUR(pricing.team.extraLocationMonthly) + " per month each. Team access and approval workflows require confirmed readiness before checkout.</p><p>Multiple brands or complex governance: tailored quote.</p></section>" : "") + "</section>";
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
    submitSmartSetup: submitSmartSetup,
    smartSetupFromAudit: smartSetupFromAudit,
    parseChecklistUpload: parseChecklistUpload,
    checklistFile: checklistFile,
    briefFromSubmission: briefFromSubmission,
    documentHtml: documentHtml,
    documentFile: documentFile,
    checklistAnswers: checklistAnswers,
    checklistHtml: checklistHtml,
    briefHtml: briefHtml,
    clientAudit: clientAudit,
    kitFrom: Marketing && Marketing.kitFrom,
    approveDraft: Marketing && Marketing.approveDraft,
    kitHtml: Marketing && Marketing.kitHtml,
    pricingHtml: pricingHtml,
    priceFor: priceFor,
    billingQuote: billingQuote,
    validatePricing: validatePricing,
    formatEUR: formatEUR,
    measure: measure,
    auditPlainText: auditPlainText,
    bannedHits: bannedHits,
    escapeHtml: escapeHtml
  };
});
