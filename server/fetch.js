"use strict";

const dns = require("dns").promises;
const net = require("net");
const http = require("node:http");
const https = require("node:https");

const PRIVATE = [
  /^0\./,
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^::1$/i,
  /^f[cd]/i,
  /^fe80:/i
];

function isPrivateAddress(address) {
  let ip = String(address || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (net.isIP(ip) === 0) return true;
  if (ip === "0.0.0.0" || ip === "::") return true;
  if(net.isIP(ip)===6) {
    // Only globally routed unicast; block local, IPv4 mappings, translation,
    // documentation, Teredo and 6to4 ranges.
    return !/^[23][0-9a-f]{3}:/i.test(ip)||/^2001:(?:0|db8):|^2002:/i.test(ip);
  }
  return PRIVATE.some(function (rule) { return rule.test(ip); })||/^(?:192\.0\.0\.|192\.0\.2\.|198\.(?:18|19)\.|198\.51\.100\.|203\.0\.113\.|(?:22[4-9]|23\d|24\d|25[0-5])\.)/.test(ip);
}

function loopbackAllowed(options) {
  return !!(options && options.allowLoopback && process.env.NODE_ENV === "test");
}

async function resolvePublicUrl(value, options) {
  let url;
  try { url = new URL(value); } catch (error) { throw Object.assign(new Error("bad-url"), { code: "bad-url" }); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw Object.assign(new Error("bad-protocol"), { code: "bad-protocol" });
  if (url.username || url.password) throw Object.assign(new Error("bad-url"), { code: "bad-url" });
  const port = url.port ? Number(url.port) : (url.protocol === "https:" ? 443 : 80);
  const allowLoopback = loopbackAllowed(options);
  if (!allowLoopback && port !== 80 && port !== 443) throw Object.assign(new Error("bad-port"), { code: "bad-port" });
  const host = url.hostname.replace(/^\[|\]$/g,"").replace(/\.+$/, "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host === "metadata.google.internal") {
    if (!(allowLoopback && (host === "localhost" || host === "127.0.0.1" || host === "::1"))) {
      throw Object.assign(new Error("blocked-host"), { code: "blocked-host" });
    }
  }
  let addresses = [];
  if (net.isIP(host)) addresses = [{ address: host }];
  else {
    try { addresses = await dns.lookup(host, { all: true, verbatim: true }); }
    catch (error) { throw Object.assign(new Error("dns-failed"), { code: "dns-failed" }); }
  }
  addresses.forEach(function (entry) {
    if (isPrivateAddress(entry.address)) {
      const loop = entry.address === "127.0.0.1" || entry.address === "::1";
      if (!(allowLoopback && loop)) throw Object.assign(new Error("blocked-address"), { code: "blocked-address" });
    }
  });
  return {url,addresses};
}
async function assertPublicUrl(value,options){return (await resolvePublicUrl(value,options)).url;}

async function fetchPinned(url,addresses,timeoutMs,maxBytes) {
  const client=url.protocol==="https:"?https:http;
  return new Promise((resolve,reject)=>{
    const signal=AbortSignal.timeout(timeoutMs);
    const req=client.request(url,{method:"GET",signal,agent:false,headers:{"user-agent":"CariFiveAudit/1.0",accept:"text/html,text/plain;q=0.9","accept-encoding":"identity"},lookup(_hostname,opts,cb){
      if(opts.all)cb(null,addresses.map(a=>({address:a.address,family:a.family||net.isIP(a.address)})));
      else cb(null,addresses[0].address,addresses[0].family||net.isIP(addresses[0].address));
    }},res=>{
      const buffers=[];let total=0;
      res.on("error",reject);
      res.on("data",chunk=>{total+=chunk.length;if(total>maxBytes){res.destroy();reject(Object.assign(new Error("too-large"),{code:"too-large"}));return;}buffers.push(chunk);});
      res.on("end",()=>resolve({status:res.statusCode,headers:res.headers,html:Buffer.concat(buffers).toString("utf8")}));
    });
    req.on("error",err=>reject(Object.assign(err,{code:signal.aborted?"timeout":err.code||"fetch-failed"})));
    req.end();
  });
}
async function fetchPublic(value, options) {
  const timeoutMs = (options && options.timeoutMs) || 8000;
  const maxBytes = (options && options.maxBytes) || 800000;
  let current = value;
  for (let hop = 0; hop < 3; hop += 1) {
    const {url,addresses}=await resolvePublicUrl(current,options);
    const response=await fetchPinned(url,addresses,timeoutMs,maxBytes);
    if(response.status>=300&&response.status<400) {
      const next=response.headers.location;
      if(!next)throw Object.assign(new Error("bad-redirect"),{code:"bad-redirect"});
      current=new URL(next,url).toString();continue;
    }
    if(response.status<200||response.status>=300)throw Object.assign(new Error("http-"+response.status),{code:"http-status",status:response.status});
    const type=String(response.headers["content-type"]||"").toLowerCase();
    const sitemap=/sitemap[^/]*\.xml$/i.test(url.pathname);
    if(type&&!/text\/html|text\/plain|application\/xhtml/.test(type)&&!(sitemap&&/xml|text\/plain/.test(type)))throw Object.assign(new Error("unsupported-type"),{code:"unsupported-type"});
    return {url:url.toString(),status:response.status,html:response.html};
  }
  throw Object.assign(new Error("too-many-redirects"), { code: "too-many-redirects" });
}

module.exports = { assertPublicUrl, fetchPublic, isPrivateAddress };
