"use strict";

// The public audit has a single enforceable contract. Model output is data,
// not HTML. Every observation must point at a quote in the retrieved evidence.
const VERSION = "executive-audit-v2";
const ARCHETYPES = {
  local: "Local / appointment business",
  b2b: "B2B software, platform or enterprise service",
  hospitality: "Hospitality, travel or aviation",
  ecommerce: "E-commerce / consumer brand",
  regulated: "Regulated professional practice",
  other: "Other / evidence-led specialism"
};
const CRITERIA = {
  local: "Service-area and appointment clarity, booking/call conversion, credible local proof, available services and realistic capacity. Opening hours only if meaningful for this specific service.",
  b2b: "Buyer and use-case clarity, offer and procurement friction, value proposition, proof, demo or enquiry path, implementation and risk objections. No walk-in hours, parking, retail-premises or local-shop checklist.",
  hospitality: "Actual buyer: guests OR hotel/airline executives, direct bookings versus enquiry/pilot, experience proof, ancillary conversion, stated booking or service conditions. A hospitality vendor is not a hotel.",
  ecommerce: "Product and benefit clarity, product proof, pricing, shipping/returns information where relevant, product-page and cart conversion. No physical store checks for online-only brands.",
  regulated: "Specialism, audience suitability, permitted claims, credentials where relevant, confidential enquiry path, trust and accessibility. No medical, legal or financial outcome promises; don't infer compliance or license.",
  other: "Use only evidenced stakeholder, offer, intent, trust and conversion path. If commercially unusual, explain its actual model and what is unknown; never force an unrelated catalogue niche."
};
const str = {type:"string"};
const en = (...values)=>({type:"string",enum:values});
const arr = items=>({type:"array",items});
const obj = properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
const ref = obj({id:str,quote:str});
const refs = arr(ref);
const claim = obj({title:str,statement:str,detail:str,evidenceQuotes:refs});
const PROFILE = obj({
  name:str,nicheSlug:str,businessType:str,archetype:en(...Object.keys(ARCHETYPES)),scope:en("local","regional","national","international","unknown"),
  location:str,language:str,serviceEvidence:refs,locationEvidence:refs,classificationEvidence:refs,reviewNeeded:{type:"boolean"}
});
// Executive report classification must explain the real buyer and product
// before exposing any industry playbook to the report model.
const BUSINESS_MODEL = obj({
  buyerType:en("b2b","b2c","mixed","unknown"),
  businessRole:en("vendor-or-platform","venue-or-carrier","retailer","practice","other","unknown"),
  economicBuyer:str,endUser:str,productMechanism:str,revenueMechanism:str,
  payerEvidence:refs,mechanismEvidence:refs,
  playbookFit:en("aligned","mismatch","unknown"),playbookRationale:str
});
const PDF_PROFILE=obj({...PROFILE.properties,businessModel:BUSINESS_MODEL});
const FIRST_PRINCIPLES_PROMPT="Before considering a niche or campaign, establish the business model from the supplied evidence: who actually pays (economic buyer), who uses or benefits from the service (end user), the precise product/service mechanism and how it is sold or funded. Evidence must distinguish the seller from its customer's industry. A hotel/airline technology, welcome-card or recovery vendor selling to operators is B2B, not a hotel or airline selling bookings to travelers. A firm selling software to dentists is not a dental practice. A marketplace may have mixed payers: distinguish each only when evidenced. Cite exact source quotes separately for payer and product mechanism. If the payer or revenue model is not explicit, state that it is not established; identify likely hypotheses as such, never infer certainty. Only after that, classify the business and consider the catalogue. The 58 playbooks are inspiration, not rules. Mark fit aligned only when buyer, mechanism and commercial motion genuinely match; otherwise mark mismatch or unknown and use custom first-principles strategy. Never select a playbook by customer-industry keywords alone.";
function validateBusinessModel(profile,evidence){
  const m=profile?.businessModel;
  if(!m||!["b2b","b2c","mixed","unknown"].includes(m.buyerType)||!["vendor-or-platform","venue-or-carrier","retailer","practice","other","unknown"].includes(m.businessRole)||
    !["aligned","mismatch","unknown"].includes(m.playbookFit)||!["economicBuyer","endUser","productMechanism","revenueMechanism","playbookRationale"].every(k=>text(m[k],450)))return false;
  if(!refsValid(m.payerEvidence,evidence,m.buyerType!=="unknown")||!refsValid(m.mechanismEvidence,evidence,true))return false;
  if(m.buyerType==="unknown"&&m.playbookFit==="aligned")return false;
  if(m.playbookFit==="aligned"&&profile.nicheSlug==="general")return false;
  // A B2B vendor is not the local storefront or hospitality operator it serves.
  if(m.buyerType==="b2b"&&m.businessRole==="vendor-or-platform"&&["local","hospitality"].includes(profile.archetype))return false;
  return true;
}
const campaign=obj({title:str,objective:str,channel:str,audience:str,offer:str,post:str,visual:str,cta:str,checks:arr(str),evidenceIds:arr(str)});
const REPORT = obj({
  executive:obj({situation:claim,complication:claim,resolution:claim}),
  matrix:arr(obj({segment:str,pain:str,mechanism:str,pricing:str,conversion:str,detail:str,evidenceQuotes:refs})),
  strengths:arr(claim),
  gaps:arr(obj({title:str,issue:str,impact:str,fix:str,detail:str,evidenceQuotes:refs})),
  icp:arr(obj({buyer:str,channel:str,hook:str,rationale:str,detail:str,evidenceQuotes:refs})),
  roadmap:arr(obj({phase:en("week1","weeks2to3","week4"),deliverables:str,owner:str,kpi:str,testTarget:str})),
  comparisons:arr(obj({competitorId:str,quote:str,observation:str,opportunity:str,evidenceIds:arr(str)})),
  samples:arr(campaign),limitations:str,needsReview:{type:"boolean"}
});
const CLAIM_TEXT = /<\/?[a-z][^>]*>|https?:\/\/|www\.|\b(?:raw crawl log|cookie banner dump)\b/i;
const RETAIL = /\b(?:opening hours|walk-in hours|street parking|parking spaces|store hours|shop hours|retail premises|öffnungszeiten|parkplätze)\b/i;
const INVALID_LOCAL_SAAS = /\b(?:SaaS pricing tiers|subscription tiers|enterprise SaaS plan)\b/i;
function text(v, max=900, min=3) {return typeof v==="string"&&v.trim().length>=min&&v.length<=max&&!CLAIM_TEXT.test(v)&&!/\b(?:VERIFIED|SUPPORTED|BLOCKED)\b/.test(v);}
function refsValid(list,evidence,ownRequired=false){
  return Array.isArray(list)&&list.length<=5&&(!ownRequired||list.some(r=>r.id.startsWith("B")))&&
    list.every(r=>r&&typeof r.id==="string"&&typeof r.quote==="string"&&r.quote.length>=5&&r.quote.length<=300&&
      evidence.some(e=>e.id===r.id&&e.text.toLowerCase().includes(r.quote.trim().toLowerCase())));
}
function exactIds(ids,evidence){return Array.isArray(ids)&&ids.every(id=>typeof id==="string"&&evidence.some(e=>e.id===id));}
function validateProfile(p,evidence,allowed,noWebsite){
  if(!p||!allowed.includes(p.nicheSlug)||!Object.hasOwn(ARCHETYPES,p.archetype)||!["local","regional","national","international","unknown"].includes(p.scope)||
    !text(p.businessType,140)||!text(p.language,40)||typeof p.location!=="string"||p.location.length>120||typeof p.name!=="string"||p.name.length>140||
    !refsValid(p.serviceEvidence,evidence,!noWebsite)||!refsValid(p.classificationEvidence,evidence,!noWebsite)||!refsValid(p.locationEvidence,evidence))return false;
  if(!noWebsite&&(!p.name.trim()||!evidence.some(e=>e.text.toLowerCase().includes(p.name.toLowerCase()))||
    (p.location&&!p.locationEvidence.some(r=>r.quote.toLowerCase().includes(p.location.toLowerCase())))))return false;
  return true;
}
function validateEditorialLengths(r){
  const max=(v,n)=>typeof v==="string"&&v.length<=n;
  // Bound table cells and headings so they remain readable at 10pt, rather
  // than automatically downscaling or producing pages of generic prose.
  return r.matrix.every(v=>max(v.segment,160)&&["pain","mechanism","pricing","conversion"].every(k=>max(v[k],500)))&&
    Object.values(r.executive).every(v=>max(v.title,160)&&max(v.statement,1100))&&
    r.strengths.every(v=>max(v.title,160)&&max(v.statement,650))&&
    r.gaps.every(v=>max(v.title,160)&&["issue","impact","fix"].every(k=>max(v[k],500)))&&
    r.icp.every(v=>max(v.buyer,160)&&max(v.channel,240)&&max(v.hook,500))&&
    r.samples.every(v=>max(v.title,160)&&max(v.audience,280)&&max(v.objective,280)&&max(v.offer,380)&&v.checks.length<=5);
}
function validateBuyerAlignment(report,profile){
  const m=profile?.businessModel;
  if(!m||m.buyerType!=="b2b"||m.businessRole!=="vendor-or-platform")return true;
  const normalize=v=>String(v||"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
  const end=normalize(m.endUser),payer=normalize(m.economicBuyer);
  if(!end||end===payer)return true;
  // Reject the clearest structural buyer substitution. The independent
  // reviewer additionally checks semantic mismatches, including paraphrases.
  const audience=[...(report.matrix||[]).map(v=>v.segment),...(report.icp||[]).map(v=>v.buyer),...(report.samples||[]).map(v=>v.audience)];
  return !audience.some(v=>normalize(v)===end);
}
function validateReport(r,evidence,competitors,profile,noWebsite,descriptionProvided=false){
  if(!r||!r.executive||!text(r.limitations,1500)||!Array.isArray(r.matrix)||!Array.isArray(r.strengths)||!Array.isArray(r.gaps)||!Array.isArray(r.icp)||!Array.isArray(r.roadmap)||!Array.isArray(r.samples)||!Array.isArray(r.comparisons))return false;
  const seen=new Set();
  const validText=v=>text(v,1500)&&(!["b2b","ecommerce"].includes(profile.archetype)||!RETAIL.test(v))&&(!["local","regulated"].includes(profile.archetype)||!INVALID_LOCAL_SAAS.test(v));
  const distinct=v=>{const k=v.trim().toLowerCase().replace(/\W+/g," ");if(seen.has(k))return false;seen.add(k);return true;};
  const fields=(row,keys)=>row&&keys.every(k=>validText(row[k]));
  const validClaim=(row,own)=>fields(row,["title","statement","detail"])&&refsValid(row.evidenceQuotes,evidence,own)&&distinct(row.statement);
  if(!validClaim(r.executive.situation,!noWebsite)||!validClaim(r.executive.complication,!noWebsite)||!validClaim(r.executive.resolution,false))return false;
  if(r.matrix.length<1||r.matrix.length>3||!r.matrix.every(x=>fields(x,["segment","pain","mechanism","pricing","conversion","detail"])&&refsValid(x.evidenceQuotes,evidence,!noWebsite)&&distinct(x.segment)))return false;
  // Three findings where supported; never pad a weak crawl. The model must explicitly identify limitations.
  if(r.strengths.length>3||r.gaps.length>3||(!noWebsite&&(r.strengths.length<1||r.gaps.length<1))||
     !r.strengths.every(x=>validClaim(x,!noWebsite))||
     !r.gaps.every(x=>fields(x,["title","issue","impact","fix","detail"])&&refsValid(x.evidenceQuotes,evidence,!noWebsite)&&distinct(x.title)))return false;
  if(noWebsite&&!descriptionProvided&&r.strengths.length) return false; // no site = no website strengths
  if(r.icp.length<1||r.icp.length>3||!r.icp.every(x=>fields(x,["buyer","channel","hook","rationale","detail"])&&refsValid(x.evidenceQuotes,evidence,false)&&distinct(x.hook)))return false;
  if(r.roadmap.length!==3||!["week1","weeks2to3","week4"].every((p,i)=>r.roadmap[i].phase===p&&fields(r.roadmap[i],["deliverables","owner","kpi","testTarget"])))return false;
  if(r.comparisons.length>competitors.length||new Set(r.comparisons.map(c=>c.competitorId)).size!==competitors.length||
    !r.comparisons.every(c=>competitors.some(x=>x.id===c.competitorId)&&refsValid([{id:c.competitorId,quote:c.quote}],evidence)&&exactIds(c.evidenceIds,evidence)&&c.evidenceIds.includes(c.competitorId)&&validText(c.observation)&&validText(c.opportunity)))return false;
  const copyTokens=s=>new Set(s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);
  const similar=(a,b)=>{const x=copyTokens(a),y=copyTokens(b),common=[...x].filter(w=>y.has(w)).length;return common/Math.max(1,new Set([...x,...y]).size)>.87;};
  return r.samples.length===3&&r.samples.every(c=>fields(c,["title","objective","channel","audience","offer","post","visual","cta"])&&c.post.trim().length>=50&&
    Array.isArray(c.checks)&&c.checks.length>0&&c.checks.every(validText)&&exactIds(c.evidenceIds,evidence)&&
    (noWebsite||c.evidenceIds.some(id=>id.startsWith("B")))&&distinct(c.title)&&distinct(c.post))&&!r.samples.some((a,i)=>r.samples.slice(i+1).some(b=>similar(a.post,b.post)));
}
const phases={week1:"Week 1 · Quick wins & site fixes",weeks2to3:"Weeks 2–3 · Campaign & outreach",week4:"Week 4 · Optimize & scale"};
function toDocument(r,kind,profile,evidence,noWebsite){
  const detail=kind==="detailed", used=new Set();
  const cite=refs=>{const ids=[...new Set((refs||[]).map(x=>typeof x==="string"?x:x.id))];ids.forEach(x=>used.add(x));return ids.length?" "+ids.map(id=>"[E"+(evidence.findIndex(e=>e.id===id)+1)+"]").join(" "):"";};
  const claimText=x=>x.statement+(detail?" "+x.detail:"")+cite(x.evidenceQuotes);
  const table=(headers,rows)=>({type:"table",headers,rows});
  const card=(label,title,lines)=>({type:"card",label,title,lines});
  const para=text=>({type:"paragraph",text});
  function section(id,heading,blocks){
    // paragraphs are the text export and word counter; HTML renders blocks only.
    return {id,heading,blocks,paragraphs:blocks.flatMap(b=>b.type==="table"?[b.headers.join(" · "),...b.rows.map(row=>row.join(" · "))]:b.type==="card"?[b.label+" — "+b.title,...b.lines]:[b.text])};
  }
  const sec=[
    section("executive","01 / Executive summary",[
      card("Situation",r.executive.situation.title,[claimText(r.executive.situation)]),
      card("Complication",r.executive.complication.title,[claimText(r.executive.complication)]),
      card("Resolution",r.executive.resolution.title,[claimText(r.executive.resolution)])
    ]),
    section("positioning","02 / Commercial positioning & value proposition",r.matrix.flatMap(m=>[
      {type:"card",label:"Primary customer segment",title:m.segment,lines:[(detail?m.detail:"")+cite(m.evidenceQuotes)]},
      table(["Commercial dimension","Assessment"],[["Core pain solved",m.pain],["Differentiated mechanism / offer",m.mechanism],["Pricing / entry friction",m.pricing],["Primary conversion action",m.conversion]])
    ])),
    section("diagnostic",noWebsite?"03 / Market opportunity diagnostic":"03 / Website & funnel diagnostic",[
      ...r.strengths.map((s,i)=>card("Keep & amplify "+(i+1),s.title,[claimText(s)])),
      ...r.gaps.map((g,i)=>card("Priority "+(i+1),g.title,[g.issue+cite(g.evidenceQuotes),"Commercial implication: "+g.impact,"Copy-ready proposed fix: "+g.fix,...(detail?[g.detail]:[])])),
      ...(r.comparisons.length?[table(["Comparable offer","Evidence-led observation","Opportunity"],r.comparisons.map(c=>[evidence.find(e=>e.id===c.competitorId).name,c.observation+cite(c.evidenceIds),c.opportunity]))]:[]),
      para(r.limitations),
      para(r.comparisons.length?"Independent comparison: "+r.comparisons.length+" comparable public offer(s) reviewed. This is not a market-share study.":"Independent comparable offers could not be established in the verified public source set; no named competitor claims are made.")
    ]),
    section("channels","04 / Immediate next step · Target customer & channel strategy",r.icp.map(x=>card("Priority buyer",x.buyer,["Channel: "+x.channel,"Why: "+x.rationale+cite(x.evidenceQuotes),"Suggested hook: "+x.hook,...(detail?[x.detail]:[])]))),
    section("roadmap","05 / Sequenced 30-day execution roadmap",[
      table(["Phase","Deliverables / owner","Measure & proposed test target"],r.roadmap.map(x=>[phases[x.phase],x.deliverables+" · Owner: "+x.owner,x.kpi+" · Proposed: "+x.testTarget])),
      para("Targets are test criteria, not forecasts. Establish actual baselines before making spending or performance commitments.")
    ])
  ];
  sec.push(section("campaigns","Three tailored campaign examples",r.samples.map(x=>card(x.channel,x.title,["Audience: "+x.audience+" · Objective: "+x.objective,"Proposed offer: "+x.offer,x.post,"Visual: "+x.visual+" · CTA: "+x.cta,"Confirm before publishing: "+x.checks.join("; ")+cite(x.evidenceIds)]))));
  const sources=evidence.flatMap((e,i)=>used.has(e.id)?[{id:"E"+(i+1),label:e.name||e.title||(e.url?new URL(e.url).hostname:"Requester description"),url:e.url}]:[]);
  return {kind,executiveVersion:VERSION,kicker:noWebsite?"Market opportunity brief":"Executive marketing & conversion audit",title:noWebsite?"Market entry strategy — "+profile.businessType:profile.name+" | Executive growth audit",meta:ARCHETYPES[profile.archetype]+" · "+(detail?"Detailed strategic assessment":"Decision brief"),sections:sec,sources,language:profile.language};
}
const PROFILE_PROMPT="Classify the business archetype BEFORE selecting a catalogue niche: local appointment, B2B SaaS/platform/enterprise service, hospitality/travel/aviation (buyer distinction), online commerce, regulated practice, other. Use exact service and classification quotes from the own-site sources. Identify the actual entity and business model, never substitute the industry of its customers (a hotel supplier is B2B). Match a niche only when evidence supports it; otherwise use general. Set scope and location only when explicitly evidenced; no inferred geography from a TLD or headquarters. For no-website classify the supplied business description or trade and city; use exact requester-stated evidence if supplied. Never invent business facts or location.";
function reportPrompt(profile,noWebsite){
  return "You are a senior strategy consultant. Produce an executive-grade marketing and conversion audit using the five mandatory sections in the output schema. "+CRITERIA[profile.archetype]+" "+
  "1. Situation: one sharp sentence on what is sold, whom to, and pricing or explicitly unknown. Complication: single highest-leverage bottleneck supported by public evidence, not a crawl dump. Resolution: prioritized fix, commercial mechanism, no predicted lift without data. Use descriptive action titles and detailed concise analysis. "+
  "2. Commercial matrix: actual buyer segments, pain, mechanism/offer, stated pricing or quote friction, primary conversion action. "+
  "3. Up to three real strengths and three priority gaps, each specific and grounded in own evidence. Supply exact, copy-ready proposed fix and explain commercial implication. Do not treat not-seen information as proven absent; distinguish proposed tests from observations. If evidence supports fewer than three, state limitations rather than fabricate. "+
  "4. ICP: actual decision-maker title or segment, best channel to test, plausible why, precise non-spammy hook; label hypotheses. "+
  "5. Three ordered phases week1, weeks2to3, week4 with accountable owner, deliverable and measurable KPI including a proposed test target or baseline method. Quantify commercial logic only from stated price/volume or explicitly hypothetical math; never invent performance, ROI, budget, rankings or testimonials. "+
  "Include three different, tailored campaign examples with realistic copy, visual, CTA, and verify-before-use checks. Comparisons only for genuinely comparable offers in the supplied verified candidate records; omit candidates that are not comparable and state the limitation. Use site language, concise action-title headings. No HTML, cookie text, navigation lists, raw metadata, repeated quotes or URL strings in prose; citations are evidence IDs and short exact copied quotes in evidence fields only. "+
  (noWebsite?"This is a market opportunity brief; do not pretend to have audited a website. Do not invent site strengths or verified business-specific claims. All offers and campaigns are proposals.":"Every own-site observation must cite exact own-site wording. Use only criteria relevant to the detected archetype.");
}
module.exports={VERSION,ARCHETYPES,CRITERIA,PROFILE,PDF_PROFILE,BUSINESS_MODEL,FIRST_PRINCIPLES_PROMPT,validateBusinessModel,validateBuyerAlignment,validateEditorialLengths,REPORT,PROFILE_PROMPT,reportPrompt,validateProfile,validateReport,toDocument};
