"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const states=["report-options","report-progress","report-gate","report-result"];
 let id="",contact=null,busy=false;
 const show=target=>{
  states.forEach(s=>$(s).hidden=s!==target);
  const focused=target!=="report-options";
  document.body.classList.toggle("report-focused",focused);
  if(focused)document.getElementById("executive-report").scrollIntoView({block:"start",behavior:"instant"});
 };
 const error=message=>{$("report-error").textContent=message||"";$("report-error").hidden=!message;};
 const call=async(url,body)=>{
  const response=await fetch(url,{method:body?"POST":"GET",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined,cache:"no-store"});
  let data;try{data=await response.json();}catch(_){throw Error("The report service is temporarily unavailable.");}
  if(!response.ok)throw Error(data.message||"Please try again.");
  return data;
 };
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 async function generate(body){
  if(busy)return;busy=true;id="";contact=null;error("");show("report-progress");
  try{
   const created=await call("/api/executive-reports",body);id=created.reportId;
   const until=Date.now()+15*60*1000;
   while(Date.now()<until){await wait(1800);const state=await call("/api/executive-reports/"+id);if(state.status==="ready"){show("report-gate");$("report-name").focus();return;}}
   throw Error("Your report is taking longer than expected. Please try again later.");
  }catch(e){show("report-options");error(e.message);}
  finally{busy=false;}
 }
 $("website-report").addEventListener("submit",e=>{e.preventDefault();generate({url:$("website-url").value});});
 $("description-report").addEventListener("submit",e=>{e.preventDefault();generate({description:$("business-description").value});});
 async function deliver(){
  if(!id||busy||!contact)return;busy=true;error("");
  const button=$("report-contact").querySelector("button");button.disabled=true;$("retry-email").disabled=true;
  try{
   const data=await call("/api/executive-reports/"+id+"/delivery",contact);
   $("report-download").href=data.downloadUrl;
   $("email-status").textContent=data.emailSent?"Sent to your email address.":"Email delivery was not confirmed. Your PDF is ready to download.";
   $("retry-email").hidden=data.emailSent;show("report-result");$("report-download").focus();
  }catch(e){error(e.message);}
  finally{busy=false;button.disabled=false;$("retry-email").disabled=false;}
 }
 $("report-contact").addEventListener("submit",e=>{e.preventDefault();contact={name:$("report-name").value,email:$("report-email").value};deliver();});
 $("retry-email").addEventListener("click",deliver);
 $("new-report").addEventListener("click",()=>{if(busy)return;id="";contact=null;$("report-contact").reset();$("report-download").removeAttribute("href");error("");show("report-options");});
})();
