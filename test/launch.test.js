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
 // The internal legacy helper remains for existing customers; public journey is PDF-only.
 const html=fs.readFileSync(path.join(__dirname,"../index.html"),"utf8");
 assert.match(html,/Generate Free Executive Report \(PDF\)/);
 assert.doesNotMatch(html,/Generate My Plan|upload-checklist|download-checklist|mode=no-website/);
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
  const page=await fetch(origin+"/checklist/",{redirect:"manual"});assert.equal(page.status,302);assert.equal(page.headers.get("location"),"/");
  const result=await fetch(origin+"/api/executive-reports",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({url:"https://example.test/"})});
  assert.equal(result.status,503);assert.equal((await result.json()).error,"audit-not-ready");
 }finally{await new Promise(r=>app.close(r));app.store.close();fs.rmSync(dir,{recursive:true,force:true});for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
});

test("first-principles payer, mechanism and playbook evidence cannot be substituted",()=>{
 const quote="Custom welcome cards for boutique hotel operators";const evidence=[{id:"B1",text:quote}];
 const model={buyerType:"b2b",businessRole:"vendor-or-platform",economicBuyer:"Hotel operators",endUser:"Hotel guests",productMechanism:"Custom welcome cards",revenueMechanism:"Pricing not established",payerEvidence:[{id:"B1",quote}],mechanismEvidence:[{id:"B1",quote}],playbookFit:"mismatch",playbookRationale:"The buyer is the operator rather than the guest"};
 const profile={archetype:"b2b",nicheSlug:"hotels-accommodation",businessModel:model};
 assert.equal(E.validateBusinessModel(profile,evidence),true);
 assert.equal(E.validateBusinessModel({...profile,archetype:"hospitality"},evidence),false);
 assert.equal(E.validateBusinessModel({...profile,businessModel:{...model,payerEvidence:[]}},evidence),false);
 assert.equal(E.validateBusinessModel({...profile,businessModel:{...model,mechanismEvidence:[{id:"B1",quote:"Invented claim"}]}},evidence),false);
 assert.equal(E.validateBusinessModel({...profile,businessModel:{...model,buyerType:"unknown",playbookFit:"aligned"}},evidence),false);
 assert.equal(E.validateBuyerAlignment({matrix:[{segment:"Hotel operators"}],icp:[{buyer:"Hotel general manager"}],samples:[{audience:"Hotel operators"}]},profile),true);
 assert.equal(E.validateBuyerAlignment({matrix:[{segment:"Hotel operators"}],samples:[{audience:"Hotel guests"}]},profile),false);
 const {EDITORIAL}=require("../server/executive-pdf");
 assert.deepEqual([EDITORIAL.margin,EDITORIAL.body,EDITORIAL.leading,EDITORIAL.sectionGap,EDITORIAL.blockGap,EDITORIAL.heading,EDITORIAL.bodyColor,EDITORIAL.meta,EDITORIAL.teal,EDITORIAL.ruleWeight],[64.8,10,17.2,24,26,"#0F172A","#334155","#64748B","#0D9488",0.5]);
});

