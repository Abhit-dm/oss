import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("Super Admin mobile dashboard is authorized and owner dashboard is denied", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Admin Mobile");
  await harness.database.query(
    "INSERT INTO user_role_assignments (user_id,role_id) SELECT $1,id FROM roles WHERE role_key='super_admin'",
    [owner.userId],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`};
    const dashboard=await fetch(`${base}/api/v1/admin/mobile/dashboard`,{headers});
    assert.equal(dashboard.status,200,await dashboard.text());
    const health=await fetch(`${base}/api/v1/admin/mobile/system-health`,{headers});
    assert.equal(health.status,200);

    await harness.database.query("DELETE FROM user_role_assignments WHERE user_id=$1 AND role_id=(SELECT id FROM roles WHERE role_key='super_admin')",[owner.userId]);
    const denied=await fetch(`${base}/api/v1/admin/mobile/dashboard`,{headers});
    assert.equal(denied.status,403);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
