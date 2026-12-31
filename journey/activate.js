"use strict";
(async()=>{
 const id=new URL(location.href).searchParams.get("report")||"",form=document.getElementById("activate-form"),status=document.getElementById("activation-status"),foundation=document.getElementById("foundation-option");
 if(!/^report_[a-f0-9]{32}$/.test(id)){status.textContent="Open your Executive Growth Report to request activation.";return;}
 const endpoint="/api/executive-reports/"+id+"/activation";
 try{
  const res=await fetch(endpoint),data=await res.json();
  if(!res.ok||!data.eligible)throw Error();
  form.hidden=false;status.textContent="";foundation.hidden=!data.foundation;foundation.querySelector("input").disabled=!data.foundation;
 }catch(_){status.textContent="Complete your report delivery first.";return;}
 form.addEventListener("submit",async e=>{
  e.preventDefault();const button=form.querySelector("button");button.disabled=true;
  try{
   const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({plan:new FormData(form).get("plan")})});
   if(!res.ok)throw Error();form.hidden=true;status.textContent="Your activation request has been saved. No payment has been taken.";
  }catch(_){status.textContent="We couldn't save your request. Please try again.";}finally{button.disabled=false;}
 });
})();
