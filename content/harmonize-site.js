"use strict";
const fs=require("node:fs"),path=require("node:path"),{harmonize}=require("./site-shell");
const root=path.join(__dirname,"..");
const pages=["index.html","faq/index.html","imprint/index.html","privacy/index.html","terms/index.html","activate/index.html","find-your-business/index.html","onboarding/index.html","kit/index.html"];
function walk(dir){for(const x of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,x.name);if(x.isDirectory())walk(p);else if(x.name==="index.html")pages.push(path.relative(root,p));}}
walk(path.join(root,"industries"));
for(const name of pages){const p=path.join(root,name),body=fs.readFileSync(p,"utf8"),next=harmonize(body);if(next!==body)fs.writeFileSync(p,next);}
console.log("Harmonized "+pages.length+" pages.");
