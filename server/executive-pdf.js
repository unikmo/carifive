"use strict";
const PDFDocument = require("pdfkit");
const fs = require("node:fs");
const { ARCHETYPES } = require("./executive-audit");

const EDITORIAL = Object.freeze({
  margin: 0.9 * 72, body: 10, leading: 17.2, sectionGap: 24, blockGap: 26,
  heading: "#0F172A", bodyColor: "#334155", meta: "#64748B",
  teal: "#0D9488", rule: "#CBD5E1", lightRule: "#E2E8F0", ruleWeight: 0.5
});
const PAGE = 595.276, A4_HEIGHT = 841.89;
const M = EDITORIAL.margin, W = PAGE - 2 * M, B = A4_HEIGHT - M;
const { heading, bodyColor, meta, teal, rule, lightRule, ruleWeight, sectionGap, blockGap } = EDITORIAL;
const banned = /\b(?:McKinsey(?:\s*&\s*Company)?|Bain\s*(?:&|and)\s*Company|Boston Consulting Group|BCG|Deloitte|PricewaterhouseCoopers|PwC|KPMG|Ernst\s*(?:&|and)\s*Young|Accenture|Oliver Wyman|Roland Berger)\b/gi;
const safe = v => String(v ?? "").replace(banned, "the referenced firm").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"").trim();

function registerFonts(doc) {
  function choose(env, name, fallback) {
    const paths = [process.env[env], "/usr/share/fonts/truetype/liberation2/" + name, "/usr/share/fonts/truetype/liberation/" + name].filter(Boolean);
    return paths.find(file => fs.existsSync(file)) || fallback;
  }
  doc.registerFont("Body", choose("CARIFIVE_REPORT_FONT", "LiberationSans-Regular.ttf", "Helvetica"));
  doc.registerFont("Label", choose("CARIFIVE_REPORT_BOLD_FONT", "LiberationSans-Bold.ttf", "Helvetica-Bold"));
  // Regular editorial serif, not faux bold or a heavy title bar.
  doc.registerFont("Serif", choose("CARIFIVE_REPORT_SERIF_FONT", "LiberationSerif-Regular.ttf", "Times-Roman"));
}

