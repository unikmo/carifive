"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const C=require("../journey/engine"),M=require("../journey/marketing"),E=require("../server/executive-audit"),Managed=require("../server/managed-audit");
const {readPage}=require("../server/read-page"),{createApp}=require("../server/index"),catalogue=require("../catalogue.json");
const base=C.createAudit({catalogue,url:"https://vendor.example/",verifiedNicheSlug:"general",verifiedBusinessType:"VIP keepsake platform",verifiedArchetype:"b2b",skipDocuments:true}).audit;
base.prefillName="Example Vendor";
base.managed={version:E.VERSION,profile:{name:"Example Vendor",businessType:"VIP keepsake platform",archetype:"b2b",location:""},strategy:{executive:{situation:{statement:"B2B hotel supplier."},complication:{statement:"Unclear pilot path."}},gaps:[{title:"Make pilot clearer",fix:"Request a pilot sample"}],icp:[{buyer:"Hotel GM",hook:"A welcome guests keep"}]}};
test("read-only detected identity and exactly the requested setup choices",()=>{
 const model=C.smartSetupFromAudit(base);
 assert.equal(model.businessName,"Example Vendor");assert.equal(model.archetype,"B2B Platform");assert.equal(model.niche,"VIP keepsake platform");
 assert.equal(Object.keys(model.goals).length,4);assert.equal(Object.keys(model.tones).length,3);assert.equal(Object.keys(model.channels).length,3);
 const valid=C.submitSmartSetup(base,{goal:"reengage",tone:"warm",channels:["followup"],note:"Avoid discounts",businessName:"Injected name"});
 assert.equal(valid.submission.answers.businessName,"Example Vendor");assert.equal(valid.submission.answers.goals,"Re-engage past customers");
 const brief=C.briefFromSubmission(base,valid.submission).brief;
 assert.equal(brief.brandTone,"Warm & approachable");assert.deepEqual(brief.channels,["Customer follow-up emails"]);assert.match(brief.how.join(" "),/Avoid discounts/);assert.doesNotMatch(brief.how.join(" "),/Prepare social drafts/);
 assert.equal(C.submitSmartSetup(base,{goal:"other",tone:"direct",channels:["social"]}).error,"choose-goal-tone");
 assert.equal(C.submitSmartSetup(base,{goal:"leads",tone:"direct",channels:[]}).error,"invalid-channels");
 assert.equal(C.submitSmartSetup(base,{goal:"leads",tone:"direct",channels:["social","social"]}).error,"invalid-channels");
 assert.equal(C.submitSmartSetup(base,{goal:"leads",tone:"direct",channels:["social"],note:"x".repeat(241)}).error,"invalid-note");
 for(const goal of ["leads","reengage","launch","authority"])assert.ok(C.submitSmartSetup(base,{goal,tone:"executive",channels:["followup","social","offer"]}).submission);
 const code=fs.readFileSync(path.join(__dirname,"../checklist/checklist.js"),"utf8");
 assert.match(code,/Generate My Plan/);assert.doesNotMatch(code,/correction-|upload-checklist|download-checklist/);
});
test("primary-content extraction deduplicates URLs and removes header, menu, footer and cookies",()=>{
 const html='<html><title>Vendor</title><header><nav>Unrelated menu title</nav></header><main><header><h1>Bespoke welcome cards for hotels</h1></header><div class="cookie-banner"><p>We use cookies for our website and our advertisements.</p></div><p>We provide hotel-branded keepsake cards for VIP arrivals and personal videos.</p><a href="/contact">Request a sample</a></main><footer><p>Unrelated footer dump with a long boilerplate phrase.</p></footer></html>';
 const page=readPage(html,"https://example.com/");
 const evidence=Managed.publicEvidence([page,{...page,url:"https://www.example.com/?utm_source=x"},{...page,url:"https://example.com/index.html"}],"B");
 assert.equal(evidence.length,1);assert.match(evidence[0].text,/Bespoke welcome cards for hotels/);assert.match(evidence[0].text,/VIP arrivals/);assert.doesNotMatch(evidence[0].text,/Unrelated menu|Unrelated footer|We use cookies/);
});
test("production never serves a raw-evidence report when the quality provider is disabled",async()=>{
 const prev={NODE_ENV:process.env.NODE_ENV,CARIFIVE_MANAGED_AI:process.env.CARIFIVE_MANAGED_AI};process.env.NODE_ENV="production";process.env.CARIFIVE_MANAGED_AI="0";
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cf-executive-launch-")),app=createApp({dataDir:dir});
 await new Promise(resolve=>app.listen(0,"127.0.0.1",resolve));
 try{
  const origin="http://127.0.0.1:"+app.address().port;
  const page=await fetch(origin+"/checklist/");assert.equal(page.status,200);assert.match(await page.text(),/Smart setup/);
  const result=await fetch(origin+"/api/audits",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({url:"https://example.test/"})});
  assert.equal(result.status,503);assert.equal((await result.json()).error,"audit-not-ready");
 }finally{await new Promise(r=>app.close(r));app.store.close();fs.rmSync(dir,{recursive:true,force:true});for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});
