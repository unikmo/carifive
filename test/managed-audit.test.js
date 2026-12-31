"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const Managed=require("../server/managed-audit");
const {createApp}=require("../server/index");
const CariFive=require("../journey/engine");
const Marketing=require("../journey/marketing");
const catalogue=require("../catalogue.json");
process.env.NODE_ENV="test";
const examples=[
  ["hvac","Cologne","Boiler repair and annual heating service"],
  ["dentistry","Boston","Dental hygiene and preventive checkups"],
  ["cleaning","Manchester","Move-out and office cleaning"],
  ["roofing","Birmingham","Roof repairs and gutter maintenance"],
  ["hair","London","Hair cutting and colouring"],
  ["locksmith","Miami","Rekeying and lock replacement"],
  ["hotel","Hamburg","Hotel rooms and breakfast bookings"]
];
const nicheBy = slug => catalogue.entries.some(e=>CariFive.slugOf(e)===slug)?slug:catalogue.entries.find(e=>e.addon.toLowerCase().includes("hotel")) && CariFive.slugOf(catalogue.entries.find(e=>e.addon.toLowerCase().includes("hotel")));
function fixture(slug,city,service) {
 const url="https://"+slug+".example.org/";
 return {url,pages:[{url,title:"Example "+slug,description:service+" in "+city,headings:[service],paragraphs:["Our business offers "+service+" in "+city+". Contact the office to discuss your requirements and confirm availability."]}],facts:[],competitors:[]};
}
function makeReport({service,city,src,quote,urls,noWebsite,badEvidence,hasCompetitors=true}) {
  const ref=[{id:src,quote}];
  const claim=(title,statement,detail)=>({title,statement,detail,evidenceQuotes:ref});
  return {
    executive:{
      situation:claim("Clarify what the business sells",service+" is the core offer in "+city+"; public pricing is not established.","Focus on the service explicitly described by the source."),
      complication:claim("Make enquiries easier","The example invites contact but does not establish a booking process.","Check the full conversion journey before concluding anything is absent."),
      resolution:claim("Test a clear first step","Present the available service and a single clear enquiry action.","Track qualified enquiries against a baseline.")
    },
    matrix:[{segment:"Buyers needing "+service,pain:"Need a reliable service provider",mechanism:service,pricing:"Not established in the reviewed example",conversion:"Contact the team",detail:"Confirm capacity and terms with the owner before quoting.",evidenceQuotes:ref}],
    strengths:noWebsite?[]:[claim("Service clarity","The service is explicitly named.","Retain its specific language."),claim("Contact invitation","Prospects are invited to discuss requirements.","Make this step easy to find."),claim("Availability qualifier","The example asks customers to confirm availability.","Do not promise a slot without confirmation.")],
    gaps:[
      {title:"Clarify the enquiry route",issue:"The supplied wording asks prospects to contact the team.",impact:"A clearer next action may reduce ambiguity.",fix:"Request a service enquiry",detail:"Test the CTA and measure qualified submissions.",evidenceQuotes:ref},
      {title:"Test offer clarity",issue:"The example describes the service but does not establish a price.",impact:"A clear quote process may reduce uncertainty.",fix:"Tell us what you need for a tailored quote.",detail:"Do not add an unverified price.",evidenceQuotes:ref},
      {title:"Strengthen decision confidence",issue:"The reviewed wording names requirements and availability.",impact:"Clear expectations would help buyers decide.",fix:"Ask our team about availability and the next step.",detail:"Confirm what the team can actually offer.",evidenceQuotes:ref}
    ],
    icp:[{buyer:"Buyers researching "+service,channel:"Relevant search and approved follow-up",hook:"Need to discuss your service requirements?",rationale:"Start where prospective buyers already have a reason to enquire.",detail:"Validate the actual audience and location with the owner.",evidenceQuotes:ref}],
    roadmap:[{phase:"week1",deliverables:"Confirm service wording and add a single enquiry CTA",owner:"Business owner",kpi:"Qualified enquiries per visit",testTarget:"Establish seven-day baseline"},{phase:"weeks2to3",deliverables:"Test approved campaign and follow-up",owner:"Marketing lead",kpi:"Qualified replies",testTarget:"Measure each channel separately"},{phase:"week4",deliverables:"Compare against baseline and refine",owner:"Business owner",kpi:"Enquiry to booking rate",testTarget:"Retain the best-supported message"}],
    comparisons:hasCompetitors?urls.map((url,i)=>({competitorId:"C"+(i+1),quote:service+" in "+city,observation:"Comparable public service described in "+city,opportunity:"Test a clearer enquiry action",evidenceIds:["C"+(i+1)]})):[],
    samples:[
      {title:"Service introduction",objective:"Qualified new enquiries",channel:"Social",audience:"New buyers",offer:service,post:"Looking for "+service+"? Tell our team what you need and we can discuss the next step.",visual:"Show the actual service in a photograph",cta:"Request an enquiry"},
      {title:"Follow-up question",objective:"Reconnect with prior contacts",channel:"Email",audience:"Permissioned existing contacts",offer:"A conversation about requirements",post:"Still considering your options? Reply with your questions and tell us what would help you decide.",visual:"Plain text message",cta:"Reply to the team"},
      {title:"Explain the process",objective:"Reduce hesitation",channel:"Website announcement",audience:"Visitors comparing providers",offer:"Confirm the next step",post:"Not sure where to start? Share your requirements. We will explain what is possible and confirm availability before you commit.",visual:"Simple service process diagram",cta:"Explore the next step"}
    ].map(c=>({...c,checks:["Confirm availability and offer before use"],evidenceIds:[badEvidence?"MadeUp":src]})),
    limitations:"The public evidence is limited; proposed tests are not measured results.",needsReview:false
  };
}
function transportFactory({slug,city,service,noWebsite=false,badEvidence=false,rejectReview=false,needle=null,missingSearch=false,archetype="local",scope="local",noCompetitors=false,omitLocation=false}){
 const calls=[];const urls=[1,2,3].map(n=>"https://competitor"+n+".example.net/");
 const transport=async req=>{
  calls.push(req);const stage=req.text.format.name;
  let value,search=false;
  const quote=service+" in "+city;
  if(stage==="audit_profile") {
    assert.equal(req.model,Managed.MODELS.audit);
    value={name:noWebsite?"":"Example "+slug,location:omitLocation?"":city,nicheSlug:slug,businessType:service,archetype,scope,language:"English",classificationEvidence:noWebsite?[]:[{id:"B1",quote}],serviceEvidence:noWebsite?[]:[{id:"B1",quote}],locationEvidence:noWebsite||omitLocation?[]:[{id:"B1",quote}],reviewNeeded:rejectReview};
  }else if(stage==="audit_search"){
    search=true;assert.equal(req.model,Managed.MODELS.audit);
    assert.equal(req.max_tool_calls,6);
    value={candidates:noCompetitors?[]:urls.map((url,i)=>({name:"Competitor "+(i+1),url}))};
  }else if(stage==="audit_report"){
    assert.equal(req.model,Managed.MODELS.audit);
    const src=noWebsite?"C1":"B1";
    value=makeReport({service,city,src,quote,urls,noWebsite,badEvidence,hasCompetitors:!noCompetitors});

  }else if(stage==="audit_review"){assert.equal(req.model,Managed.MODELS.review);value={accepted:!rejectReview,reason:"Fixture review"};}
  else throw Error("unexpected "+stage);
  if(needle)needle(req);
  return {status:"completed",usage:{input_tokens:1000,output_tokens:100,input_tokens_details:{cached_tokens:500}},output:[...(search&&!missingSearch?[{type:"web_search_call",action:{sources:urls.map(url=>({url}))}}]:[]),{type:"message",content:[{type:"output_text",text:JSON.stringify(value),annotations:search&&!missingSearch?urls.map(url=>({type:"url_citation",url})):[]}]}]};
 };
 const fetchCompetitor=async url=>({url,html:"<title>Competitor "+url+"</title><h1>"+service+" in "+city+"</h1><p>We offer "+service+" in "+city+". Contact our team for a clear quote, the booking procedure and further information about service options.</p>"});
 return {transport,fetchCompetitor,calls};
}
test("seven cross-niche fixture pipelines use Sol and independent public evidence; cache eligible",async()=>{
 for(const [original,city,service] of examples){
  const slug=nicheBy(original);assert.ok(slug);
  const f=fixture(slug,city,service);
  const audit=CariFive.createAudit({catalogue,url:f.url,addonSlug:slug,retrieved:f,verifiedNicheSlug:slug}).audit;
  const t=transportFactory({slug,city,service});
  const result=await Managed.generate({body:{url:f.url,businessType:slug},audit,retrieved:f,catalogue,...t});
  assert.equal(result.samples.length,3);
  assert.equal(result.competitors.length,3);
  assert.equal(result.profile.nicheSlug,slug);
  assert.equal(result.summary.executiveVersion,"executive-audit-v2");
  assert.deepEqual(result.summary.sections.slice(0,5).map(s=>s.id),["executive","positioning","diagnostic","channels","roadmap"]);
  assert.ok(result.detailed.words>result.summary.words/2);
  assert.equal(result.usage.searches,1);
  if(process.env.CARIFIVE_QA_DIR&&original==="hvac") {
    const target=process.env.CARIFIVE_QA_DIR, css=fs.readFileSync(path.join(__dirname,"../journey/document.css"),"utf8");
    fs.mkdirSync(target,{recursive:true});
    for(const kind of ["summary","detailed"])fs.writeFileSync(path.join(target,kind+".html"),CariFive.documentFile(result[kind],css));
    fs.writeFileSync(path.join(target,"audit.json"),JSON.stringify({...audit,summary:result.summary,detailed:result.detailed,managed:{...result,status:"complete"}}));
  }

  assert.ok(result.samples.every(c=>c.sources.includes(f.url)));
  assert.ok(t.calls.every(c=>c.store===false));
  assert.match(CariFive.documentHtml(result.summary),/Commercial positioning.*<table class="strategy-table"/s);
  assert.doesNotMatch(CariFive.documentHtml(result.summary),/Public-evidence summary|raw crawl log/);
 }
});
test("reject invented source IDs, unavailable search, and failed Astra review; never mark complete",async()=>{
 const [slug,city,service]=examples[0];const f=fixture(slug,city,service);
 const audit=CariFive.createAudit({catalogue,url:f.url,addonSlug:slug,retrieved:f}).audit;
 for(const opts of [{badEvidence:true},{rejectReview:true},{missingSearch:true}]){
  const t=transportFactory({slug,city,service,...opts});
  await assert.rejects(Managed.generate({body:{url:f.url,businessType:slug},audit,retrieved:f,catalogue,...t}));
 }
});
test("no website is market research, never fabricated own business facts",async()=>{
 const [slug,city,service]=examples[2];
 const body={noWebsite:true,businessType:slug,city};
 const audit=CariFive.createAudit({catalogue,noWebsite:true,addonSlug:slug,city}).audit;
 const t=transportFactory({slug,city,service,noWebsite:true});
 const result=await Managed.generate({body,audit,retrieved:null,catalogue,...t});
 assert.equal(result.profile.name,"");
 assert.equal(result.profile.serviceEvidence.length,0);
 assert.equal(result.competitors.length,3);
});
test("async web journey, cache isolation, no model rerun and private confirmation separated",async()=>{
 const [slug,city,service]=examples[0];const f=fixture(slug,city,service);
 const t=transportFactory({slug,city,service});
 process.env.CARIFIVE_MANAGED_AI="1";
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"carifive-managed-"));
 const app=createApp({dataDir:dir,openSite:async()=>f,auditTransport:t.transport,fetchCompetitor:t.fetchCompetitor});
 await new Promise(r=>app.listen(0,"127.0.0.1",r));
 const base="http://127.0.0.1:"+app.address().port;
 const send=async(method,url,body)=>{const r=await fetch(base+url,{method,headers:{"content-type":"application/json"},body:body?JSON.stringify(body):undefined});return {status:r.status,json:await r.json()};};
 try{
  const created=await send("POST","/api/audits",{url:f.url,businessType:slug});
  assert.equal(created.status,202);
  let finished;for(let i=0;i<50;i++){finished=await send("GET","/api/audit-jobs/"+created.json.jobId);if(finished.status!==202)break;await new Promise(r=>setTimeout(r,10));}
  assert.equal(finished.status,201,JSON.stringify(finished.json));
  assert.equal(finished.json.audit.managed.samples.length,3);
  assert.equal(finished.json.cacheHit,false);
  const num=t.calls.length;
  const saved=await send("POST","/api/audits/"+finished.json.id+"/checklist",{setup:{goal:"launch",tone:"executive",channels:["social","offer"],note:"PRIVATE GOAL"}});
  assert.equal(saved.status,200);
  assert.equal(app.store.load("audit",finished.json.id).brandProfile.goals,"Launch a new offer");
  assert.equal(app.store.load("audit",finished.json.id).brandProfile.smartSetup.note,"PRIVATE GOAL");
  assert.equal(saved.json.checklist.answers.businessName,"Example "+slug);
  assert.deepEqual(saved.json.checklist.answers.smartSetup.channels,["social","offer"]);
  const plan=await send("POST","/api/audits/"+finished.json.id+"/brief");
  assert.equal(plan.status,200);assert.equal(plan.json.brief.goals,"Launch a new offer");assert.match(plan.json.brief.how.join(" "),/PRIVATE GOAL/);assert.doesNotMatch(plan.json.brief.how.join(" "),/Prepare targeted follow-up email/);
  const cached=await send("POST","/api/audits",{url:f.url,businessType:slug});
  assert.equal(cached.status,201);assert.equal(cached.json.cacheHit,true);assert.notEqual(cached.json.id,finished.json.id);assert.notEqual(cached.json.audit.id,finished.json.audit.id);
  assert.equal(t.calls.length,num);assert.doesNotMatch(JSON.stringify(cached.json),/PRIVATE GOAL|PRIVATE CORRECTION/);
  assert.equal((await send("GET","/api/byot/"+cached.json.id)).status,410);
  assert.equal(Managed.cached(app.store,Managed.cacheKey({url:f.url,businessType:slug}),Date.now()+8*86400000),null);
  const exposed=await fetch(base+"/.env");assert.equal(exposed.status,404);
 }finally{await new Promise(r=>app.close(r));app.store.close();fs.rmSync(dir,{recursive:true,force:true});delete process.env.CARIFIVE_MANAGED_AI;}
});

test("nonlocal B2B and e-commerce need no city or local-retail checks; unlisted niche remains general",async()=>{
 for(const archetype of ["b2b","ecommerce","hospitality","regulated","other"]) {
  const slug="general",city="Online",service=archetype+" specialist offer",f=fixture(slug,city,service);
  const audit=CariFive.createAudit({catalogue,url:f.url,retrieved:f}).audit;
  const t=transportFactory({slug,city,service,archetype,scope:"unknown",omitLocation:true,noCompetitors:true});
  const result=await Managed.generate({body:{url:f.url},audit,retrieved:f,catalogue,...t});
  assert.equal(result.profile.archetype,archetype);assert.equal(result.profile.nicheSlug,"general");assert.equal(result.profile.location,"");
  assert.equal(result.competitors.length,0);assert.match(CariFive.documentHtml(result.summary),/Independent comparable offers could not be established/);
  const profileCall=t.calls.find(c=>c.text.format.name==="audit_profile");assert.match(profileCall.input[0].content,/Classify the business archetype BEFORE/);
 }
});
