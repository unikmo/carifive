"use strict";
const PDFDocument=require("pdfkit");
const fs=require("node:fs");
const {ARCHETYPES}=require("./executive-audit");
const ink="#193331", teal="#24645b", muted="#52645f", pale="#edf4f1", rule="#cad9d3";
const PAGE=595.28,MARGIN=48,WIDTH=PAGE-2*MARGIN,BOTTOM=782;
const safe=v=>String(v||"").replace(/\b(?:McKinsey(?:\s*&\s*Company)?|Bain\s*&\s*Company|Boston Consulting Group)\b/gi,"").trim();
async function renderExecutivePdf(result,{reportId,noWebsite,origin="https://carifive.de"}){
  if(!result?.reviewed||!result.report||!/^report_[a-f0-9]{32}$/.test(reportId))throw Error("report-not-reviewed");
  const r=result.report,p=result.profile;
  const doc=new PDFDocument({size:"A4",margin:MARGIN,autoFirstPage:false,bufferPages:true,info:{Title:"Executive Growth & Conversion Report",Author:"CariFive"}});
  const chunks=[];const done=new Promise((resolve,reject)=>{doc.on("data",c=>chunks.push(c));doc.on("end",()=>resolve(Buffer.concat(chunks)));doc.on("error",reject);});
  const fonts=[["Regular",process.env.CARIFIVE_REPORT_FONT||"/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf","Helvetica"],["Bold",process.env.CARIFIVE_REPORT_BOLD_FONT||"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf","Helvetica-Bold"]];
  for(const [name,file,fallback] of fonts)doc.registerFont(name,fs.existsSync(file)?file:fallback);
  let y=0;
  function page(){doc.addPage();doc.rect(0,0,PAGE,8).fill(teal);doc.font("Bold").fontSize(9).fillColor(teal).text("C A R I F I V E",MARGIN,25,{lineBreak:false});y=55;}
  function height(t,size=10,font="Regular",width=WIDTH){return doc.font(font).fontSize(size).heightOfString(safe(t),{width,lineGap:2});}
  function ensure(h){if(y+h>BOTTOM)page();}
  function put(t,{size=10,font="Regular",color=ink,x=MARGIN,width=WIDTH,gap=5,link}={}){
    t=safe(t);if(!t)return;let h=height(t,size,font,width);ensure(h+gap);
    doc.font(font).fontSize(size).fillColor(color).text(t,x,y,{width,lineGap:2,link,underline:!!link});y+=h+gap;
  }
  function section(n,title){const h=height(title,17,"Bold")+33;ensure(h+35);put(n,{font:"Bold",size:9,color:teal,gap:3});put(title,{font:"Bold",size:17,gap:7});doc.moveTo(MARGIN,y).lineTo(PAGE-MARGIN,y).strokeColor(rule).stroke();y+=13;}
  const refs=x=>[...new Set((x||[]).map(v=>typeof v==="string"?v:v.id))].map(id=>"["+id+"]").join(" ");
  function item(label,title,body){const h=height(label,8,"Bold")+height(title,12,"Bold")+body.reduce((n,t)=>n+height(t,10)+4,0)+22;ensure(Math.min(h,700));let top=y;put(label.toUpperCase(),{size:8,font:"Bold",color:teal,gap:2});put(title,{font:"Bold",size:12,gap:4});for(const t of body)put(t,{gap:4});if(y-top>0)y+=10;}
  function table(rows){
    const l=145,w=WIDTH-l;
    for(const [i,[a,b]] of rows.entries()){
      const h=Math.max(height(a,9,"Bold",l-18),height(b,10,"Regular",w-18))+18;ensure(h+2);
      doc.rect(MARGIN,y,l,h).fill(pale);doc.rect(MARGIN+l,y,w,h).fill(i%2?"#fafbf9":"#ffffff");doc.rect(MARGIN,y,WIDTH,h).strokeColor(rule).stroke();
      doc.font("Bold").fontSize(9).fillColor(teal).text(safe(a),MARGIN+9,y+9,{width:l-18,lineGap:2});
      doc.font("Regular").fontSize(10).fillColor(ink).text(safe(b),MARGIN+l+9,y+9,{width:w-18,lineGap:2});y+=h;
    }y+=14;
  }
  page();
  put("EXECUTIVE GROWTH REPORT",{size:10,font:"Bold",color:teal,gap:7});
  put("Executive Growth & Conversion Report",{size:28,font:"Bold",gap:7});
  put(p.name||p.businessType,{size:15,font:"Bold",gap:5});
  put(ARCHETYPES[p.archetype]+(p.location?" · "+p.location:""),{size:10,color:muted,gap:15});
  if(noWebsite)put("Scope: business description supplied by the requester; no existing website audited.",{size:9,color:muted,gap:9});
  section("01","Executive summary");
  for(const [key,label] of [["situation","Situation"],["complication","Complication"],["resolution","Resolution"]]){const v=r.executive[key];item(label,v.title,[v.statement+" "+refs(v.evidenceQuotes)]);}
  section("02","Commercial positioning & value proposition");
  for(const m of r.matrix)table([["Primary customer segment",m.segment+" "+refs(m.evidenceQuotes)],["Core pain solved",m.pain],["Differentiated offer",m.mechanism],["Pricing / entry friction",m.pricing],["Primary conversion action",m.conversion]]);
  section("03","Strengths & priority growth opportunities");
  for(const [i,v] of r.strengths.entries())item((noWebsite?"Potential strength ":"Strength ")+(i+1),v.title,[v.statement+" "+refs(v.evidenceQuotes)]);
  if(!r.strengths.length)put(noWebsite?"No existing website was reviewed. Strengths of a website cannot be established.":"The available evidence does not establish additional strengths.",{size:9,color:muted});
  for(const [i,v] of r.gaps.entries())item("Growth opportunity "+(i+1),v.title,[v.issue+" "+refs(v.evidenceQuotes),"Commercial implication: "+v.impact,"Proposed fix: "+v.fix]);
  if(r.comparisons.length){
    section("MARKET CONTEXT","Comparable offers");
    for(const c of r.comparisons){const source=result.sources.find(s=>s.id===c.competitorId);item("Comparison",source?.title||"Comparable offer",[c.observation+" "+refs(c.evidenceIds),"Opportunity: "+c.opportunity]);}
  }
  put(r.limitations,{size:9,color:muted,gap:8});
  section("30 DAYS","Immediate next steps");
  for(const c of r.icp)item("Priority buyer",c.buyer,[c.channel+" · "+c.rationale,"Suggested hook: "+c.hook+" "+refs(c.evidenceQuotes)]);
  table(r.roadmap.map((v,i)=>[["Week 1","Weeks 2–3","Week 4"][i],v.deliverables+" · "+v.owner+"\nMeasure: "+v.kpi+" · "+v.testTarget]));
  // Keep the offer and source references with campaign content, not on a
  // mostly empty page. Compact campaign cards use a distinct editorial rhythm.
  const offerHeight=noWebsite?134:110;
  const sourceHeight=result.sources.length?14+result.sources.reduce((n,v)=>n+height("["+v.id+"] "+v.title,8,"Regular")+3,0):0;
  function campaignLines(c){return [
    "Audience: "+c.audience+" · "+c.objective+" · Offer: "+c.offer,
    c.post,
    "CTA: "+c.cta+" · Visual: "+c.visual,
    "Confirm before use: "+c.checks.join("; ")+" "+refs(c.evidenceIds)
  ];}
  function campaignHeight(c){return height(c.channel.toUpperCase(),8,"Bold")+height(c.title,11,"Bold")+campaignLines(c).reduce((n,t,i)=>n+height(t,i===1?10:9,"Regular")+3,0)+15;}
  section("04","Three tailored sample campaigns");
  for(const [i,c] of r.samples.entries()){
    // Do not leave a source-note-only final page when the last sample can
    // accompany pricing. Reserve its space with the footer CTA.
    const extra=i===r.samples.length-1?offerHeight+sourceHeight+4:0;
    ensure(campaignHeight(c)+extra);
    put(c.channel.toUpperCase(),{size:8,font:"Bold",color:teal,gap:2});
    put(c.title,{size:11,font:"Bold",gap:3});
    for(const [j,t] of campaignLines(c).entries())put(t,{size:j===1?10:9,color:j===1?ink:muted,gap:3});
    y+=7;
  }
  if(result.sources.length){
    ensure(sourceHeight+offerHeight+4);
    put("SOURCE NOTES",{font:"Bold",size:8,color:teal,gap:4});
    for(const s of result.sources)put("["+s.id+"] "+s.title,{size:8,color:muted,gap:3,link:s.url||undefined});
  }
  // Commercial CTA always occupies the bottom of the actual final page.
  const activation=origin+"/activate/?report="+encodeURIComponent(reportId);
  if(y+offerHeight+4>BOTTOM)page();
  y=BOTTOM-offerHeight;
  doc.rect(MARGIN,y,WIDTH,offerHeight).fill("#193d37");
  const boxY=y+13,xx=MARGIN+15,ww=WIDTH-30;
  doc.font("Bold").fontSize(8).fillColor("#d1e8de").text("05 / PRICING & ACTIVATION",xx,boxY,{width:ww});
  doc.font("Bold").fontSize(17).fillColor("#ffffff").text("Growth Plan: $179/month or $1,611/year",xx,boxY+17,{width:ww});
  doc.font("Regular").fontSize(9.5).fillColor("#e2f0e9").text("Monthly or annual payment upfront. Campaign drafts and follow-ups for your approval.",xx,boxY+42,{width:ww});
  let linkY=boxY+60;
  if(noWebsite){doc.font("Bold").fontSize(11).fillColor("#ffffff").text("Digital Foundation Pack: $299–$499 one-time",xx,linkY,{width:ww});linkY+=20;}
  doc.font("Bold").fontSize(11).fillColor("#ffffff").text("Activate your Growth Plan →",xx,linkY,{width:ww,link:activation,underline:true});
  doc.font("Regular").fontSize(8).fillColor("#cfe5db").text("Request activation; no payment is taken until scope and billing are confirmed.",xx,linkY+15,{width:ww});
  const count=doc.bufferedPageRange().count;
  for(let i=0;i<count;i++){doc.switchToPage(i);doc.page.margins.bottom=0;doc.font("Regular").fontSize(8).fillColor(muted).text("CARIFIVE  /  EXECUTIVE GROWTH REPORT",MARGIN,808,{lineBreak:false});doc.text(String(i+1).padStart(2,"0")+" / "+String(count).padStart(2,"0"),PAGE-MARGIN-70,808,{width:70,align:"right",lineBreak:false});}
  doc.end();return done;
}
module.exports={renderExecutivePdf};
