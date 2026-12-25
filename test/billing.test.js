"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const os=require("node:os");
const path=require("node:path");
const crypto=require("node:crypto");
const priceBook=require("../pricing.json");
const engine=require("../journey/engine");
const stripe=require("../server/stripe");
const {createApp}=require("../server/index");
test("all organisation prices, seat and location limits",()=>{
  for(const [plan,n,amount,interval] of [["monthly",1,179,"month"],["annual",1,1611,"year"],["team",1,490,"month"],["team",3,490,"month"],["team",4,589,"month"],["team",6,787,"month"]]){
    const quote=engine.billingQuote(priceBook,plan,n,"hotels");
    assert.equal(quote.amount,amount);assert.equal(quote.interval,interval);
    assert.equal(quote.seats,plan==="team"?5:1);
  }
  assert.equal(engine.billingQuote(priceBook,"monthly",2).error,"single-location-only");
  for(const v of [-1,0,1.5,Infinity,1001])assert.equal(engine.billingQuote(priceBook,"team",v).error,"invalid-locations");
  assert.equal(engine.billingQuote(priceBook,"fake",1).error,"invalid-plan");
  assert.equal(engine.billingQuote(priceBook,"enterprise",7).quoteOnly,true);
});
test("subscription Checkout uses fixed recurring prices and extra quantity, no trial",()=>{
  const q=engine.billingQuote(priceBook,"team",6);
  const b=stripe.checkoutParams({quote:q,auditId:"audit_test",attemptId:"attempt_test",successUrl:"https://example.com/success",cancelUrl:"https://example.com/cancel"},{team:"price_team",extraLocation:"price_extra"});
  assert.equal(b.get("mode"),"subscription");
  assert.equal(b.get("line_items[0][quantity]"),"1");
  assert.equal(b.get("line_items[1][quantity]"),"3");
  assert.equal(b.get("subscription_data[metadata][plan]"),"team");
  assert.ok(![...b.keys()].some(k=>k.includes("trial")||k.includes("payment_method_types")));
});
test("mocked end-to-end checkout gates access and validates exact payment; no external calls",async()=>{
  const vars={NODE_ENV:"production",CARIFIVE_ENABLE_CHECKOUT:"1",CARIFIVE_TEAM_READY:"0",STRIPE_SECRET_KEY:"sk_test_fake",STRIPE_WEBHOOK_SECRET:"whsec_test_only",STRIPE_PRICE_MONTHLY:"price_monthly",STRIPE_PRICE_ANNUAL:"price_annual",STRIPE_PRICE_TEAM_MONTHLY:"price_team",STRIPE_PRICE_EXTRA_LOCATION_MONTHLY:"price_extra",CARIFIVE_PUBLIC_URL:"https://carifive.de"};
  const before=Object.fromEntries(Object.keys(vars).map(k=>[k,process.env[k]]));Object.assign(process.env,vars);
  const data=fs.mkdtempSync(path.join(os.tmpdir(),"cf-billing-test-"));
  const calls=[];let metadata, mismatch=false;
  const mock=async (url,options)=>{
    calls.push({url,method:options.method,body:options.body?.toString()});
    if(url.includes("/prices/")) {
      const id=url.split("/").pop();
      const amounts={price_monthly:17900,price_annual:161100,price_team:49000,price_extra:9900};
      return {ok:true,json:async()=>({id,currency:"eur",active:true,unit_amount:mismatch?100:amounts[id],recurring:{interval:id==="price_annual"?"year":"month",interval_count:1}})};
    }
    assert.equal(url,"https://api.stripe.com/v1/checkout/sessions");
    const b=options.body;
    metadata={auditId:b.get("metadata[auditId]"),attempt:b.get("metadata[attempt]"),plan:b.get("metadata[plan]"),locations:b.get("metadata[locations]")};
    assert.ok(b.get("success_url").startsWith("https://carifive.de/"));
    assert.ok(options.headers["Idempotency-Key"]);
    return {ok:true,json:async()=>({id:"cs_test_mock",url:"https://checkout.stripe.com/mock",expires_at:Math.floor(Date.now()/1000)+300})};
  };
  const app=createApp({dataDir:data,stripeTransport:mock});
  await new Promise(r=>app.listen(0,"127.0.0.1",r));const port=app.address().port;
  const send=async(method,route,value,headers={})=>{
    const r=await fetch("http://127.0.0.1:"+port+route,{method,headers:{"content-type":"application/json",...headers},body:value===undefined?undefined:typeof value==="string"?value:JSON.stringify(value)});
    return {status:r.status,json:await r.json()};
  };
  const audit={niche:{slug:"hvac",addon:"HVAC"},id:"draft",summary:{},detailed:{},corrections:[]};
  function seed(id){app.store.save("audit",id,{id,audit,brief:{goals:"Win customers",how:[]},checklist:{answers:{goals:"Win customers"}}});}
  const details={contact:"Test Owner",business:"Test Business",email:"owner@example.test"};
  const order=(id,plan,locations)=>send("POST","/api/onboarding",{...details,auditId:id,plan,locations,mode:"demo",paid:true});
  const checkout=(id,plan,locations)=>send("POST","/api/checkout",{auditId:id,plan,locations,origin:"https://evil.example",amount:1});
  let serial=0;const now=Math.floor(Date.now()/1000);
  async function webhook(type, object, created=now, eventId) {
    const raw=JSON.stringify({id:eventId||"evt_"+(++serial),type,created,livemode:false,data:{object}});
    const timestamp=String(now);const sig=crypto.createHmac("sha256",vars.STRIPE_WEBHOOK_SECRET).update(timestamp+"."+raw).digest("hex");
    return send("POST","/api/stripe/webhook",raw,{"stripe-signature":"t="+timestamp+",v1="+sig});
  }
  try{
    seed("audit_test");
    assert.equal((await order("audit_test","monthly",1)).json.onboarding.amount,179);
    assert.equal((await send("GET","/api/audits/audit_test/kit")).status,400);
    mismatch=true;
    assert.equal((await checkout("audit_test","monthly",1)).status,503);
    assert.ok(!calls.some(c=>c.url.includes("checkout/sessions")));
    mismatch=false;
    const session=await checkout("audit_test","monthly",1);
    assert.equal(session.json.mode,"stripe");
    const count=calls.length;await checkout("audit_test","monthly",1);assert.equal(calls.length,count);
    const event={id:"cs_test_mock",metadata,mode:"subscription",payment_status:"unpaid",currency:"eur",amount_subtotal:17900,subscription:"sub_test_mock"};
    await webhook("checkout.session.completed",event);
    assert.equal((await send("GET","/api/audits/audit_test")).json.onboarding.paid,false);
    await webhook("checkout.session.async_payment_succeeded",{...event,payment_status:"paid",amount_subtotal:100});
    assert.equal((await send("GET","/api/audits/audit_test")).json.onboarding.paid,false);
    await webhook("checkout.session.async_payment_succeeded",{...event,payment_status:"paid"},now,"evt_success");
    assert.equal((await send("GET","/api/audits/audit_test")).json.onboarding.paid,true);
    assert.equal((await webhook("checkout.session.async_payment_succeeded",{...event,payment_status:"paid"},now,"evt_success")).json.duplicate,true);
    assert.equal((await order("audit_test","annual",1)).status,409);
    await webhook("invoice.payment_failed",{subscription:"sub_test_mock"},now+1);
    assert.equal((await send("GET","/api/audits/audit_test/kit")).status,400);
    await webhook("invoice.paid",{subscription:"sub_test_mock",status:"paid",currency:"eur",amount_paid:17900,billing_reason:"subscription_cycle"},now+2);
    assert.equal((await send("GET","/api/audits/audit_test")).json.onboarding.paid,true);
    await webhook("customer.subscription.deleted",{id:"sub_test_mock"},now+3);
    assert.equal((await send("GET","/api/audits/audit_test/kit")).status,400);
    await webhook("checkout.session.async_payment_succeeded",{...event,payment_status:"paid"},now+4);
    assert.equal((await send("GET","/api/audits/audit_test")).json.onboarding.paid,false);
    seed("audit_team");assert.equal((await order("audit_team","team",6)).json.onboarding.amount,787);
    assert.equal((await checkout("audit_team","team",6)).json.mode,"quote");
    process.env.CARIFIVE_TEAM_READY="1";
    // The mock only, not an actual Stripe checkout, supports the team line items.
    assert.equal((await checkout("audit_team","team",6)).json.mode,"stripe");
    const body=new URLSearchParams(calls.at(-1).body);assert.equal(body.get("line_items[1][quantity]"),"3");
  } finally{
    await new Promise(r=>app.close(r));app.store.close();fs.rmSync(data,{recursive:true,force:true});
    for(const [k,v] of Object.entries(before))if(v===undefined)delete process.env[k];else process.env[k]=v;
  }
});
