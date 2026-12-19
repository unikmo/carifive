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

function readPage(html, pageUrl) {
  const source = String(html || "");
  const title = strip((source.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "");
  const description = strip((source.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) || source.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) || [])[1] || "");
  const headings = Array.from(source.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)).map(function (match) { return strip(match[1]); }).filter(Boolean).slice(0, 12);
  const paragraphs = Array.from(source.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)).map(function (match) { return strip(match[1]); }).filter(function (line) { return line.length > 40; }).slice(0, 12);
  const links = Array.from(source.matchAll(/<a[^>]+href=["']([^"'#]+)["']/gi)).map(function (match) { return match[1]; }).slice(0, 30);
  const schema = Array.from(source.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)).map(function (match) { return strip(match[1]); }).join(" ").slice(0, 2000);
  return { url: pageUrl, title: title, description: description, headings: headings, paragraphs: paragraphs, links: links, schema: schema };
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
    if (page.title) add("business-name", page.title.split(/[|–—-]/)[0], page.url);
    const services = page.headings.slice(0, 3).concat(page.description ? [page.description] : []).join(". ");
    if (services) add("services-listed", services, page.url);
    const audience = page.paragraphs.find(function (line) { return /\b(for|serving|homeowners|patients|guests|clients|owners|families|businesses)\b/i.test(line); });
    if (audience) add("audience", audience, page.url);
    const area = page.paragraphs.find(function (line) { return /\b(serving|based in|located in|across|our area|we cover)\b/i.test(line); });
    if (area) add("service-area", area, page.url);
    const joined = [page.description].concat(page.paragraphs).join(" ");
    const price = joined.match(/[^.]{0,90}(?:€|\$|£|\bper hour\b|\bfrom\b\s+\d)[^.]{0,90}/i);
    if (price) add("commercial-terms", price[0], page.url);
    const contact = joined.match(/[^.]{0,50}(?:\+?\d[\d\s().-]{7,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})[^.]{0,50}/i);
    if (contact) add("contact", contact[0], page.url);
    const hours = page.paragraphs.find(function (line) { return /\b(monday|tuesday|wednesday|thursday|friday|open daily|opening hours|geöffnet)\b/i.test(line); });
    if (hours) add("hours", hours, page.url);
    const premises = page.paragraphs.find(function (line) { return /\b(our team|our office|our studio|showroom|clinic|workshop|premises)\b/i.test(line); });
    if (premises) add("premises", premises, page.url);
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
    if (!/^\/(contact|about|services|leistungen|angebot|team)?\/?$/i.test(next.pathname) && !/service|about|contact|leistung/i.test(next.pathname)) return;
    if (next.toString() === page.url) return;
    out.push(next.toString());
  });
  return out.slice(0, limit);
}

module.exports = { readPage, factsFromPages, sameOriginLinks, strip };
