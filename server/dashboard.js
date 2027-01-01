"use strict";

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { sessionAccount, isActive, loadAccount, saveAccount } = require("./accounts");
const { houseComplete } = require("./carifive-llm");

const PROVIDERS = [
  { id: "linkedin", name: "LinkedIn" },
  { id: "instagram", name: "Instagram" },
  { id: "facebook", name: "Facebook" },
  { id: "google", name: "Google Business Profile" }
];

function clip(value, max) {
  return String(value == null ? "" : value).trim().slice(0, max);
}

function publicOrigin() {
  return String(process.env.CARIFIVE_PUBLIC_URL || "https://carifive.de").replace(/\/$/, "");
}

function matchPlaybook(book, text) {
  const hay = String(text || "").toLowerCase();
  let best = null;
  let score = 0;
  (book.playbooks || []).forEach(function (item) {
    let next = 0;
    (item.keywords || []).concat([String(item.slug || "").replace(/-/g, " "), String(item.name || "").toLowerCase()]).forEach(function (keyword) {
      const token = String(keyword || "").toLowerCase();
      if (token.length >= 4 && hay.indexOf(token) !== -1) next += token.length;
    });
    if (next > score) {
      score = next;
      best = item;
    }
  });
  return score >= 4 ? best : null;
}

function playbookBySlug(book, slug) {
  return (book.playbooks || []).find(function (item) {
    return item.slug === slug || item.catalogueSlug === slug;
  }) || null;
}

function providerReady(id) {
  if (id === "linkedin") return !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
  if (id === "instagram" || id === "facebook") return !!(process.env.META_APP_ID && process.env.META_APP_SECRET);
  if (id === "google") return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  return false;
}

function socialId(email, provider) {
  return email + ":" + provider;
}

function readSocial(store, email) {
  return PROVIDERS.map(function (provider) {
    const saved = store.load("dashboard-social", socialId(email, provider.id)) || {};
    const status = saved.status === "connected" ? "connected" : saved.status === "requested" ? "requested" : "not-connected";
    return {
      id: provider.id,
      name: provider.name,
      status: status,
      note: status === "requested" ? "Connection requested. We will follow up to finish access." : "",
      oauthReady: providerReady(provider.id)
    };
  });
}

function defaultPreferences(playbook) {
  return {
    goal: "Win more local customers",
    tone: "Direct and local",
    cadence: "3 posts per week",
    niche: playbook ? playbook.name : ""
  };
}

function seedDrafts(store, email, playbook, profile) {
  const existing = store.list("dashboard-draft", email);
  if (existing.length) return existing;
  const offer = (playbook && playbook.firstOffer) || "One clear offer, with the next step to book.";
  const text = (playbook && playbook.sampleDraft) || ((profile.description || profile.website || "Your business") + " — tell customers what you offer and how to book.");
  return PROVIDERS.map(function (provider, index) {
    const draft = {
      id: "draft_" + provider.id,
      platform: provider.name,
      platformId: provider.id,
      text: text,
      offer: offer,
      status: "pending",
      scheduledAt: "",
      publishState: "",
      note: "",
      createdAt: new Date(Date.now() + index).toISOString()
    };
    store.save("dashboard-draft", email + ":" + draft.id, draft, email);
    return draft;
  });
}

function listDrafts(store, email) {
  return store.list("dashboard-draft", email).slice().sort(function (left, right) {
    return String(left.createdAt || "").localeCompare(String(right.createdAt || ""));
  });
}

function publicDraft(draft) {
  return {
    id: draft.id,
    platform: draft.platform,
    text: draft.text,
    offer: draft.offer,
    status: draft.status,
    scheduledAt: draft.scheduledAt || "",
    publishState: draft.publishState || "",
    note: draft.note || ""
  };
}

function dashboardState(store, account, book) {
  const profile = account.profile || null;
  const playbook = profile && profile.nicheSlug ? playbookBySlug(book, profile.nicheSlug) : null;
  const preferences = account.preferences || defaultPreferences(playbook);
  const drafts = profile ? listDrafts(store, account.email).map(publicDraft) : [];
  return {
    email: account.email,
    name: account.name,
    view: profile ? "queue" : "intake",
    profile: profile,
    preferences: preferences,
    social: readSocial(store, account.email),
    drafts: drafts
  };
}

