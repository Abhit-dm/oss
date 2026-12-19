import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("CRM reward ledger prevents duplicate cashback and coupon expiry is enforced", async () => {
  const harness=await createHarness();
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const customerChallenge=await harness.auth.startOtp({phone:"+14155550701",purpose:"register",registration:{fullName:"CRM Customer",email:null},remoteAddress:"127.0.0.1"});
    const customer=await harness.auth.verifyOtp({challengeId:customerChallenge.challengeId,code:"1234",remoteAddress:"127.0.0.1"});

    const bootstrap=await harness.database.query<{id:string}>("SELECT id FROM users WHERE phone_e164='+14155550701'");
    await harness.database.query(
      "INSERT INTO user_role_assignments (user_id,role_id) SELECT $1,id FROM roles WHERE role_key='super_admin'",
      [bootstrap.rows[0]!.id],
    );
    await harness.database.query("UPDATE users SET status='active' WHERE id=$1",[bootstrap.rows[0]!.id]);
    const adminHeaders={origin:"http://localhost:5173",cookie:`oss_access=${customer.tokens.accessToken}`,"content-type":"application/json"};
    const cashback=await fetch(`${base}/api/v1/crm/rewards/cashback`,{method:"POST",headers:adminHeaders,body:JSON.stringify({customerId:bootstrap.rows[0]!.id,sourceType:"order",sourceReference:"order-1",amountMinor:5000,kind:"earn",idempotencyKey:"cashback-1"})});
    assert.equal(cashback.status,201,await cashback.text());
    const duplicate=await fetch(`${base}/api/v1/crm/rewards/cashback`,{method:"POST",headers:adminHeaders,body:JSON.stringify({customerId:bootstrap.rows[0]!.id,sourceType:"order",sourceReference:"order-1",amountMinor:5000,kind:"earn",idempotencyKey:"cashback-1"})});
    assert.equal(duplicate.status,409);

    const coupon=await harness.database.query<{id:string}>(
      "INSERT INTO crm_coupons (code,name,discount_type,discount_value,expires_at,status) VALUES ('OLD50','Old coupon','fixed',5000,'2020-01-01T00:00:00Z','active') RETURNING id",
    );
    const validate=await fetch(`${base}/api/v1/crm/coupons/${coupon.rows[0]!.id}/validate`,{method:"POST",headers:{origin:"http://localhost:5173",cookie:`oss_access=${customer.tokens.accessToken}`,"content-type":"application/json"},body:JSON.stringify({orderMinor:100000})});
    assert.equal(validate.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
