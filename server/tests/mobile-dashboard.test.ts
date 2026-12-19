import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("mobile business dashboard returns tenant-owned real summary and blocks another tenant", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Mobile Business");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  await harness.database.query(
    "INSERT INTO businesses (id,tenant_id,owner_user_id,category_id,business_kind,name,status) SELECT $1,$1,$2,$3,'product','Mobile Business','active'",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`};
    const allowed=await fetch(`${base}/api/v1/mobile/business/dashboard?businessId=${owner.tenantId}`,{headers});
    assert.equal(allowed.status,200);
    const allowedBody=await allowed.json() as {data:{business:{id:string};orders:{total:number}}};
    assert.equal(allowedBody.data.business.id,owner.tenantId);
    const tenantTwo=await harness.database.query<{id:string}>("INSERT INTO tenants (name) VALUES ('Mobile Business B') RETURNING id");
    const denied=await fetch(`${base}/api/v1/mobile/business/dashboard?businessId=${tenantTwo.rows[0]!.id}`,{headers});
    assert.equal(denied.status,403);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
