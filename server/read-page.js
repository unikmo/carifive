"use strict";

function decodeEntities(value) {
  let text = String(value || "");
  for (let i = 0; i < 3; i += 1) {
    const next = text
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, "\"")
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&#(\d+);/g, function (_, code) { return String.fromCharCode(Number(code)); })
      .replace(/&#x([0-9a-f]+);/gi, function (_, code) { return String.fromCharCode(parseInt(code, 16)); });
    if (next === text) break;
    text = next;
  }
  return text;
}

function strip(value) {
  return decodeEntities(String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value, limit) {
  const text = strip(value);
  const max = limit || 280;
  return text.length > max ? text.slice(0, max - 1).trim() + "…" : text;
}

function metaContent(source, key) {
  const named = new RegExp("<meta[^>]+(?:name|property)=[\"']" + key + "[\"'][^>]+content=[\"']([^\"']*)[\"']", "i");
  const reversed = new RegExp("<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+(?:name|property)=[\"']" + key + "[\"']", "i");
  return strip((source.match(named) || source.match(reversed) || [])[1] || "");
}

function attr(tag, name) {
  const match = String(tag || "").match(new RegExp(name + "=[\"']([^\"']+)[\"']", "i"));
  return match ? match[1] : "";
}

function readPage(html, pageUrl) {
  const source = String(html || "");
  const title = strip((source.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const description = metaContent(source, "description");
  // Extract primary editorial content before headings, paragraphs and snippets.
  // Never flatten the entire UI (menus/cookie banners/header/footer) into the report.
  const editorial = source.replace(/<(script|style|noscript|nav|footer|aside)\b[^>]*>[\s\S]*?<\/\1>/gi," ")
    .replace(/<(div|section)\b[^>]*(?:id|class)=["'][^"']*(?:cookie[-_ ]?(?:banner|consent|notice|popup)|consent[-_ ]?(?:banner|dialog)|gdpr[-_ ]?banner)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi," ");
  const mains=Array.from(editorial.matchAll(/<main\b[^>]*>([\s\S]*?)<\/main>/gi)).map(m=>m[1]);
  const content=mains.length?mains.join(" "):editorial.replace(/<header\b[^>]*>[\s\S]*?<\/header>/gi," ");
  const headings = Array.from(content.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)).map(function (match) { return strip(match[1]); }).filter(Boolean).slice(0, 24);
  const paragraphs = Array.from(content.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)).map(function (match) { return strip(match[1]); }).filter(function (line) { return line.length > 40 && !/^(?:we use cookies|this website uses cookies|cookie consent|we value your privacy)/i.test(line); }).slice(0, 40);
  const points = Array.from(content.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)).map(function (match) { return strip(match[1]); }).filter(function (line) { return line.length > 24 && line.length < 400; }).slice(0, 40);
  const body = strip(content);
  const sentences = body.split(/(?<=[.!?])\s+/).map(function (line) { return line.trim(); }).filter(function (line) { return line.length > 35; }).slice(0, 30);
  const anchors = Array.from(source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)).map(function (match) {
    return { href: attr(match[1], "href"), text: strip(match[2]) };
  }).filter(function (link) { return link.href; });
  const keyAnchors = anchors.filter(function (link) { return /impressum|imprint|kontakt|contact|datenschutz|privacy|about|ueber|über|leistung|service|preis|pricing/i.test(link.href + " " + link.text); });
  anchors.splice(80);
  keyAnchors.forEach(function (link) {
    if (!anchors.some(function (row) { return row.href === link.href; })) anchors.push(link);
  });
  const links = anchors.map(function (link) { return link.href; });
  const linkText = anchors.map(function (link) { return link.text; }).filter(Boolean);
  const nav = Array.from(source.matchAll(/<nav\b[\s\S]*?<\/nav>/gi)).map(function (match) { return strip(match[0]); }).join(" ").slice(0, 700);
  const schema = Array.from(source.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)).map(function (match) { return strip(match[1]); }).join(" ").slice(0, 4000);
  const lang = strip((source.match(/<html[^>]+lang=["']([^"']+)["']/i) || [])[1] || "");
  const text = strip(source);
  const hrefs = links.join(" ");
  const mailto = (hrefs.match(/mailto:([^"'?\s]+)/i) || [])[1] || "";
  const tel = (hrefs.match(/tel:([^"'?\s]+)/i) || [])[1] || "";
  const email = mailto || (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0] || "";
  const phoneMatch = text.match(/(?:telefon|phone|tel\.?|fon)\s*[:.]?\s*((?:\+|00|0)\d[\d\s().\/-]{6,}\d)/i);
  const phoneRaw = decodeURIComponent(tel || (phoneMatch ? phoneMatch[1] : "")).replace(/\s+/g, " ").trim();
  const phoneDigits = phoneRaw.replace(/\D/g, "");
  const phone = phoneDigits.length >= 8 && phoneDigits.length <= 15 ? phoneRaw : "";
  const social = [];
  anchors.forEach(function (link) {
    const href = link.href;
    if (/facebook\.com|instagram\.com|linkedin\.com|youtube\.com|twitter\.com|x\.com|tiktok\.com/i.test(href) && social.indexOf(href) === -1) social.push(href);
  });
  const ctas = anchors.filter(function (link) {
    return /\b(kontakt|contact|anfrage|termin|buchen|book|anrufen|call|angebot|quote|jetzt|subscribe|newsletter|spenden|donate)\b/i.test(link.text + " " + link.href);
  }).map(function (link) { return link.text || link.href; }).filter(Boolean).slice(0, 8);
  const forms = (source.match(/<form\b/gi) || []).length;
  const address = (schema.match(/"streetAddress"\s*:\s*"([^"]+)"/i) || [])[1]
    || (text.match(/\b\d{5}\s+[A-ZÄÖÜ][A-Za-zÄÖÜäöüß.-]+(?:\s+[A-ZÄÖÜ][A-Za-zÄÖÜäöüß.-]+)?/) || [])[0]
    || "";
  return {
    url: pageUrl,
    title: title,
    description: description,
    ogTitle: metaContent(source, "og:title"),
    ogDescription: metaContent(source, "og:description"),
    ogType: metaContent(source, "og:type"),
    lang: lang,
    headings: headings,
    paragraphs: paragraphs,
    points: points,
    sentences: sentences,
    links: links,
    linkText: linkText,
    nav: nav,
    schema: schema,
    https: /^https:/i.test(pageUrl),
    viewport: /<meta[^>]+name=["']viewport["']/i.test(source),
    canonical: strip((source.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || source.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) || [])[1] || ""),
    email: email,
    phone: phone,
    address: address,
    social: social,
    ctas: ctas,
    forms: forms,
    imprint: /impressum|imprint/i.test(text + " " + hrefs + " " + linkText.join(" ")),
    privacy: /datenschutz|privacy/i.test(text + " " + hrefs + " " + linkText.join(" ")),
    contactPage: /kontakt|contact/i.test(text + " " + hrefs + " " + linkText.join(" ")),
    aboutPage: /über uns|ueber uns|\babout\b/i.test(text + " " + hrefs + " " + linkText.join(" "))
  };
}

function pageBlob(page) {
  return [page.title, page.description, page.ogDescription, page.nav, (page.headings || []).join(" "), (page.paragraphs || []).join(" "), (page.linkText || []).join(" ")].join(" ");
}

function factsFromPages(pages) {
  const facts = [];
  const seen = new Set();
  function add(questionId, quote, sourceUrl) {
    const text = clip(quote, 320);
    if (!text) return;
    if (seen.has(questionId)) {
      if (questionId !== "contact") return;
      const current = facts.find(function (fact) { return fact.questionId === "contact"; });
      if (!current || /@|\d{5,}|form/i.test(current.quote) || !/@|\d{5,}|form/i.test(text)) return;
      current.quote = text;
      current.sourceUrl = sourceUrl;
      return;
    }
    seen.add(questionId);
    facts.push({ questionId: questionId, quote: text, sourceUrl: sourceUrl });
  }
  pages.forEach(function (page) {
    const statedName = page.ogTitle || page.title;
    if (statedName) add("business-name", statedName, page.url);
    const offering = page.description || page.ogDescription || (page.headings || []).filter(function (line) { return !/^\+/.test(line); }).slice(0, 6).join(". ");
    if (offering) add("services-listed", offering, page.url);
    const blob = pageBlob(page);
    const audience = (page.paragraphs || []).concat([page.description || ""]).find(function (line) {
      return /\b(for|serving|homeowners|patients|guests|clients|owners|families|businesses|readers|leser|für|kunden|patienten|gäste|besucher)\b/i.test(line);
    });
    if (audience) add("audience", audience, page.url);
    const area = page.address || (page.paragraphs || []).find(function (line) {
      return /\b(serving|based in|located in|across|our area|we cover|standort|anschrift|sitz|straße|strasse)\b/i.test(line);
    });
    if (area) add("service-area", area, page.url);
    const price = blob.match(/[^.]{0,90}(?:€|\$|£|\bEUR\b|\bper hour\b|\bfrom\b\s+\d|\bpreis|\babonnement|\babo\b)[^.]{0,90}/i);
    if (price) add("commercial-terms", price[0], page.url);
    const contactBits = [page.email, page.phone, page.address, page.forms ? "A contact form is on the page." : ""].filter(Boolean);
    if (contactBits.length) add("contact", contactBits.join(". "), page.url);
    else if (page.contactPage) add("contact", "The page links to a contact page.", page.url);
    const hours = (page.paragraphs || []).concat([blob]).find(function (line) {
      return /\b(monday|tuesday|wednesday|thursday|friday|open daily|opening hours|öffnungszeiten|geöffnet|mo[-–]fr)\b/i.test(line);
    });
    if (hours) add("hours", hours, page.url);
    const premises = (page.paragraphs || []).find(function (line) {
      return /\b(our team|our office|our studio|showroom|clinic|workshop|premises|redaktion|geschäftsführ|herausgeber|verantwortlich)\b/i.test(line);
    });
    if (premises) add("premises", premises, page.url);
    else if (/impressum|imprint/i.test(page.url + " " + page.title)) add("premises", page.title || page.url, page.url);
    if (page.nav || (page.linkText || []).length) add("navigation", page.nav || (page.linkText || []).slice(0, 12).join(", "), page.url);
    const trust = [];
    const trustLink = (page.linkText || []).find(function (label) { return /impressum|imprint|datenschutz|privacy/i.test(label); });
    if (trustLink) trust.push(trustLink);
    else if (page.imprint) trust.push(/imprint/i.test((page.linkText || []).join(" ")) ? "Imprint" : "Impressum");
    if (page.privacy && !trustLink) trust.push("Privacy");
    if (/impressum|imprint|datenschutz|privacy/i.test(page.url + " " + page.title)) trust.push(page.title || page.url);
    if (trust.length) add("trust", trust.join(". "), page.url);
    if ((page.social || []).length) add("proof", page.social.slice(0, 4).join(" "), page.url);
    const technical = [];
    if (page.https) technical.push("The page is served over HTTPS");
    if (page.viewport) technical.push("a mobile viewport is declared");
    if (page.canonical) technical.push("the canonical address is " + page.canonical);
    if (page.lang) technical.push("the page language is " + page.lang);
    const types = String(page.schema || "").match(/"@type"\s*:\s*"([^"]+)"/g) || [];
    if (types.length) technical.push("structured data names " + types.map(function (row) { return row.replace(/"@type"\s*:\s*"/, "").replace(/"$/, ""); }).filter(function (value, index, list) { return list.indexOf(value) === index; }).slice(0, 6).join(", "));
    if (technical.length) add("technical", technical.join(". "), page.url);
    if ((page.headings || []).length || (page.paragraphs || []).length) {
      add("content-depth", (page.headings || []).slice(0, 6).join("; ") + ". " + (page.paragraphs || []).slice(0, 2).join(" "), page.url);
    }
    if ((page.ctas || []).length) add("conversion", page.ctas.join(", "), page.url);
  });
  return facts;
}

function keyScore(pathname) {
  const path = decodeURIComponent(pathname || "").toLowerCase();
  if (/impressum|imprint/.test(path)) return 8;
  if (/datenschutz|privacy/.test(path)) return 7;
  if (/(^|\/)(kontakt|contact)\/?$/.test(path)) return 6;
  if (/ueber-uns|über-uns|uber-uns|(^|\/)about\/?$/.test(path)) return 5;
  if (/(^|[\/_-])(leistungen|services|preise|pricing)([\/_.-]|$)/.test(path)) return 4;
  return 0;
}

function sameOriginLinks(page, limit) {
  let base;
  try { base = new URL(page.url); } catch (error) { return []; }
  const scored = [];
  (page.links || []).forEach(function (href) {
    let next;
    try { next = new URL(href, base); } catch (error) { return; }
    if (next.origin !== base.origin) return;
    if (next.protocol !== "http:" && next.protocol !== "https:") return;
    if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|css|js)(\?|$)/i.test(next.pathname)) return;
    const score = keyScore(next.pathname);
    if (!score) return;
    next.hash = "";
    next.search = "";
    const url = next.toString();
    const here = new URL(page.url);
    here.hash = "";
    here.search = "";
    if (url === here.toString() || scored.some(function (row) { return row.url === url; })) return;
    scored.push({ url: url, score: score });
  });
  scored.sort(function (a, b) { return b.score - a.score; });
  return scored.slice(0, limit).map(function (row) { return row.url; });
}

function sitemapUrls(xml, baseUrl, limit) {
  let base;
  try { base = new URL(baseUrl); } catch (error) { return []; }
  const found = [];
  String(xml || "").replace(/<loc>\s*([^<]+)\s*<\/loc>/gi, function (_, loc) {
    let next;
    try { next = new URL(decodeEntities(loc.trim()), base); } catch (error) { return ""; }
    if (next.hostname.replace(/^www\./, "") !== base.hostname.replace(/^www\./, "")) return "";
    if (/\.(pdf|jpg|jpeg|png|gif|svg|webp|zip|css|js|xml|gz)(\?|$)/i.test(next.pathname)) return "";
    if (/\/sitemap/i.test(next.pathname)) return "";
    next.hash = "";
    const href = next.toString();
    if (found.indexOf(href) === -1) found.push(href);
    return "";
  });
  found.sort(function (a, b) {
    return keyScore(new URL(a).pathname) === keyScore(new URL(b).pathname)
      ? a.length - b.length
      : keyScore(new URL(b).pathname) - keyScore(new URL(a).pathname);
  });
  return found.slice(0, limit || 24);
}

module.exports = { readPage, factsFromPages, sameOriginLinks, sitemapUrls, strip };