function nextSchedule() {
  const when = new Date(Date.now() + 24 * 60 * 60 * 1000);
  when.setMinutes(0, 0, 0);
  return when.toISOString();
}

function templateDraft(playbook, draft, tweak, preferences) {
  const lead = clip(tweak, 180);
  const body = (playbook && playbook.sampleDraft) || draft.text;
  const tone = preferences && preferences.tone ? preferences.tone : "Direct and local";
  const goal = preferences && preferences.goal ? preferences.goal : "Win more local customers";
  return [lead, body, "Tone: " + tone + ". Goal: " + goal + "."].filter(Boolean).join(" ");
}

async function rewriteDraft(playbook, draft, tweak, preferences) {
  const managed = process.env.CARIFIVE_MANAGED_AI === "1" || !!(process.env.CARIFIVE_LLM_API_KEY || process.env.OPENAI_API_KEY);
  if (managed) {
    try {
      const text = await houseComplete([
        { role: "system", content: "Rewrite one social post. Keep facts already in the draft. Do not invent prices, availability, or results. Return only the post text." },
        { role: "user", content: "Platform: " + draft.platform + "\nOffer: " + draft.offer + "\nCurrent post: " + draft.text + "\nRequested change: " + tweak + "\nTone: " + (preferences.tone || "") + "\nGoal: " + (preferences.goal || "") }
      ]);
      if (text) return clip(text, 1200);
    } catch (error) {
      /* fall through to the playbook template */
    }
  }
  return templateDraft(playbook, draft, tweak, preferences);
}

function oauthConfig(provider) {
  const redirect = publicOrigin() + "/api/dashboard/social/callback";
  if (provider === "linkedin" && providerReady(provider)) {
    return {
      redirect: redirect,
      auth: "https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=" + encodeURIComponent(process.env.LINKEDIN_CLIENT_ID) + "&redirect_uri=" + encodeURIComponent(redirect) + "&scope=" + encodeURIComponent("openid profile w_member_social"),
      token: "https://www.linkedin.com/oauth/v2/accessToken",
      id: process.env.LINKEDIN_CLIENT_ID,
      secret: process.env.LINKEDIN_CLIENT_SECRET
    };
  }
  if ((provider === "facebook" || provider === "instagram") && providerReady(provider)) {
    return {
      redirect: redirect,
      auth: "https://www.facebook.com/v19.0/dialog/oauth?client_id=" + encodeURIComponent(process.env.META_APP_ID) + "&redirect_uri=" + encodeURIComponent(redirect) + "&scope=" + encodeURIComponent("pages_show_list,pages_manage_posts,instagram_basic,instagram_content_publish"),
      token: "https://graph.facebook.com/v19.0/oauth/access_token",
      id: process.env.META_APP_ID,
      secret: process.env.META_APP_SECRET
    };
  }
  if (provider === "google" && providerReady(provider)) {
    return {
      redirect: redirect,
      auth: "https://accounts.google.com/o/oauth2/v2/auth?response_type=code&client_id=" + encodeURIComponent(process.env.GOOGLE_CLIENT_ID) + "&redirect_uri=" + encodeURIComponent(redirect) + "&scope=" + encodeURIComponent("https://www.googleapis.com/auth/business.manage") + "&access_type=offline&prompt=consent",
      token: "https://oauth2.googleapis.com/token",
      id: process.env.GOOGLE_CLIENT_ID,
      secret: process.env.GOOGLE_CLIENT_SECRET
    };
  }
  return null;
}

async function exchangeCode(config, code) {
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: code,
    redirect_uri: config.redirect,
    client_id: config.id,
    client_secret: config.secret
  });
  const response = await fetch(config.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) return null;
  const payload = await response.json();
  return payload && payload.access_token ? payload : null;
}

