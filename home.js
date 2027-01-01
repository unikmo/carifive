"use strict";

function normalizeWebsiteUrl(raw) {
  let value = String(raw || "").trim();
  if (!value) return "";
  const repeated = value.match(/^(?:https?:\/\/\s*)+/i);
  if (repeated) {
    const schemes = repeated[0].match(/https?:\/\//gi) || [];
    const scheme = schemes[schemes.length - 1].toLowerCase();
    value = scheme + value.slice(repeated[0].length).trim();
  } else if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) {
    value = "https://" + value.replace(/^\/+/, "");
  }
  if (/^https?:\/\/$/i.test(value)) return "";
  return value;
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { normalizeWebsiteUrl: normalizeWebsiteUrl };
}

if (typeof document !== "undefined") (function () {
  const kicker = document.querySelector("#campaign-kicker");
  const hook = document.querySelector("#campaign-hook");
  const draft = document.querySelector("#campaign-draft");
  const search = document.querySelector("#campaign-search");
  const next = document.querySelector("#campaign-next");
  const list = document.querySelector("#campaign-trades");
  let book = null;
  let index = 0;

  function twoSentences(text) {
    const parts = String(text || "").match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [];
    return parts.slice(0, 2).join(" ").replace(/\s+/g, " ").trim();
  }

  function show(playbook) {
    if (!playbook) return;
    const all = CariFivePlaybooks.list(book);
    index = Math.max(0, all.findIndex(function (item) { return item.slug === playbook.slug; }));
    kicker.textContent = playbook.name;
    hook.textContent = playbook.hook;
    draft.textContent = twoSentences(playbook.sampleDraft);
    if (search && document.activeElement !== search) search.value = playbook.name;
  }

  function findTrade(query) {
    const needle = String(query || "").trim().toLowerCase();
    if (!needle) return null;
    const all = CariFivePlaybooks.list(book);
    return all.find(function (item) { return item.name.toLowerCase() === needle; })
      || all.find(function (item) { return (item.name + " " + item.angleTitle).toLowerCase().indexOf(needle) !== -1; })
      || null;
  }

  const ready=fetch("/playbooks.json").then(function (response) {
    if (!response.ok) throw new Error("playbooks");
    return response.json();
  }).then(function (payload) {
    book = payload;
    const all = CariFivePlaybooks.list(book);
    list.innerHTML = all.map(function (item) {
      return '<option value="' + CariFivePlaybooks.escapeHtml(item.name) + '"></option>';
    }).join("");
    show(CariFivePlaybooks.bySlug(book, "dentistry") || all[0]);
    next.addEventListener("click", function () {
      if (!all.length) return;
      show(all[(index + 1) % all.length]);
    });
    search.addEventListener("input", function () {
      const hit = findTrade(search.value);
      if (hit) show(hit);
    });
    search.addEventListener("change", function () {
      const hit = findTrade(search.value);
      if (hit) show(hit);
    });
  }).catch(function () {
    hook.textContent = "Campaign examples could not be loaded. Reload this page.";
  });

  const form=document.querySelector("#hero-audit"), gate=document.querySelector("#report-gate");
  const status=document.querySelector("#report-status"), back=document.querySelector("#report-back");
  const result=document.querySelector("#report-result"), link=document.querySelector("#pdf-link");
  const tabs=Array.from(form.querySelectorAll('[role=tab]'));
  let offline=false, request, file;
  function choose(i){
    offline=!!i;
    tabs.forEach((t,n)=>{
      t.tabIndex=n===i?0:-1;
      t.setAttribute("aria-selected",String(n===i));
      const panel=document.getElementById(t.getAttribute("aria-controls"));
      panel.hidden=n!==i;
      panel.firstElementChild.disabled=panel.hidden;
    });
    status.textContent="";
    tabs[i].focus();
  }
  function openHero(i){
    form.hidden=false;
    gate.hidden=true;
    result.hidden=true;
    back.hidden=true;
    choose(i);
    const field=i?form.elements.description:urlInput;
    field.focus();
    if(!i){
      const end=urlInput.value.length;
      urlInput.setSelectionRange(end,end);
    }
  }
  document.querySelectorAll("[data-hero-tab]").forEach(function(link){
    link.addEventListener("click",function(event){
      event.preventDefault();
      const reduce=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.querySelector("#executive-report").scrollIntoView({behavior:reduce?"auto":"smooth",block:"start"});
      openHero(Number(link.getAttribute("data-hero-tab")));
    });
  });
  tabs.forEach((t,i)=>{
    t.onclick=()=>choose(i);
    t.onkeydown=e=>{
      if(["ArrowLeft","ArrowRight","Home","End"].includes(e.key)){
        e.preventDefault(); choose(e.key==="Home"?0:e.key==="End"?1:1-i);
      }
    };
  });
  search.addEventListener("focus",()=>search.select());
  const urlInput=form.elements.url;
  urlInput.addEventListener("focus",function(){
    const end=urlInput.value.length;
    urlInput.setSelectionRange(end,end);
  });
  async function pdf(subject,niche,audit){
    const {PDFDocument,StandardFonts,rgb}=PDFLib;
    const doc=await PDFDocument.create();
    const body=await doc.embedFont(StandardFonts.Helvetica);
    const title=await doc.embedFont(StandardFonts.TimesRoman);
    const ink=rgb(.09,.19,.17), green=rgb(0,.39,.29);
    let page,y;
    function fresh(){
      page=doc.addPage([595,842]); y=773;
      page.drawText("CariFive   /   EXECUTIVE REPORT",{x:60,y,size:11,font:body,color:green});
      page.drawText(String(doc.getPageCount()),{x:520,y:38,size:10,font:body,color:green}); y-=48;
    }
    function write(text,size=12,font=body,color=ink){
      const value=Array.from(String(text||"").replace(/\s+/g," ")).map(ch=>{
        try{font.encodeText(ch);return ch;}catch{return "?";}
      }).join("");
      let line="";
      function flush(){
        if(y<65)fresh();
        page.drawText(line,{x:60,y,font,size,color});y-=size*1.45;line="";
      }
      for(const word of value.split(" ")){
        if(line && font.widthOfTextAtSize(line+" "+word,size)>473)flush();
        if(line)line+=" ";
        for(const ch of word){if(font.widthOfTextAtSize(line+ch,size)>473)flush();line+=ch;}
      }
      if(line)flush();y-=9;
    }
    fresh();
    write("Your social marketing plan",29,title);
    write(subject.slice(0,360));
    write(niche?niche.name+"  /  Suggested campaign":"Suggested campaign",13,body,green);
    write(niche?.angleTitle||"Turn one customer question into a useful post",22,title);
    write(niche?.firstOffer||"Choose one service. Explain what the first appointment includes, how long it takes and what someone should bring.");
    write("Sample social post",19,title);
    write(niche?.sampleDraft||"Unsure where to start? Send us the one question holding you back. We’ll explain the options and the next step before you commit.");
    write("This week",19,title);
    write("1. Confirm the offer, availability and terms before approval. Replace any example details with your own.");
    write("2. Pair the post with an original photo and one clear way to book. Review it before publishing.");
    write("3. Count enquiries and confirmed bookings for seven days. Compare them with the previous week before repeating the offer.");
    if(audit?.pagesOpened && audit.summary?.sections?.length){
      fresh();write("Website observations",27,title);
      for(const s of audit.summary.sections.slice(0,4)){write(s.heading,18,title);write(s.paragraphs.slice(0,2).join(" ").slice(0,640));}
    }
    return new Blob([await doc.save()],{type:"application/pdf"});
  }
  form.onsubmit=async e=>{
    e.preventDefault();
    let subject=(offline?form.elements.description:form.elements.url).value.trim();
    let website="";
    if(!offline){
      try{
        const normalized=normalizeWebsiteUrl(subject);
        if(!normalized)throw Error();
        const u=new URL(normalized);
        if(!/^https?:$/.test(u.protocol)||!u.hostname.includes(".")||u.username||u.password)throw Error();
        website=u.href;
        subject=website;
        form.elements.url.value=website;
      }catch{status.textContent="Enter a valid public business website.";return;}
    }else if(subject.length<10){status.textContent="Describe what you do and who you serve.";return;}
    form.hidden=true;
    status.textContent="Crafting your executive PDF...";
    try{
      await ready;
      if(!book)throw Error();
      let audit;
      if(website){
        const r=await fetch("/api/audits",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({url:website}),signal:AbortSignal.timeout(30000)});
        if(!r.ok)throw Error();
        audit=(await r.json()).audit;
        if(!audit)throw Error();
      }
      const niche=CariFivePlaybooks.bySlug(book,audit?.niche?.slug)||CariFivePlaybooks.matchUrl(book,subject)||findTrade(subject);
      file=await pdf(subject,niche,audit);
      request={website,notes:offline?subject:"",niche:niche?.name||"",source:"homepage"};
      status.textContent=(niche?"Suggested niche: "+niche.name+". ":"General campaign example. ")+(website&&!audit.pagesOpened?"We could not inspect the site. This plan uses the address only.":"");
      gate.hidden=back.hidden=false;gate.elements.contactName.focus();
    }catch{
      form.hidden=false;status.textContent="We couldn’t prepare the PDF. Please try again or ";
      const a=document.createElement("a");a.href=offline?"/intake/?mode=no-website":"/intake/?url="+encodeURIComponent(subject);a.textContent="open the free audit.";status.append(a);
    }
  };
  gate.onsubmit=async e=>{
    e.preventDefault();
    const btn=gate.querySelector("button");
    if(btn.disabled||!file)return;
    const contactName=gate.elements.contactName.value.trim(), email=gate.elements.email.value.trim();
    if(!contactName){gate.elements.contactName.focus();return;}
    btn.disabled=back.disabled=true;
    try{
      const r=await fetch("/api/inquiries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...request,contactName,email}),signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error();
      const pdfBase64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result||"").split(",")[1]||"");
        reader.onerror=()=>reject(Error());
        reader.readAsDataURL(file);
      });
      const delivered=await fetch("/api/homepage-reports/deliver",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...request,contactName,email,pdf:pdfBase64}),signal:AbortSignal.timeout(20000)});
      const payload=delivered.ok?await delivered.json():{};
      link.href=payload.downloadUrl||URL.createObjectURL(file);gate.hidden=true;result.hidden=false;
      status.textContent=payload.emailSent?"PDF sent to your email.":"PDF ready to download.";
      link.click();link.focus();
    }catch{status.textContent="Could not save your request. Check your email address and try again.";}
    finally{btn.disabled=back.disabled=false;}
  };
  back.onclick=()=>{
    if(link.hasAttribute("href"))URL.revokeObjectURL(link.href);
    link.removeAttribute("href");file=request=null;gate.reset();gate.hidden=back.hidden=result.hidden=true;
    status.textContent="";form.hidden=false;
    if(!offline){urlInput.value="https://";}
    tabs[Number(offline)].focus();
  };
})();
