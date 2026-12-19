import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("billing keeps customer invoices separate and rejects duplicate payment idempotency", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Billing Test");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'product','Billing Test','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const invoice=await fetch(`${base}/api/v1/billing/customer-invoices`,{method:"POST",headers,body:JSON.stringify({
      businessId:business.rows[0]!.id,sourceType:"order",sourceReference:"order-123",invoiceNumber:"INV-2026-0001",
      subtotalMinor:100000,discountMinor:10000,cashbackMinor:5000,taxPercent:18,cgstMinor:7650,sgstMinor:7650,
      additionalChargesMinor:0,grandTotalMinor:100300,
    })});
    const text=await invoice.text();assert.equal(invoice.status,201,text);
    const id=((JSON.parse(text)) as {data:{id:string}}).data.id;
    const payment=await fetch(`${base}/api/v1/billing/payments`,{method:"POST",headers,body:JSON.stringify({
      invoiceKind:"customer",invoiceId:id,provider:"sandbox",providerReference:"pay-123",idempotencyKey:"payment-123",
      amountMinor:100300,currency:"INR",status:"paid",
    })});
    assert.equal(payment.status,201,await payment.text());
    const duplicate=await fetch(`${base}/api/v1/billing/payments`,{method:"POST",headers,body:JSON.stringify({
      invoiceKind:"customer",invoiceId:id,provider:"sandbox",providerReference:"pay-123",idempotencyKey:"payment-123",
      amountMinor:100300,currency:"INR",status:"paid",
    })});
    assert.equal(duplicate.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
