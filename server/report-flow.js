"use strict";
const crypto=require("node:crypto");
const Managed=require("./managed-audit");
const Mail=require("./report-mail");
const {renderExecutivePdf}=require("./executive-pdf");
const DAY=86400000,WEEK=7*DAY;
const token=prefix=>prefix+crypto.randomBytes(16).toString("hex");
const emailTest=/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/;
const errors={
 "invalid-entry":"Enter a website URL or describe your business in a few sentences.",
 "audit-not-ready":"Your Executive Growth Report couldn't be completed. Please try again later.",
 "audit-limit":"Today's free report limit has been reached. Try again tomorrow.",
 "audit-busy":"The report service is busy. Please try again shortly.",
 "invalid-contact":"Enter your name and a valid email address."
};
function normalize(body){
 if(!body||typeof body!=="object")return null;
 const description=typeof body.description==="string"?body.description.trim():"";
 const raw=typeof body.url==="string"?body.url.trim():"";
 if(!!raw===!!description)return null;
 if(description){if(description.length<20||description.length>1800||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(description))return null;return {noWebsite:true,description,executivePdf:true};}
 try {if(raw.length>1000)return null;return {url:Managed.normalizeUrl(/^https?:\/\//i.test(raw)?raw:"https://"+raw),executivePdf:true};}catch(_){return null;}
}
function contact(body){
 if(!body||typeof body.name!=="string"||typeof body.email!=="string")return null;
 const name=body.name.trim(),email=body.email.trim().toLowerCase();
 if(!name||name.length>120||/[\u0000-\u001f]/.test(name)||email.length>254||!emailTest.test(email))return null;
 return {name,email};
}
function createReportFlow({store,options,catalogue,openSite,reserveAudit,readJson,send}){
 const active=new Set(),sending=new Set();
 const origin=options.reportPublicOrigin||"https://carifive.de"; // never trust client Host
 const reply=(res,status,code)=>send(res,status,{error:code,message:errors[code]||"Please try again."});
 const ready=r=>r&&r.state==="ready"&&Date.now()-r.createdAt<30*DAY;
 const getBytes=r=>{const file=store.readUpload(r.fileId);return file&&Buffer.from(file.bytes);};
 async function produce(id,body){
   try{
     const cacheKey=body.noWebsite?null:crypto.createHash("sha256").update("executive-pdf-editorial-v2|"+Managed.cacheKey(body)).digest("hex");
     const cached=cacheKey&&store.load("executive-report-cache",cacheKey);
     let result=cached&&Date.now()-cached.createdAt<WEEK?cached.result:null;
     if(!result){
       const retrieved=body.noWebsite?null:await (options.openSite||openSite)(body.url);
       // First model call classifies evidence, not a user-selected trade.
       const audit={url:body.url||"",niche:{slug:"general"}};
       result=await Managed.generate({body,retrieved,audit,catalogue,transport:options.auditTransport,fetchCompetitor:options.fetchCompetitor,onUsage:usage=>store.save("executive-report-usage",token("usage_"),{at:new Date().toISOString(),...usage},id)});
       if(cacheKey)store.save("executive-report-cache",cacheKey,{createdAt:Date.now(),result});
     }
     const bytes=await renderExecutivePdf(result,{reportId:id,noWebsite:!!body.noWebsite,origin});
     if(bytes.subarray(0,5).toString()!=="%PDF-"||bytes.length<2000)throw Error("pdf-invalid");
     const fileId=token("file_");
     store.saveUpload(fileId,id,"CariFive-Executive-Growth-Report.pdf",bytes);
     // No report text or personal data exposed to browser. No description in public cache.
     store.save("executive-report",id,{id,state:"ready",fileId,createdAt:Date.now(),noWebsite:!!body.noWebsite,attempts:0});
   }catch(error){store.save("executive-report",id,{id,state:"failed",createdAt:Date.now(),reason:error.code||"report-generation-failed"});}
   finally{active.delete(id);}
 }
 async function handle(req,res,url){
   const pathname=url.pathname;
   if(req.method==="GET"&&/^\/(?:intake|audit|checklist|consulting-brief|start|chat|contact)(?:\/|$)/.test(pathname)){
     res.writeHead(302,{location:"/","cache-control":"no-store"});res.end();return true;
   }
   if(pathname==="/api/executive-reports"&&req.method==="POST"){
     const body=normalize(await readJson(req,10000));if(!body){reply(res,400,"invalid-entry");return true;}
     // Fail closed rather than generating a legacy/raw report.
     if(!Managed.configured()&&!(process.env.NODE_ENV==="test"&&options.auditTransport)){reply(res,503,"audit-not-ready");return true;}
     if(active.size>=2){reply(res,429,"audit-busy");return true;}
     if(!reserveAudit(store,req)){reply(res,429,"audit-limit");return true;}
     const id=token("report_");active.add(id);store.save("executive-report",id,{id,state:"running",createdAt:Date.now()});
     void produce(id,body);
     send(res,202,{reportId:id,status:"running"});return true;
   }
   const match=pathname.match(/^\/api\/executive-reports\/(report_[a-f0-9]{32})(?:\/(delivery|download|activation))?$/);
   if(!match)return false;
   const [,id,action]=match,r=store.load("executive-report",id);
   if(!r||Date.now()-r.createdAt>=30*DAY){reply(res,404,"not-found");return true;}
   if(!action&&req.method==="GET"){
     if(r.state==="failed"||r.state==="running"&&Date.now()-r.createdAt>15*60000){reply(res,503,"audit-not-ready");return true;}
     send(res,r.state==="ready"?200:202,{status:r.state});return true;
   }
   if(!ready(r)){reply(res,409,"audit-not-ready");return true;}
   if(action==="delivery"&&req.method==="POST"){
     const c=contact(await readJson(req,4000));if(!c){reply(res,400,"invalid-contact");return true;}
     if(sending.has(id)){reply(res,409,"delivery-in-progress");return true;}
     const previous=store.load("executive-report-contact",id);
     if(previous&&previous.email!==c.email){reply(res,409,"contact-locked");return true;}
     const respond=(sent)=>send(res,200,{status:"ready",emailSent:sent,downloadUrl:"/api/executive-reports/"+id+"/download"});
     if(r.delivered){respond(true);return true;}
     if(r.attempts>=3){respond(false);return true;}
     const pdf=getBytes(r);if(!pdf){reply(res,503,"audit-not-ready");return true;}
     sending.add(id);
     const updated={...r,attempts:r.attempts+1,gateOpen:true};
     store.save("executive-report-contact",id,{...c,submittedAt:new Date().toISOString(),purpose:"deliver requested report"},id);
     store.save("executive-report",id,updated);
     let sent=false;
     try {await Mail.sendReport({email:c.email,pdf},options.reportMailTransport);sent=true;}catch(_){/* download is still available; never claim SMTP acceptance */}
     finally {store.save("executive-report",id,{...updated,delivered:sent});sending.delete(id);}
     respond(sent);return true;
   }
   if(action==="download"&&req.method==="GET"){
     if(!r.gateOpen){reply(res,403,"delivery-required");return true;}
     const bytes=getBytes(r);if(!bytes){reply(res,503,"audit-not-ready");return true;}
     res.writeHead(200,{"content-type":"application/pdf","content-disposition":"attachment; filename=\"CariFive-Executive-Growth-Report.pdf\"","content-length":bytes.length,"cache-control":"private, no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"});res.end(bytes);return true;
   }
   if(action==="activation"&&req.method==="POST"){
     if(!r.gateOpen||!store.load("executive-report-contact",id)){reply(res,403,"delivery-required");return true;}
     const body=await readJson(req,2000),plan=body?.plan;
     if(!["monthly","annual","foundation"].includes(plan)||plan==="foundation"&&!r.noWebsite){reply(res,400,"invalid-plan");return true;}
     const existing=store.load("executive-report-activation",id);
     if(existing&&existing.plan!==plan){reply(res,409,"activation-already-requested");return true;}
     if(!existing)store.save("executive-report-activation",id,{plan,reportId:id,currency:"USD",amount:plan==="monthly"?179:plan==="annual"?1611:null,scope:plan==="foundation"?"$299–$499 one-time":null,status:"requested",paymentCollected:false,requestedAt:new Date().toISOString()},id);
     send(res,200,{status:"requested",paymentCollected:false});return true;
   }
   if(action==="activation"&&req.method==="GET"){send(res,r.gateOpen?200:403,{eligible:!!r.gateOpen,foundation:!!r.noWebsite});return true;}
   reply(res,405,"method");return true;
 }
 return {handle};
}
module.exports={createReportFlow,normalize,contact};
