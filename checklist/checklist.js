"use strict";
(function () {
  const main=document.querySelector("#main"),params=new URLSearchParams(location.search);
  function e(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  function option(name,id,label,checked,type){
    return '<label class="setup-pill"><input name="'+e(name)+'" type="'+type+'" value="'+e(id)+'" '+(checked?"checked ":"")+(type==="radio"?"required":"")+'><span>'+e(label)+'</span></label>';
  }
  function render(state) {
    if(!state?.audit){main.innerHTML='<div class="setup-panel"><p class="setup-kicker">STEP 2</p><h1>Start with your free audit.</h1><a class="button setup-cta" href="/intake/">Start free audit →</a></div>';return;}
    const model=state.audit.smartSetup||CariFive.smartSetupFromAudit(state.audit),saved=state.submission?.answers?.smartSetup;
    main.innerHTML='<div class="setup-panel"><p class="setup-kicker">STEP 2 <span>30-SECOND SMART SETUP</span></p><h1>Shape your next campaign.</h1><p class="setup-lede">We’ve read your business. Pick what matters to you and we’ll build your plan.</p>'+
      '<dl class="setup-identity"><div><dt>Business name</dt><dd>'+e(model.businessName)+'</dd></div><div><dt>Archetype</dt><dd>'+e(model.archetype)+'</dd></div><div><dt>Trade / niche</dt><dd>'+e(model.niche)+'</dd></div></dl>'+
      '<form id="smart-setup" class="smart-setup"><fieldset><legend><span>01</span> Primary goal</legend><div class="setup-options">'+Object.entries(model.goals).map(([id,label])=>option("goal",id,label,saved?.goal===id,"radio")).join("")+'</div></fieldset>'+
      '<fieldset><legend><span>02</span> Brand tone</legend><div class="setup-options">'+Object.entries(model.tones).map(([id,label])=>option("tone",id,label,(saved?.tone||model.defaultTone)===id,"radio")).join("")+'</div></fieldset>'+
      '<fieldset><legend><span>03</span> Campaign channels</legend><div class="setup-options setup-toggles">'+Object.entries(model.channels).map(([id,label])=>option("channel",id,label,saved?saved.channels.includes(id):true,"checkbox")).join("")+'</div></fieldset>'+
      '<label class="setup-note" for="setup-note">Anything specific to highlight or avoid? <span>(Optional)</span><input id="setup-note" name="note" type="text" maxlength="240" autocomplete="off" placeholder="e.g. Highlight our new service; avoid discounts." value="'+e(saved?.note||"")+'"></label>'+
      '<div class="setup-submit"><button class="button setup-cta" type="submit" id="generate-plan">Generate My Plan <span aria-hidden="true">→</span></button><p class="setup-small">Nothing is published or sent without your approval.</p></div><p id="check-status" class="status" role="status" aria-live="polite"></p></form></div>';
    const form=document.querySelector("#smart-setup"),status=document.querySelector("#check-status"),button=document.querySelector("#generate-plan");
    form.addEventListener("submit",async function(event){
      event.preventDefault();
      if(button.disabled)return;
      const data=new FormData(form),setup={goal:data.get("goal"),tone:data.get("tone"),channels:data.getAll("channel"),note:data.get("note")||""};
      if(!setup.channels.length){status.textContent="Choose at least one campaign channel.";return;}
      button.disabled=true;status.textContent="Saving your preferences…";
      try {
        const response=await fetch("/api/audits/"+encodeURIComponent(state.id)+"/checklist",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({setup})});
        const payload=await response.json();if(!response.ok||!payload.checklist)throw Error(payload.error||"save");
        state.submission=payload.checklist;state.brief=null;CariFiveStore.save(state);
        location.href="/consulting-brief/?id="+encodeURIComponent(state.id);
      }catch(error){status.textContent=error.message==="invalid-channels"?"Choose at least one campaign channel.":"We couldn’t save your setup. Please try again.";button.disabled=false;}
    });
  }
  const stored=CariFiveStore.load(),id=params.get("id")||stored?.id;
  if(!id){render(null);return;}
  fetch("/api/audits/"+encodeURIComponent(id)).then(response=>{if(!response.ok)throw Error("missing");return response.json();}).then(record=>{
    const state={version:2,id:record.id,audit:record.audit,submission:record.checklist,brief:record.brief};
    CariFiveStore.save(state);render(state);
  }).catch(()=>render(stored?.id===id?stored:null));
})();