function createDashboardFlow({ store, readJson, send, createAudit, playbookBook, root }) {
  function customer(req) {
    const account = sessionAccount(store, req);
    if (!account || !isActive(account)) return null;
    return account;
  }

  async function handle(req, res, url) {
    const pathname = url.pathname;

    if (req.method === "GET" && (pathname === "/pricing" || pathname === "/pricing/index.html")) {
      send(res, 301, "", "text/plain; charset=utf-8", { location: "/pricing/" });
      return true;
    }

    if (req.method === "GET" && (pathname === "/dashboard" || pathname === "/dashboard/" || pathname === "/dashboard/index.html")) {
      const account = customer(req);
      if (!account) {
        send(res, 302, "Sign in required", "text/plain; charset=utf-8", { location: "/signup/?next=/dashboard" });
        return true;
      }
      const file = path.join(root, "dashboard", "index.html");
      send(res, 200, fs.readFileSync(file), "text/html; charset=utf-8");
      return true;
    }

    if (pathname === "/api/dashboard" || pathname.indexOf("/api/dashboard/") === 0) {
      if (req.method === "GET" && pathname === "/api/dashboard/social/callback") {
        const account = customer(req);
        if (!account) {
          send(res, 302, "Sign in required", "text/plain; charset=utf-8", { location: "/signup/?next=/dashboard" });
          return true;
        }
        const state = clip(url.searchParams.get("state"), 80);
        const code = clip(url.searchParams.get("code"), 500);
        const pending = state ? store.load("dashboard-oauth", state) : null;
        if (!pending || pending.email !== account.email || pending.expiresAt < Date.now() || !code) {
          send(res, 302, "", "text/plain; charset=utf-8", { location: "/dashboard" });
          return true;
        }
        const config = oauthConfig(pending.provider);
        const token = config ? await exchangeCode(config, code) : null;
        if (token) {
          store.save("dashboard-social", socialId(account.email, pending.provider), {
            provider: pending.provider,
            status: "connected",
            connectedAt: new Date().toISOString()
          }, account.email);
        }
        store.save("dashboard-oauth", state, { expiresAt: 0 });
        send(res, 302, "", "text/plain; charset=utf-8", { location: "/dashboard" });
        return true;
      }

      const account = customer(req);
      if (!account) {
        send(res, 401, { error: "signed-out" });
        return true;
      }

      if (req.method === "GET" && pathname === "/api/dashboard") {
        send(res, 200, dashboardState(store, account, playbookBook));
        return true;
      }

      if (req.method === "POST" && pathname === "/api/dashboard/profile") {
        const body = await readJson(req, 8000);
        const website = clip(body.url || body.website, 300);
        const description = clip(body.description, 1000);
        if (!website && description.length < 10) {
          send(res, 400, { error: "profile-required", message: "Enter a website or describe the business." });
          return true;
        }
        if (website) {
          try {
            const parsed = new URL(website.indexOf("://") === -1 ? "https://" + website : website);
            if (!/^https?:$/.test(parsed.protocol) || parsed.hostname.indexOf(".") === -1) throw new Error("bad-url");
            body.url = parsed.href;
          } catch (error) {
            send(res, 400, { error: "bad-url", message: "Enter a valid public business website." });
            return true;
          }
        }
        const site = website ? body.url : "";
        let auditId = "";
        let nicheSlug = "";
        let nicheName = "";
        let inspected = false;
        if (site) {
          try {
            const created = await createAudit(store, { url: site });
            if (created && created.status < 400 && created.body && created.body.audit) {
              auditId = created.body.id || "";
              nicheSlug = created.body.audit.niche && created.body.audit.niche.slug || "";
              nicheName = created.body.audit.niche && (created.body.audit.niche.addon || created.body.audit.niche.name) || "";
              inspected = !!created.body.audit.pagesOpened;
            }
          } catch (error) {
            inspected = false;
          }
        }
        const playbook = playbookBySlug(playbookBook, nicheSlug) || matchPlaybook(playbookBook, site + " " + description + " " + nicheName);
        const profile = {
          website: site,
          description: description,
          nicheSlug: playbook ? playbook.slug : "",
          nicheName: playbook ? playbook.name : nicheName,
          auditId: auditId,
          inspected: inspected,
          completedAt: new Date().toISOString()
        };
        account.profile = profile;
        account.preferences = account.preferences || defaultPreferences(playbook);
        if (playbook && !account.preferences.niche) account.preferences.niche = playbook.name;
        saveAccount(store, account);
        seedDrafts(store, account.email, playbook, profile);
        store.save("inquiry", "dash_" + account.email, {
          id: "dash_" + account.email,
          website: website,
          notes: description,
          niche: profile.nicheName,
          contactName: account.name,
          email: account.email,
          source: "dashboard",
          createdAt: profile.completedAt
        });
        send(res, 200, dashboardState(store, account, playbookBook));
        return true;
      }

      if (req.method === "POST" && pathname === "/api/dashboard/preferences") {
        const body = await readJson(req, 4000);
        account.preferences = {
          goal: clip(body.goal, 120) || "Win more local customers",
          tone: clip(body.tone, 80) || "Direct and local",
          cadence: clip(body.cadence, 80) || "3 posts per week",
          niche: clip(body.niche || (account.preferences && account.preferences.niche), 80)
        };
        saveAccount(store, account);
        send(res, 200, { preferences: account.preferences });
        return true;
      }

      if (req.method === "POST" && pathname === "/api/dashboard/social/connect") {
        const body = await readJson(req, 2000);
        const provider = clip(body.provider, 40);
        if (!PROVIDERS.some(function (item) { return item.id === provider; })) {
          send(res, 400, { error: "unknown-provider" });
          return true;
        }
        const config = oauthConfig(provider);
        if (config) {
          const state = crypto.randomBytes(16).toString("hex");
          store.save("dashboard-oauth", state, { email: account.email, provider: provider, expiresAt: Date.now() + 10 * 60 * 1000 });
          send(res, 200, { status: "redirect", url: config.auth + "&state=" + encodeURIComponent(state) });
          return true;
        }
        store.save("dashboard-social", socialId(account.email, provider), {
          provider: provider,
          status: "requested",
          requestedAt: new Date().toISOString()
        }, account.email);
        send(res, 200, { status: "requested", social: readSocial(store, account.email) });
        return true;
      }

      const draftMatch = pathname.match(/^\/api\/dashboard\/drafts\/([A-Za-z0-9_-]+)\/(approve|edit|dismiss)$/);
      if (req.method === "POST" && draftMatch) {
        const draft = store.load("dashboard-draft", account.email + ":" + draftMatch[1]);
        if (!draft) {
          send(res, 404, { error: "draft-not-found" });
          return true;
        }
        const action = draftMatch[2];
        if (action === "approve") {
          const connected = readSocial(store, account.email).some(function (item) { return item.status === "connected"; });
          draft.status = "approved";
          draft.scheduledAt = nextSchedule();
          draft.publishState = connected ? "scheduled" : "approved-awaiting-connection";
          draft.note = connected ? "Approved and scheduled." : "Approved, scheduled once connected";
          draft.published = false;
        } else if (action === "dismiss") {
          draft.status = "dismissed";
          draft.publishState = "";
          draft.note = "";
        } else {
          const body = await readJson(req, 2000);
          const tweak = clip(body.tweak, 180);
          if (!tweak) {
            send(res, 400, { error: "tweak-required", message: "Enter the change in one line." });
            return true;
          }
          const playbook = account.profile && account.profile.nicheSlug ? playbookBySlug(playbookBook, account.profile.nicheSlug) : null;
          draft.text = await rewriteDraft(playbook, draft, tweak, account.preferences || defaultPreferences(playbook));
          draft.status = "pending";
          draft.note = "";
        }
        store.save("dashboard-draft", account.email + ":" + draft.id, draft, account.email);
        send(res, 200, { draft: publicDraft(draft), published: false });
        return true;
      }

      send(res, 404, { error: "not-found" });
      return true;
    }

    return false;
  }

  return { handle: handle };
}

module.exports = { createDashboardFlow, matchPlaybook };
