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
function doc(wordCount,evidence,prefix,quote) {
 const sections=[];
 for(let i=0;i<5;i++){
  const paragraphs=[];
  for(let j=0;j<4;j++){
   // Deliberately synthetic assertions to exercise structure/pagination, never real output.
   const word=Math.ceil(wordCount/20);
   paragraphs.push({kind:"observation",text:prefix+" section "+i+" paragraph "+j+" "+Array.from({length:word},(_,k)=>"fixture"+i+"_"+j+"_"+k).join(" "),evidenceIds:[evidence],evidenceQuotes:[{id:evidence,quote}]});
  }
  sections.push({heading:prefix+" "+i,paragraphs});
 }
 return {sections};
}
function transportFactory({slug,city,service,noWebsite=false,badEvidence=false,rejectReview=false,needle=null,missingSearch=false}){
 const calls=[];const urls=[1,2,3].map(n=>"https://competitor"+n+".example.net/");
 const transport=async req=>{
  calls.push(req);const stage=req.text.format.name;
  let value,search=false;
  const quote=service+" in "+city;
  if(stage==="audit_profile") {
    assert.equal(req.model,Managed.MODELS.audit);
    value={name:noWebsite?"":"Example "+slug,location:city,nicheSlug:slug,language:"English",serviceEvidence:noWebsite?[]:[{id:"B1",quote}],locationEvidence:noWebsite?[]:[{id:"B1",quote}],reviewNeeded:rejectReview};
  }else if(stage==="audit_search"){
    search=true;assert.equal(req.model,Managed.MODELS.audit);
    assert.equal(req.max_tool_calls,6);
    value={candidates:urls.map((url,i)=>({name:"Competitor "+(i+1),url}))};
  }else if(stage==="audit_report"){
    assert.equal(req.model,Managed.MODELS.audit);
    const src=noWebsite?"C1":"B1";
    value={summary:doc(1250,src,"Summary",quote),detailed:doc(3450,src,"Detailed",quote),comparisons:urls.map((url,i)=>({competitorId:"C"+(i+1),quote:service+" in "+city,observation:"Competing public service in "+city,opportunity:"Show how to enquire",evidenceIds:["C"+(i+1)]})),issues:[],samples:[1,2,3].map(i=>({title:"Campaign "+i,objective:"New enquiries "+i,channel:"Facebook",audience:"Local customers",offer:service,post:"Looking for "+service+" in "+city+"? Contact us to discuss your requirements. Campaign "+i,visual:"Make the actual service clear in a photograph",cta:"Request an appointment",checks:["Confirm availability"],evidenceIds:[badEvidence?"MadeUp":src]})),needsReview:rejectReview};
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
  assert.ok(result.summary.words>=1100&&result.detailed.words>=3200);
  assert.equal(result.usage.searches,1);
  assert.ok(result.samples.every(c=>c.sources.includes(f.url)));
  assert.ok(t.calls.every(c=>c.store===false));
  assert.match(Marketing.sampleHtml({...audit,managed:{...result,status:"complete"}}),/Visual:.*CTA:/);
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
  const saved=await send("POST","/api/audits/"+finished.json.id+"/checklist",{answers:{businessName:"PRIVATE CORRECTION",geography:city,goals:"PRIVATE GOAL",corrections:{}}});
  assert.equal(saved.status,200);
  assert.equal(app.store.load("audit",finished.json.id).brandProfile.goals,"PRIVATE GOAL");
  const cached=await send("POST","/api/audits",{url:f.url,businessType:slug});
  assert.equal(cached.status,201);assert.equal(cached.json.cacheHit,true);assert.notEqual(cached.json.id,finished.json.id);assert.notEqual(cached.json.audit.id,finished.json.audit.id);
  assert.equal(t.calls.length,num);assert.doesNotMatch(JSON.stringify(cached.json),/PRIVATE GOAL|PRIVATE CORRECTION/);
  assert.equal((await send("GET","/api/byot/"+cached.json.id)).status,410);
  assert.equal(Managed.cached(app.store,Managed.cacheKey({url:f.url,businessType:slug}),Date.now()+8*86400000),null);
  const exposed=await fetch(base+"/.env");assert.equal(exposed.status,404);
 }finally{await new Promise(r=>app.close(r));app.store.close();fs.rmSync(dir,{recursive:true,force:true});delete process.env.CARIFIVE_MANAGED_AI;}
});
