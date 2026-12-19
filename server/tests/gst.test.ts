import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("GST engine calculates IGST and snapshot taxation for tenant invoices", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"GST Tenant");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'product','GST Tenant','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const profile=await fetch(`${base}/api/v1/gst/profile`,{method:"POST",headers,body:JSON.stringify({businessId:business.rows[0]!.id,legalName:"GST Tenant Pvt Ltd",gstin:"36ABCDE1234F1Z5",pan:"ABCDE1234F",stateCode:"36",stateName:"Telangana"})});
    assert.equal(profile.status,201,await profile.text());
    const rule=await fetch(`${base}/api/v1/gst/rules`,{method:"POST",headers,body:JSON.stringify({businessId:business.rows[0]!.id,code:"TEST-IGST",hsnSac:"6101",classification:"taxable",gstPercent:18,cessPercent:0,pricingMode:"exclusive",effectiveFrom:"2020-01-01"})});
    assert.equal(rule.status,201,await rule.text());
    const calculation=await fetch(`${base}/api/v1/gst/calculate`,{method:"POST",headers,body:JSON.stringify({businessId:business.rows[0]!.id,sourceType:"order",sourceReference:"gst-order-1",taxRuleCode:"TEST-IGST",supplierStateCode:"36",customerStateCode:"29",taxableMinor:100000,transactionDate:"2026-12-17"})});
    const text=await calculation.text();
    assert.equal(calculation.status,200,text);
    const body=JSON.parse(text) as {data:{taxableMinor:number;cgstMinor:number;sgstMinor:number;igstMinor:number;totalTaxMinor:number}};
    assert.equal(body.data.taxableMinor,100000);
    assert.equal(body.data.cgstMinor,0);
    assert.equal(body.data.sgstMinor,0);
    assert.equal(body.data.igstMinor,18000);
    assert.equal(body.data.totalTaxMinor,18000);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
