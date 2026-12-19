import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("affiliate commission cannot be duplicated for the same source event", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Affiliate Test");
  await harness.database.query(
    "INSERT INTO user_role_assignments (user_id,role_id) SELECT $1,id FROM roles WHERE role_key='super_admin'",
    [owner.userId],
  );
  const affiliateUser=await harness.database.query<{id:string}>(
    "INSERT INTO users (full_name,phone_e164,status,phone_verified_at) VALUES ('Affiliate','+14155550666','active',now()) RETURNING id",
  );
  const affiliate=await harness.database.query<{id:string}>(
    "INSERT INTO affiliates (user_id,affiliate_code,status) VALUES ($1,'AFF-TEST-1001','active') RETURNING id",
    [affiliateUser.rows[0]!.id],
  );
  const referral=await harness.database.query<{id:string}>(
    "INSERT INTO affiliate_referrals (affiliate_id,referral_type,status) VALUES ($1,'subscription','eligible') RETURNING id",
    [affiliate.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const first=await fetch(`${base}/api/v1/admin/affiliate-commissions`,{method:"POST",headers,body:JSON.stringify({affiliateCode:"AFF-TEST-1001",referralId:referral.rows[0]!.id,sourceType:"subscription_payment",sourceReference:"payment-1001",amountMinor:50000})});
    assert.equal(first.status,201,await first.text());
    const second=await fetch(`${base}/api/v1/admin/affiliate-commissions`,{method:"POST",headers,body:JSON.stringify({affiliateCode:"AFF-TEST-1001",referralId:referral.rows[0]!.id,sourceType:"subscription_payment",sourceReference:"payment-1001",amountMinor:50000})});
    assert.equal(second.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