async function renderExecutivePdf(result, { reportId, noWebsite, origin = "https://carifive.de" }) {
  if (!result?.reviewed || !result.report || !/^report_[a-f0-9]{32}$/.test(reportId)) throw Error("report-not-reviewed");
  const r = result.report, p = result.profile, model = p.businessModel;
  const name = safe(p.name || p.businessType);
  const doc = new PDFDocument({ size: "A4", margin: M, autoFirstPage: false, bufferPages: true,
    info: { Title: "Executive Growth & Conversion Report", Author: "CariFive" } });
  registerFonts(doc);
  const chunks = [];
  const done = new Promise((resolve,reject) => {
    doc.on("data", c => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
  });
  const base = { font: "Body", size: EDITORIAL.body, leading: EDITORIAL.leading, color: bodyColor, tracking: 0 };
  const small = { font: "Label", size: 7.3, leading: 11.6, color: teal, tracking: 1.15 };
  const colHead = { ...small, color: meta, tracking: 0.7 };
  const title = { font: "Serif", size: 17, leading: 22, color: heading, tracking: 0 };
  const h3 = { ...title, size: 14, leading: 18.5 };
  const footer = { font:"Body", size: 7.4, leading: 10, color: meta, tracking: 0 };
  let y = M, current = 0;
  function width(text, style) {
    return doc.font(style.font).fontSize(style.size).widthOfString(text, {characterSpacing:style.tracking||0});
  }
  // Manual baseline handling makes 10pt body copy advance exactly 17.2pt.
  // Never rely on PDFKit's automatic pagination or font-dependent line height.
  function lines(value, style = base, max = W) {
    const out = [];
    for (const para of safe(value).split(/\r?\n/)) {
      if (!para.trim()) { out.push(""); continue; }
      let line = "";
      for (let word of para.trim().split(/\s+/)) {
        const candidate = line ? line + " " + word : word;
        if (width(candidate, style) <= max) { line = candidate; continue; }
        if (line) { out.push(line); line = ""; }
        if (width(word, style) <= max) { line = word; continue; }
        // Unusually long product names or IDs still stay inside the column.
        for (const ch of Array.from(word)) {
          if (line && width(line + ch, style) > max) { out.push(line); line = ""; }
          line += ch;
        }
      }
      out.push(line);
    }
    return out;
  }
  const height = (value, style = base, max = W) => lines(value, style, max).length * style.leading;
  function writeLines(ls, x, at, style, link) {
    doc.font(style.font).fontSize(style.size).fillColor(style.color);
    for (let i=0; i<ls.length; i++) if (ls[i]) {
      const yy=at+i*style.leading;
      doc.text(ls[i],x,yy,{lineBreak:false,characterSpacing:style.tracking||0,link,underline:false});
      if(link){doc.moveTo(x,yy+style.size+1.5).lineTo(x+width(ls[i],style),yy+style.size+1.5).lineWidth(ruleWeight).strokeColor(style.color).stroke();}
    }
  }
  function line(at = y, color = rule, x = M, end = PAGE-M) {
    doc.moveTo(x,at).lineTo(end,at).lineWidth(ruleWeight).strokeColor(color).stroke();
  }
  function page() {
    doc.addPage(); doc.page.margins.bottom = 0; current++; y = M;
    if (current > 1) {
      const header = {...footer,tracking:0.65,size:7.1};
      const left = "CARIFIVE  |  EXECUTIVE GROWTH REPORT";
      const label = name.toUpperCase();
      writeLines([left], M, 29, header);
      if (width(label,header) <= W * 0.45) writeLines([label], PAGE-M-width(label,header), 29, header);
    }
  }
  function need(h) {
    if (y+h>B && y>M+0.1) page();
  }
  function paragraph(value, style=base, gap=0, options={}) {
    const x=options.x??M, max=options.width??W;
    let pending=lines(value,style,max);
    while (pending.length) {
      let n=Math.floor((B-y+0.001)/style.leading);
      if(n<1){page();n=Math.floor((B-y)/style.leading);}
      const part=pending.splice(0,n);
      writeLines(part,x,y,style,options.link);
      y+=part.length*style.leading;
      if(pending.length)page();
    }
    y+=gap;
  }
  function section(code, text, action, fresh=true) {
    if(fresh && y>M+1)page();
    const label=(code+"  •  "+text).toUpperCase();
    need(height(label,small)+height(action,title)+sectionGap+32);
    paragraph(label,small,7);
    paragraph(action,title,13);
    line(); y+=sectionGap;
  }
  function block(label, head, body) {
    const estimated=height(label.toUpperCase(),small)+5+height(head,h3)+8+body.reduce((n,t)=>n+height(t)+8,0)+blockGap;
    need(Math.min(estimated,B-M));
    paragraph(label.toUpperCase(),small,5);
    paragraph(head,h3,8);
    for(const text of body)paragraph(text,base,8);
    y+=blockGap-8;
  }
  const refs = value => [...new Set((value||[]).map(v=>typeof v==="string"?v:v.id))].map(id=>"["+id+"]").join(" ");
  function table(headers, rows, ratios) {
    const gutter=13, widths=ratios.map(r=>(W-gutter*(ratios.length-1))*r);
    const xs=widths.map((_,i)=>M+widths.slice(0,i).reduce((a,b)=>a+b,0)+i*gutter);
    function headerRow() {
      const hh=Math.max(...headers.map((v,i)=>height(safe(v).toUpperCase(),colHead,widths[i])))+12;
      need(hh+30);
      for(const [i,t] of headers.entries())writeLines(lines(safe(t).toUpperCase(),colHead,widths[i]),xs[i],y,colHead);
      y+=hh;line();y+=12;
    }
    headerRow();
    for(const row of rows) {
      const styles=row.map((_,i)=>i===0?{...base,font:"Label"}:base);
      let cells=row.map((v,i)=>lines(v,styles[i],widths[i]));
      let greatest=Math.max(...cells.map(c=>c.length));
      // Keep ordinary rows together, splitting exceptionally long rows with
      // repeated column headings rather than clipping or shrinking text.
      if(y+greatest*base.leading+14>B && greatest*base.leading+70<B-M){page();headerRow();}
      while(greatest>0) {
        let n=Math.floor((B-y-14)/base.leading);
        if(n<1){page();headerRow();n=Math.floor((B-y-14)/base.leading);}
        const taken=Math.min(n,greatest);
        cells.forEach((v,i)=>writeLines(v.splice(0,taken),xs[i],y,styles[i]));
        y+=taken*base.leading+7;line(y,lightRule);y+=7;
        greatest=Math.max(...cells.map(c=>c.length));
        if(greatest){page();headerRow();}
      }
    }
    y+=blockGap;
  }
  function metadata(entries) {
    const gutter=14, widths=[.25,.42,.33].map(q=>(W-2*gutter)*q);
    const hs=entries.map(([key,val],i)=>height(key.toUpperCase(),colHead,widths[i])+3+height(val,{...base,font:"Label",color:heading},widths[i]));
    need(22+Math.max(...hs)+blockGap);
    let at=y;line(at);at+=11;
    let x=M;
    entries.forEach(([key,val],i)=>{
      const ls=lines(key.toUpperCase(),colHead,widths[i]);
      writeLines(ls,x,at,colHead);
      const style={...base,font:"Label",color:heading};
      writeLines(lines(val,style,widths[i]),x,at+ls.length*colHead.leading+3,style);
      x+=widths[i]+gutter;
    });
    y=at+Math.max(...hs)+11;line();y+=blockGap;
  }

  page();
  paragraph("CARIFIVE  •  EXECUTIVE GROWTH & CONVERSION REPORT", small, 19);
  paragraph(name + ": " + safe(r.executive.resolution.title), {...title,size:25,leading:31}, 14);
  paragraph(noWebsite
    ? "Commercial diagnostic based on the business description supplied by the requester. No existing website has been reviewed."
    : "A commercial diagnostic and tailored campaign plan based on the reviewed public evidence.",base,22);
  const domain = result.sources.find(s=>s.id.startsWith("B")&&s.url)?.url;
  let domainLabel = "Business description";
  if(domain){try {domainLabel=new URL(domain).hostname.replace(/^www\./,"");}catch{domainLabel="Reviewed public site";}}
  metadata([
    ["Analyzed business",domainLabel],
    [noWebsite?"Stated business model":"Business model",safe(model?.buyerType?.toUpperCase() && model.buyerType!=="unknown"?model.buyerType.toUpperCase()+" · "+p.businessType:ARCHETYPES[p.archetype])],
    ["Playbook synthesis",model?.playbookFit==="aligned"&&p.nicheSlug!=="general"?"Evidence-led adaptation":"Custom business model"]
  ]);
  section("01","Executive synthesis",r.executive.complication.title,false);
  for (const [key,label] of [["situation","Situation"],["complication","Complication"],["resolution","Resolution"]]) {
    const v=r.executive[key];
    const labelText=(label+" — "+(key==="complication"?"Why growth is constrained":v.title)).toUpperCase();
    const x=M+14, max=W-14, expected=height(labelText,small,max)+6+height(v.statement+" "+refs(v.evidenceQuotes),base,max);
    need(expected);
    const start=y, startPage=current, labelFont={...small,color:key==="resolution"?teal:heading};
    paragraph(labelText,labelFont,6,{x,width:max});
    paragraph(v.statement+" "+refs(v.evidenceQuotes),base,0,{x,width:max});
    if(current===startPage)doc.moveTo(M,start).lineTo(M,y).lineWidth(ruleWeight).strokeColor(rule).stroke();
    y+=blockGap;
  }
  section("02","Commercial positioning & buyer economics",r.executive.situation.title);
  if(model){
    // Put the buyer and product foundation beside the commercial matrix,
    // avoiding a mostly empty extra summary page.
    paragraph("Commercial foundation",h3,9);
    paragraph("Economic buyer: "+model.economicBuyer+" "+refs(model.payerEvidence),base,6);
    paragraph("End user: "+model.endUser,base,6);
    paragraph("Product mechanism: "+model.productMechanism+" "+refs(model.mechanismEvidence),base,6);
    paragraph("Revenue model: "+model.revenueMechanism,base,blockGap);
  }
  if(r.matrix.length===1){
    const m=r.matrix[0];
    table(["Dimension","Commercial assessment"],[
      ["Primary buyer",m.segment+" "+refs(m.evidenceQuotes)],["Operational pain",m.pain],
      ["Product mechanism",m.mechanism],["Offer & entry friction",m.pricing],["Conversion action",m.conversion]
    ],[.28,.72]);
  }else{
    // Side-by-side buyer-track matrix, just as in the visual reference.
    const ms=r.matrix, values=[["Primary buyer","segment"],["Operational pain","pain"],["Product mechanism","mechanism"],["Offer & entry friction","pricing"],["Conversion action","conversion"]];
    table(["Dimension",...ms.map(m=>m.segment)],values.map(([label,key])=>[label,...ms.map(m=>m[key]+(key==="segment"?" "+refs(m.evidenceQuotes):""))]),[.22,...ms.map(()=>.78/ms.length)]);
  }

  for(const c of r.icp)block("Priority buyer",c.buyer,[c.channel+"  •  "+c.rationale,"Suggested hook: "+c.hook+" "+refs(c.evidenceQuotes)]);

  section("03",noWebsite?"Commercial opportunity diagnostic":"Website & funnel diagnostic",r.gaps[0]?.title||"Strengths and opportunities");
  const rows=[
    ...r.strengths.map(s=>[noWebsite?"Potential strength":"Strength",s.title,s.statement+" "+refs(s.evidenceQuotes)]),
    ...r.gaps.map(g=>["Priority opportunity",g.title,g.issue+" "+refs(g.evidenceQuotes)+"\nCommercial impact: "+g.impact+"\nRecommended action: "+g.fix])
  ];
  if(rows.length)table(["Signal","Finding","Commercial impact & action"],rows,[.18,.29,.53]);
  if(!r.strengths.length)paragraph(noWebsite?"No existing website was reviewed. Website strengths cannot be established.":"Additional strengths are not established in the available evidence.",base,blockGap);
  if(r.comparisons.length){
    paragraph("Comparable offers",h3,sectionGap);
    table(["Alternative","Observed offer","Opportunity"],r.comparisons.map(c=>[result.sources.find(s=>s.id===c.competitorId)?.title||"Comparable offer",c.observation+" "+refs(c.evidenceIds),c.opportunity]),[.25,.38,.37]);
  }
  paragraph(r.limitations, {...base,color:meta}, blockGap);

  section("04","Custom-synthesized campaign assets","Ready-to-approve campaigns for the actual buyer");
  for(const [i,c] of r.samples.entries()){
    if(i>0){need(35);line();y+=blockGap;}
    block("Draft "+String(i+1).padStart(2,"0")+"  •  "+c.channel,c.title,[
      "Audience: "+c.audience+"  •  Objective: "+c.objective,
      "Proposed offer: "+c.offer, c.post, "CTA: "+c.cta+"  •  Visual: "+c.visual,
      "Confirm before use: "+c.checks.join("; ")+" "+refs(c.evidenceIds)
    ]);
  }

  if(result.sources.length){
    need(45);paragraph("SOURCE NOTES",small,7);
    for(const s of result.sources)paragraph("["+s.id+"] "+s.title,{...footer,size:8.5,leading:13},3,{link:s.url||undefined});
    y+=blockGap;
  }

  section("05","Sequenced 30-day execution plan",r.executive.resolution.title);
  table(["Phase","Core operational actions","Target deliverable & KPI"],r.roadmap.map((v,i)=>[
    ["Week 1","Weeks 2–3","Week 4"][i],v.deliverables+"\nOwner: "+v.owner,v.kpi+"\n"+v.testTarget
  ]),[.21,.43,.36]);


  // Final page uses the reference's quiet two-column editorial price note,
  // with only horizontal hairlines, never a filled box or outer border.
  const activation=origin+"/activate/?report="+encodeURIComponent(reportId);
  const gutter=26,cw=(W-gutter)/2;
  const labelStyle={...colHead,color:heading};
  const priceStyle={...h3,size:16,leading:21};
  const offers=[
    ["CARIFIVE GROWTH PLAN","$179 / month","Or $1,611/year (three months free). Monthly or annual payment upfront. Approve every campaign before it goes live."],
    ["NO WEBSITE YET  •  DIGITAL FOUNDATION PACK","$299–$499 one-time","Conversion landing page, guided profile setup and first month of tailored campaigns. Scope confirmed before billing."]
  ];
  const offerRows=offers.map(([a,b,c])=>height(a,labelStyle,cw)+6+height(b,priceStyle,cw)+7+height(c,base,cw));
  const pricingHeight=12+height("CONTINUE WITH CARIFIVE",small)+6+height("Ready to run tailored campaigns like these?",title)+12+height("Nothing is published or sent without your approval. Request activation; no payment is taken until scope and billing are confirmed.",base)+14+12+Math.max(...offerRows)+12+height("Activate your Growth Plan →", {...base,font:"Label",color:teal})+8;
  need(pricingHeight+2);
  y=Math.max(y,B-pricingHeight-2);
  line();y+=12;
  paragraph("CONTINUE WITH CARIFIVE",small,6);
  paragraph("Ready to run tailored campaigns like these?",title,12);
  paragraph("Nothing is published or sent without your approval. Request activation; no payment is taken until scope and billing are confirmed.",base,14);
  line();y+=12;
  offers.forEach(([a,b,c],i)=>{
    const x=M+i*(cw+gutter);let at=y;
    const first=lines(a,labelStyle,cw);writeLines(first,x,at,labelStyle);at+=first.length*labelStyle.leading+6;
    const second=lines(b,priceStyle,cw);writeLines(second,x,at,priceStyle);at+=second.length*priceStyle.leading+7;
    writeLines(lines(c,base,cw),x,at,base);
  });
  y+=Math.max(...offerRows)+12;
  line(y,lightRule);y+=8;
  paragraph("Activate your Growth Plan →",{...base,font:"Label",color:teal},0,{link:activation});
  const count=doc.bufferedPageRange().count;
  for(let i=0;i<count;i++){
    doc.switchToPage(i);doc.page.margins.bottom=0;
    writeLines(["Confidential  •  Prepared for "+name].map(t=>width(t,footer)>W*.8?"Confidential  •  CariFive Executive Growth Report":t),M,803,footer);
    const counter=(i+1)+" / "+count;
    writeLines([counter],PAGE-M-width(counter,footer),803,footer);
  }
  doc.end();return done;
}
module.exports={renderExecutivePdf,EDITORIAL};
