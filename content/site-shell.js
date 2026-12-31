"use strict";
const HEADER='<header class="site-header"><nav class="container nav" aria-label="Main navigation"><a class="brand" href="/" aria-label="CariFive"><span class="brand-cari">Cari</span><span class="brand-five">Five</span><span class="brand-dot" aria-hidden="true"></span></a><div class="nav-links"><a href="/#executive-report">Free Report</a><a href="/#pricing">Pricing</a><a href="/faq/">FAQ</a></div></nav></header>';
const FOOTER='<footer class="footer"><div class="container footer-inner"><span>© CariFive</span><nav class="footer-links" aria-label="Site"><a href="/faq/">FAQ</a><a href="/imprint/">Imprint</a><a href="/privacy/">Privacy</a><a href="/terms/">Terms</a></nav></div></footer>';
const CSS='<link rel="stylesheet" href="/site-shell.css">';
function harmonize(html){
  if(/http-equiv="refresh"/i.test(html))return html; // legacy concept redirects, not a rendered page
  let s=html.replace(/<header\b[^>]*>[\s\S]*?<\/header>/i,HEADER);
  if(!s.includes(HEADER))s=s.replace(/<body\b[^>]*>/i,m=>m+HEADER);
  if(/<footer\b/i.test(s))s=s.replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/i,FOOTER);
  else s=s.replace(/<\/body>/i,FOOTER+"</body>");
  if(!s.includes(CSS))s=s.replace(/<\/head>/i,CSS+"\n</head>");
  // Retire old public entry links including hash/dynamic directory templates.
  s=s.replace(/href=(["'])(?:https:\/\/carifive\.de)?\/(?:intake|audit|checklist|consulting-brief|start|chat|contact)(?:\/[^"'\s]*|\?[^"'\s]*)?\1/gi,'href="/#executive-report"');
  s=s.replace(/href=(["'])(?:https:\/\/carifive\.de)?\/(faq|imprint|privacy|terms)\/?\1/gi,'href="/$2/"');
  s=s.replace(/Start the free reading|Start with a free audit|Start your free reading|Free reading/gi,"Get your free report");
  s=s.replace(/A free reading of your public pages comes first\. Your customer and revenue goals come after you have seen it\. The monthly kit follows only if you want the marketing done with you\./g,"Enter your website URL or describe your business to receive a tailored Executive Growth Report with three sample campaigns.");
  s=s.replace(/We open the website and read what is public\. Then you tell us the customers and revenue you want\. The marketing plan comes after that\./g,"Enter your website URL or describe your business. Once your Executive Growth Report is ready, enter your name and email to receive the PDF.");
  return s;
}
module.exports={HEADER,FOOTER,CSS,harmonize};