test("PDF-first website and description journeys: verified report, minimal gate, actual PDF attachment and activation",async()=>{
 const previous=process.env.NODE_ENV;process.env.NODE_ENV="test";
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"cf-pdf-launch-"));
 const quote="Hotel welcome cards with private video greetings for boutique hotels";
 const website="https://vendor.example/";
 const calls=[],mail=[];
 const claim=(title,statement)=>({title,statement,detail:"Confirm actual response and service scope before scaling.",evidenceQuotes:[{id:"B1",quote}]});
 const transport=async request=>{
  calls.push(request);
  const stage=request.text.format.name,data=JSON.parse(request.input[1].content);
  let value;
  if(stage==="audit_profile")value={name:data.noWebsite?"":"Example Vendor",nicheSlug:"hotels-accommodation",businessType:"Hotel welcome card platform",archetype:"b2b",scope:"international",location:"",language:"English",serviceEvidence:[{id:"B1",quote}],locationEvidence:[],classificationEvidence:[{id:"B1",quote}],reviewNeeded:false,businessModel:{buyerType:"b2b",businessRole:"vendor-or-platform",economicBuyer:"Boutique hotel operators",endUser:"Hotel guests",productMechanism:"Hotel welcome cards with private video greetings",revenueMechanism:"Pricing and billing terms not established",payerEvidence:[{id:"B1",quote}],mechanismEvidence:[{id:"B1",quote}],playbookFit:"aligned",playbookRationale:"Keywords match a hotel industry label"}};
  else if(stage==="audit_search")value={candidates:[]};
  else if(stage==="audit_report")value={
   executive:{situation:claim("Focus on boutique hotel operators","The offer is hotel welcome cards with private video greetings for boutique hotels; pricing is not established."),complication:claim("Make deployment concrete","The welcome-card concept is described, but the reviewed evidence does not establish a pilot workflow."),resolution:claim("Lead with a concierge pilot","Demonstrate the sample card and test the number of qualified hotel enquiries.")},
   matrix:[{segment:"Boutique hotel general managers",pain:"Personalized arrivals without extra guest administration",mechanism:"Hotel welcome cards with private video greetings",pricing:"Pricing not established",conversion:"Proposed pilot enquiry",detail:"Confirm pilot scope.",evidenceQuotes:[{id:"B1",quote}]}],
   strengths:[claim("Specific buyer","Boutique hotels are explicitly identified."),claim("Tangible keepsake","Welcome cards offer a physical guest touchpoint."),claim("Personal greeting","Private video greetings create a clear experiential use case.")],
   gaps:[{title:"Explain the first use",issue:"A welcome card is offered.",impact:"Prospects need a clear way to assess fit.",fix:"Request a sample welcome card.",detail:"Measure sample-to-pilot rate.",evidenceQuotes:[{id:"B1",quote}]},{title:"Clarify setup",issue:"The supplied evidence does not establish onboarding time.",impact:"Implementation effort may slow hotel decisions.",fix:"See a demonstrable concierge workflow.",detail:"Confirm setup steps with hotel staff.",evidenceQuotes:[{id:"B1",quote}]},{title:"Define the pilot",issue:"Price is not established in the reviewed evidence.",impact:"A buyer needs a bounded starting commitment.",fix:"Ask for a pilot quote.",detail:"Define scope before publishing.",evidenceQuotes:[{id:"B1",quote}]}],
   icp:[{buyer:"Director of Guest Experience",channel:"Relevant direct outreach",hook:"Make a welcome worth replaying.",rationale:"Responsible for arrival experience.",detail:"Test with an independent hotel.",evidenceQuotes:[{id:"B1",quote}]}],
   roadmap:[{phase:"week1",deliverables:"Confirm pilot scope",owner:"Business owner",kpi:"Qualified requests",testTarget:"Establish baseline"},{phase:"weeks2to3",deliverables:"Test sample invitation",owner:"Marketing lead",kpi:"Sample requests",testTarget:"Measure response rate"},{phase:"week4",deliverables:"Refine based on feedback",owner:"Business owner",kpi:"Pilot enquiries",testTarget:"Compare against baseline"}],
   comparisons:[],limitations:data.noWebsite?"Assessment uses requester-stated information. No website reviewed.":"Reviewed public materials are limited. No verified comparable offers were established.",needsReview:false,
   samples:[
    {title:"Reconnect with the concierge",channel:"Customer Follow-Up Email",post:"Hi, we wanted to follow up on your interest in a personalized welcome card. Would a sample help your team assess the guest experience?"},
    {title:"A welcome guests replay",channel:"Social Post",post:"Imagine a guest discovering their own video greeting when they arrive. A hotel welcome card can make the check-in experience feel personal."},
    {title:"Evaluate the concept",channel:"Offer Promo",post:"Explore a sample hotel welcome card for your VIP arrival workflow. Ask about a tailored pilot and confirm the details with our team."}
   ].map(c=>({...c,objective:"Qualified enquiries",audience:"Hotel operators",offer:"Sample card enquiry",visual:"Illustrate the welcome card",cta:"Request a sample",checks:["Confirm availability before use"],evidenceIds:["B1"]}))
  };
  else if(stage==="audit_review")value={accepted:true,reason:"Fixture evidence reviewed"};
  else throw Error(stage);
  return {status:"completed",output:[{type:"message",content:[{type:"output_text",text:JSON.stringify(value)}]}],usage:{input_tokens:100,output_tokens:100}};
 };
 const app=createApp({dataDir:dir,openSite:async()=>({pages:[{url:website,title:"Example Vendor",description:quote,paragraphs:[quote+". Contact us to enquire."]}]}),auditTransport:transport,reportMailTransport:{sendMail:async message=>{mail.push(message);if(message.to==="failed@example.test")throw Error("SMTP fixture failure");return {accepted:[message.to]};}}});
 await new Promise(resolve=>app.listen(0,"127.0.0.1",resolve));
 const origin="http://127.0.0.1:"+app.address().port;
 const request=async(method,url,body)=>{const response=await fetch(origin+url,{method,headers:{"content-type":"application/json"},body:body?JSON.stringify(body):undefined,redirect:"manual"});return {status:response.status,headers:response.headers,data:response.headers.get("content-type")?.includes("json")?await response.json():Buffer.from(await response.arrayBuffer())};};
 try {
  const page=await request("GET","/");assert.equal(page.status,200);
  const html=page.data.toString();assert.match(html,/id="website-report"/);assert.match(html,/id="description-report"/);assert.match(html,/Crafting your executive PDF/);assert.match(html,/Download Executive PDF/);
  const gate=html.match(/<form id="report-contact"[\s\S]*?<\/form>/)[0];assert.deepEqual([...gate.matchAll(/name="([^"]+)"/g)].map(m=>m[1]),["name","email"]);assert.doesNotMatch(html,/mode=no-website|Download\/Upload checklist|McKinsey|name="phone"|name="position"|name="company"/);
  for(const old of ["/intake/","/intake/?mode=no-website","/intake/other","/audit/","/checklist/","/consulting-brief/","/start/"]){const red=await request("GET",old);assert.equal(red.status,302);assert.equal(red.headers.get("location"),"/");}
  assert.equal((await request("POST","/api/executive-reports",{url:website,description:quote})).status,400);
  for(const [i,input] of [{url:website},{description:quote+". We serve independent properties."}].entries()){
   const start=await request("POST","/api/executive-reports",input);assert.equal(start.status,202,JSON.stringify(start.data));const id=start.data.reportId,endpoint="/api/executive-reports/"+id;
   let status;for(let attempt=0;attempt<200;attempt++){status=await request("GET",endpoint);if(status.status!==202)break;await new Promise(r=>setTimeout(r,15));}
   assert.equal(status.status,200,JSON.stringify(status.data));assert.deepEqual(status.data,{status:"ready"});
   assert.equal((await request("GET",endpoint+"/download")).status,403);
   assert.equal((await request("POST",endpoint+"/delivery",{name:"",email:"no"})).status,400);
   const email=i?"failed@example.test":"reader@example.test",contact={name:"Test Reader",email};
   const delivered=await request("POST",endpoint+"/delivery",contact);assert.equal(delivered.status,200);
   assert.equal(delivered.data.emailSent,!i);
   const download=await request("GET",delivered.data.downloadUrl);assert.equal(download.status,200);assert.equal(download.headers.get("content-type"),"application/pdf");assert.equal(download.data.subarray(0,5).toString(),"%PDF-");assert.ok(download.data.length>5000);
   const pdfFile=path.join(dir,"editorial-"+i+".pdf");fs.writeFileSync(pdfFile,download.data);
   const extract=require("node:child_process").spawnSync("pdftotext",["-layout",pdfFile,"-"],{encoding:"utf8"});
   if(extract.status===0){
    const pages=extract.stdout.split("\f").filter(t=>t.trim());
    assert.ok(pages.length>=5&&pages.every(t=>t.trim().length>180),"No blank or CTA-only pages");
    assert.match(extract.stdout,/Economic buyer: Boutique hotel operators/);
    assert.match(extract.stdout,/End user: Hotel guests/);
    assert.match(extract.stdout,/Product mechanism: Hotel welcome cards/);
    assert.match(pages.at(-1),/\$179 \/ month/);assert.match(pages.at(-1),/\$1,611\/year/);assert.match(pages.at(-1),/Activate your Growth Plan/);
    assert.doesNotMatch(extract.stdout,/McKinsey|Bain & Company|Boston Consulting Group/);
   }
   assert.deepEqual(mail[i].attachments[0].content,download.data);assert.equal(mail[i].to,email);assert.match(mail[i].subject,/Executive Growth Report/);
   if(process.env.CARIFIVE_QA_DIR){fs.mkdirSync(process.env.CARIFIVE_QA_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.CARIFIVE_QA_DIR,(i?"description":"website")+".pdf"),download.data);}
   if(!i){await request("POST",endpoint+"/delivery",contact);assert.equal(mail.length,1);}
   assert.equal((await request("POST",endpoint+"/delivery",{name:"Another reader",email:"other@example.test"})).status,409);
   assert.equal((await request("GET",endpoint+"/activation")).data.foundation,!!i);
   const activate=await request("POST",endpoint+"/activation",{plan:i?"foundation":"monthly"});assert.deepEqual(activate.data,{status:"requested",paymentCollected:false});
   assert.equal(app.store.load("executive-report-activation",id).currency,"USD");
  }
  assert.equal(mail.length,2);
  assert.ok(calls.every(c=>!JSON.stringify(c).includes("reader@example.test")&&!JSON.stringify(c).includes("Test Reader")));
  assert.ok(calls.some(c=>JSON.parse(c.input[1].content).ownerDescription?.includes("We serve independent properties")));
  const profileRequests=calls.filter(c=>c.text.format.name==="audit_profile");
  assert.ok(profileRequests.every(c=>c.text.format.schema.properties.businessModel&&/who actually pays/i.test(c.input[0].content)));
  for(const req of calls.filter(c=>c.text.format.name==="audit_report")){
   const data=JSON.parse(req.input[1].content);
   assert.equal(data.playbook,null);assert.equal(data.profile.nicheSlug,"general");assert.equal(data.profile.businessModel.playbookFit,"mismatch");assert.equal(data.profile.businessModel.buyerType,"b2b");assert.equal(data.profile.businessModel.endUser,"Hotel guests");
   assert.match(req.input[0].content,/paying customer/);
  }
  assert.equal((await request("POST","/api/executive-reports",{url:"https://another.example/"})).status,429);
  // Render a deliberately long two-track report (hotel and airline buyers),
  // exercising wrapped table cells and multi-page draft content.
  const source=(await transport({text:{format:{name:"audit_report"}},input:[{},{content:JSON.stringify({noWebsite:false})}]})).output[0].content[0].text;
  const longReport=JSON.parse(source);
  longReport.matrix.push({...longReport.matrix[0],segment:"Airline customer experience and baggage directors",pain:"A delayed baggage update should communicate an honest next step without promising an unsupported recovery time.",mechanism:"Personal video and a printed QR keepsake card. ".repeat(18),conversion:"Request a single-station pilot"});
  longReport.samples[1].post+=" "+("The airport recovery team can review the greeting in a browser before it is sent to the passenger; verify the delivery workflow and permission for each message. ").repeat(8)+" END OF LONG SAMPLE.";
  const {renderExecutivePdf}=require("../server/executive-pdf");
  const stressBytes=await renderExecutivePdf({reviewed:true,report:longReport,profile:{name:"Two-track QA vendor",businessType:"Guest and passenger recovery vendor",archetype:"b2b",nicheSlug:"general"},sources:[{id:"B1",title:"Fixture source",url:"https://vendor.example/"}]},{reportId:"report_"+"a".repeat(32),noWebsite:false});
  assert.equal(stressBytes.subarray(0,5).toString(),"%PDF-");
  const stressFile=path.join(dir,"multi-track.pdf");fs.writeFileSync(stressFile,stressBytes);
  if(process.env.CARIFIVE_QA_DIR)fs.writeFileSync(path.join(process.env.CARIFIVE_QA_DIR,"multi-track.pdf"),stressBytes);
  const stressText=require("node:child_process").spawnSync("pdftotext",["-layout",stressFile,"-"],{encoding:"utf8"});
  if(stressText.status===0){
   const pages=stressText.stdout.split("\f").filter(t=>t.trim());
   assert.match(stressText.stdout,/END OF LONG SAMPLE/);
   assert.match(pages.at(-1),/Activate your Growth Plan/);
   assert.match(pages.at(-1),/\$179 \/ month/);
  }
  // Optional native browser QA with real Chromium and fixture-only AI/SMTP.
  if(process.env.CARIFIVE_BROWSER_QA_DIR){
   const qa=process.env.CARIFIVE_BROWSER_QA_DIR;
   const {chromium}=require(path.join(qa,"node_modules/playwright-core"));
   const binary=(await import(require.resolve("@sparticuz/chromium",{paths:[qa]}))).default;
   const browser=await chromium.launch({executablePath:await binary.executablePath(),args:binary.args,headless:true});
   const browserDir=fs.mkdtempSync(path.join(os.tmpdir(),"cf-browser-pdf-"));
   const browserApp=createApp({dataDir:browserDir,openSite:async()=>({pages:[{url:website,title:"Example Vendor",description:quote,paragraphs:[quote+". Contact us to enquire."]}]}),auditTransport:transport,reportMailTransport:{sendMail:async m=>({accepted:[m.to]})},reportPublicOrigin:origin});
   await new Promise(resolve=>browserApp.listen(0,"127.0.0.1",resolve));
   const ui="http://127.0.0.1:"+browserApp.address().port;
   try{
    for(const [i,viewport] of [{width:1366,height:900},{width:390,height:844}].entries()){
     const page=await browser.newPage({viewport,acceptDownloads:true});
     await page.goto(ui);
     assert.equal(await page.locator("#report-options form").count(),2);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await page.screenshot({path:path.join(process.env.CARIFIVE_QA_DIR,"entry-"+i+".png"),fullPage:false});
     if(i)await page.locator("#business-description").fill(quote+". We serve independent properties.");
     else await page.locator("#website-url").fill(website);
     await page.locator(i?"#description-report button":"#website-report button").click();
     await page.locator("#report-progress").waitFor({state:"visible"});
     await page.locator("#report-gate").waitFor({state:"visible",timeout:20000});
     assert.equal(await page.locator("#report-gate input:visible").count(),2);
     assert.equal(await page.locator("#examples").isVisible(),false);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
     await page.screenshot({path:path.join(process.env.CARIFIVE_QA_DIR,"gate-"+i+".png"),fullPage:false});
     await page.locator("#report-name").fill("Browser fixture");
     await page.locator("#report-email").fill("browser@example.test");
     await page.locator("#report-contact button").click();
     await page.locator("#report-download").waitFor({state:"visible"});
     assert.match(await page.locator("#email-status").innerText(),/Sent to your email/);
     const download=page.waitForEvent("download");
     await page.locator("#report-download").click();
     const file=await download;
     assert.equal(file.suggestedFilename(),"CariFive-Executive-Growth-Report.pdf");
     await file.saveAs(path.join(process.env.CARIFIVE_QA_DIR,"browser-"+i+".pdf"));
     await page.close();
    }
   }finally{await browser.close();await new Promise(r=>browserApp.close(r));browserApp.store.close();fs.rmSync(browserDir,{recursive:true,force:true});}
  }

 }finally{await new Promise(r=>app.close(r));app.store.close();fs.rmSync(dir,{recursive:true,force:true});if(previous===undefined)delete process.env.NODE_ENV;else process.env.NODE_ENV=previous;}
});


