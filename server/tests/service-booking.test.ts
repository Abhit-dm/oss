import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("tenant service provider schedules prevent double booking", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Service Test");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'service','Service Test','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address(); if(!address||typeof address==="string") throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const ownerHeaders={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const serviceResponse=await fetch(`${base}/api/v1/services`,{method:"POST",headers:ownerHeaders,body:JSON.stringify({businessId:business.rows[0]!.id,name:"AC Repair",pricingType:"fixed",regularPriceMinor:150000,durationMinutes:60})});
    const serviceText=await serviceResponse.text();
    assert.equal(serviceResponse.status,201,serviceText);
    const serviceId=((JSON.parse(serviceText)) as {data:{id:string}}).data.id;
    await harness.database.query("UPDATE services SET status='active' WHERE id=$1",[serviceId]);

    const providerResponse=await fetch(`${base}/api/v1/service-providers`,{method:"POST",headers:ownerHeaders,body:JSON.stringify({businessId:business.rows[0]!.id,name:"Alex"})});
    const providerText=await providerResponse.text();
    assert.equal(providerResponse.status,201,providerText);
    const providerId=((JSON.parse(providerText)) as {data:{id:string}}).data.id;
    const assigned=await fetch(`${base}/api/v1/services/${serviceId}/providers/${providerId}`,{method:"POST",headers:ownerHeaders});
    assert.equal(assigned.status,204);
    const scheduled=await fetch(`${base}/api/v1/service-providers/${providerId}/schedules`,{method:"POST",headers:ownerHeaders,body:JSON.stringify({weekday:1,startTime:"09:00",endTime:"17:00"})});
    assert.equal(scheduled.status,201,await scheduled.text());

    const challenge=await harness.auth.startOtp({phone:"+14155550999",purpose:"register",registration:{fullName:"Service Customer",email:null},remoteAddress:"127.0.0.1"});
    const customer=await harness.auth.verifyOtp({challengeId:challenge.challengeId,code:"1234",remoteAddress:"127.0.0.1"});
    const customerHeaders={origin:"http://localhost:5173",cookie:`oss_access=${customer.tokens.accessToken}`,"content-type":"application/json"};
    const starts="2027-01-04T10:00:00Z";
    const first=await fetch(`${base}/api/v1/service-appointments`,{method:"POST",headers:customerHeaders,body:JSON.stringify({serviceId,providerId,startsAt:starts})});
    assert.equal(first.status,201,await first.text());
    const second=await fetch(`${base}/api/v1/service-appointments`,{method:"POST",headers:customerHeaders,body:JSON.stringify({serviceId,providerId,startsAt:starts})});
    assert.equal(second.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
