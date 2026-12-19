"use strict";

function strip(value) {
  return String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function clip(value) {
  const text = strip(value);
  return text.length > 280 ? text.slice(0, 277).trim() + "…" : text;
}

function metaContent(source, key) {
  const named = new RegExp("<meta[^>]+(?:name|property)=[\"']" + key + "[\"'][^>]+content=[\"']([^\"']*)[\"']", "i");
  const reversed = new RegExp("<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+(?:name|property)=[\"']" + key + "[\"']", "i");
  return strip((source.match(named) || source.match(reversed) || [])[1] || "");
}

function readPage(html, pageUrl) {
  const source = String(html || "");
  const title = strip((source.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const description = metaContent(source, "description");
  const headings = Array.from(source.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)).map(function (match) { return strip(match[1]); }).filter(Boolean).slice(0, 16);
  const paragraphs = Array.from(source.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)).map(function (match) { return strip(match[1]); }).filter(function (line) { return line.length > 40; }).slice(0, 16);
  const links = Array.from(source.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)).map(function (match) { return match[1]; }).slice(0, 40);
  const linkText = Array.from(source.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/gi)).map(function (match) { return strip(match[1]); }).filter(Boolean).slice(0, 40);
  const nav = Array.from(source.matchAll(/<nav\b[\s\S]*?<\/nav>/gi)).map(function (match) { return strip(match[0]); }).join(" ").slice(0, 500);
  const schema = Array.from(source.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)).map(function (match) { return strip(match[1]); }).join(" ").slice(0, 2500);
  const lang = strip((source.match(/<html[^>]+lang=["']([^"']+)["']/i) || [])[1] || "");
  const text = strip(source);
  const hrefs = links.join(" ");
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
    links: links,
    linkText: linkText,
    nav: nav,
    schema: schema,
    https: /^https:/i.test(pageUrl),
    viewport: /<meta[^>]+name=["']viewport["']/i.test(source),
    canonical: strip((source.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || source.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i) || [])[1] || ""),
    email: (text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0] || "",
    phone: (text.match(/(?:\+|00)?\d[\d\s().\/-]{6,}\d/) || [])[0] || "",
    imprint: /impressum|imprint/i.test(text + " " + hrefs),
    privacy: /datenschutz|privacy/i.test(text + " " + hrefs),
    contactPage: /kontakt|contact/i.test(text + " " + hrefs),
    aboutPage: /über uns|ueber uns|\babout\b/i.test(text + " " + hrefs)
  };
}

function factsFromPages(pages) {
  const facts = [];
  const seen = new Set();
  function add(questionId, quote, sourceUrl) {
    const text = clip(quote);
    if (!text || seen.has(questionId)) return;
    seen.add(questionId);
    facts.push({ questionId: questionId, quote: text, sourceUrl: sourceUrl });
  }
  pages.forEach(function (page) {
    const statedName = page.ogTitle || page.title;
    if (statedName) add("business-name", statedName.split(/[|–—-]/)[0], page.url);
    const services = (page.headings || []).slice(0, 6).concat(page.description || page.ogDescription ? [page.description || page.ogDescription] : []).concat(page.nav ? [page.nav] : []).join(". ");
    if (services) add("services-listed", services, page.url);
    const audience = (page.paragraphs || []).find(function (line) { return /\b(for|serving|homeowners|patients|guests|clients|owners|families|businesses|für|kunden|patienten|gäste)\b/i.test(line); });
    if (audience) add("audience", audience, page.url);
    const area = (page.paragraphs || []).find(function (line) { return /\b(serving|based in|located in|across|our area|we cover|standort|anschrift)\b/i.test(line); });
    if (area) add("service-area", area, page.url);
    const joined = [page.description, page.ogDescription].concat(page.paragraphs || []).join(" ");
    const price = joined.match(/[^.]{0,90}(?:€|\$|£|\bper hour\b|\bfrom\b\s+\d|\bpreis)[^.]{0,90}/i);
    if (price) add("commercial-terms", price[0], page.url);
    const contactBits = [page.email, page.phone, page.imprint ? "Impressum" : "", page.contactPage ? "Kontakt" : ""].filter(Boolean);
    if (contactBits.length) add("contact", contactBits.join(". "), page.url);
    const hours = (page.paragraphs || []).find(function (line) { return /\b(monday|tuesday|wednesday|thursday|friday|open daily|opening hours|öffnungszeiten|geöffnet)\b/i.test(line); });
    if (hours) add("hours", hours, page.url);
    const premises = (page.paragraphs || []).find(function (line) { return /\b(our team|our office|our studio|showroom|clinic|workshop|premises|impressum|redaktion)\b/i.test(line); });
    if (premises) add("premises", premises, page.url);
    else if (page.imprint) add("premises", "The site links to an Impressum.", page.url);
  });
  return facts;
}

function sameOriginLinks(page, limit) {
  let base;
  try { base = new URL(page.url); } catch (error) { return []; }
  const out = [];
  page.links.forEach(function (href) {
    if (out.length >= limit) return;
    let next;
    try { next = new URL(href, base); } catch (error) { return; }
    if (next.origin !== base.origin) return;
    if (!/impressum|imprint|kontakt|contact|datenschutz|privacy|about|ueber|über|service|leistung|news|politik/i.test(next.pathname + " " + next.href)) return;
    if (next.toString() === page.url || out.indexOf(next.toString()) !== -1) return;
    out.push(next.toString());
  });
  return out.slice(0, limit);
}

module.exports = { readPage, factsFromPages, sameOriginLinks, strip };