test("all public pages share the report-first shell; FAQ and legal routes are live locally",async()=>{
 const {HEADER,FOOTER,CSS}=require("../content/site-shell");
 const root=path.join(__dirname,".."),dir=fs.mkdtempSync(path.join(os.tmpdir(),"cf-shell-"));
 const app=createApp({dataDir:dir});await new Promise(r=>app.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+app.address().port;
 const pages=["/","/faq/","/imprint/","/privacy/","/terms/","/activate/","/find-your-business/","/onboarding/","/kit/"];
 function walk(folder){for(const x of fs.readdirSync(folder,{withFileTypes:true})){const p=path.join(folder,x.name);if(x.isDirectory())walk(p);else if(x.name==="index.html")pages.push("/"+path.relative(root,path.dirname(p)).split(path.sep).join("/")+"/");}}
 walk(path.join(root,"industries"));
 try{
  for(const url of pages){
   const res=await fetch(origin+url,{redirect:"manual"});assert.equal(res.status,200,url);const html=await res.text();
   assert.ok(html.includes(HEADER),url+" header");assert.ok(html.includes(FOOTER),url+" footer");assert.ok(html.includes(CSS),url+" stylesheet");
   assert.doesNotMatch(html,/href=["'](?:https:\/\/carifive\.de)?\/(?:intake|audit|checklist|consulting-brief|start|chat|contact)(?:\/|\?)/i,url+" legacy entry link");
  }
  for(const url of ["/faq","/imprint","/privacy","/terms"]){const response=await fetch(origin+url,{redirect:"manual"});assert.equal(response.status,200,url);}
  assert.equal((await fetch(origin+"/site-shell.css")).status,200);
  const faq=await (await fetch(origin+"/faq/")).text(),schema=JSON.parse(faq.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  const answers=[...faq.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)];
  const plain=v=>v.replace(/<[^>]*>/g,"").replace(/&amp;/g,"&").replace(/&#x27;|&#39;/g,"'").replace(/&quot;/g,'"').trim();
  assert.equal(answers.length,10);
  for(const [i,a] of answers.entries())assert.equal(plain(a[2]),schema.mainEntity[i].acceptedAnswer.text);
  assert.match(schema.mainEntity[1].acceptedAnswer.text,/first-principles comprehension/);
  assert.match(schema.mainEntity[3].acceptedAnswer.text,/58 industry playbooks across 6 sectors/);
  assert.match(schema.mainEntity[6].acceptedAnswer.text,/website URL or a few sentences/);
  assert.match(schema.mainEntity[8].acceptedAnswer.text,/download in your browser and delivery to your inbox/);
  const privacy=await (await fetch(origin+"/privacy/")).text(),collect=privacy.match(/<h2>What we collect<\/h2>([\s\S]*?)<h2>/)[1];
  assert.match(collect,/website URL or business description/);assert.match(collect,/contact name and email/);assert.doesNotMatch(collect,/\bphone\b|\btrade\b|\bcity\b|business name/);
  const imprint=await (await fetch(origin+"/imprint/")).text();assert.match(imprint,/for growing businesses/);assert.match(imprint,/href="\/">Open the Executive Growth Report/);
  const homepage=await (await fetch(origin+"/")).text();assert.match(homepage,/id="pricing"/);assert.match(homepage,/id="executive-report"/);
 }finally{await new Promise(r=>app.close(r));app.store.close();fs.rmSync(dir,{recursive:true,force:true});}
});
