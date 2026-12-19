import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("tracking rejects stale coordinates and duplicate location idempotency", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Map Tenant");
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const session=await fetch(`${base}/api/v1/tracking/sessions`,{method:"POST",headers,body:JSON.stringify({tenantId:owner.tenantId,expiresAt:"2027-01-01T00:00:00Z"})});
    const sessionText=await session.text();
    assert.equal(session.status,201,sessionText);
    const sessionJson=JSON.parse(sessionText) as {data:{id:string}};
    const stale=await fetch(`${base}/api/v1/tracking/sessions/${sessionJson.data.id}/location`,{method:"POST",headers,body:JSON.stringify({latitude:17.385,longitude:78.486,capturedAt:"2020-01-01T00:00:00Z",idempotencyKey:"location-1"})});
    assert.equal(stale.status,422);
    const current=new Date(Date.now()-1000).toISOString();
    const currentUpdate=await fetch(`${base}/api/v1/tracking/sessions/${sessionJson.data.id}/location`,{method:"POST",headers,body:JSON.stringify({latitude:17.385,longitude:78.486,capturedAt:current,idempotencyKey:"location-2"})});
    assert.equal(currentUpdate.status,201,await currentUpdate.text());
    const duplicate=await fetch(`${base}/api/v1/tracking/sessions/${sessionJson.data.id}/location`,{method:"POST",headers,body:JSON.stringify({latitude:17.385,longitude:78.486,capturedAt:current,idempotencyKey:"location-2"})});
    assert.equal(duplicate.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
