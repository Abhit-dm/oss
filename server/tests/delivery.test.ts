import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("two delivery partners cannot accept the same assignment", async () => {
  const harness=await createHarness();
  const challengeOne=await harness.auth.startOtp({phone:"+14155550771",purpose:"register",registration:{fullName:"Delivery One",email:null},remoteAddress:"127.0.0.1"});
  const riderOne=await harness.auth.verifyOtp({challengeId:challengeOne.challengeId,code:"1234",remoteAddress:"127.0.0.1"});
  const challengeTwo=await harness.auth.startOtp({phone:"+14155550772",purpose:"register",registration:{fullName:"Delivery Two",email:null},remoteAddress:"127.0.0.1"});
  const riderTwo=await harness.auth.verifyOtp({challengeId:challengeTwo.challengeId,code:"1234",remoteAddress:"127.0.0.1"});
  await harness.database.query("INSERT INTO user_role_assignments (user_id,role_id) SELECT $1,id FROM roles WHERE role_key='delivery_boy'",[riderOne.user.id]);
  await harness.database.query("INSERT INTO user_role_assignments (user_id,role_id) SELECT $1,id FROM roles WHERE role_key='delivery_boy'",[riderTwo.user.id]);
  const profileOne=await harness.database.query<{id:string}>(
    "INSERT INTO delivery_profiles (user_id,full_name,approval_status,verification_status,availability_status) VALUES ($1,'Delivery One','approved','verified','online') RETURNING id",
    [riderOne.user.id],
  );
  const profileTwo=await harness.database.query<{id:string}>(
    "INSERT INTO delivery_profiles (user_id,full_name,approval_status,verification_status,availability_status) VALUES ($1,'Delivery Two','approved','verified','online') RETURNING id",
    [riderTwo.user.id],
  );
  const tenant=await harness.database.query<{id:string}>("INSERT INTO tenants (name) VALUES ('Delivery Tenant') RETURNING id");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'product','Delivery Tenant','active') RETURNING id",
    [tenant.rows[0]!.id,riderOne.user.id,category.rows[0]!.id],
  );
  const assignment=await harness.database.query<{id:string}>(
    "INSERT INTO delivery_assignments (business_id,status,pickup_address,delivery_address,assignment_expires_at) VALUES ($1,'assigned','Pickup','Drop',now()+interval '10 minutes') RETURNING id",
    [business.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headersOne={origin:"http://localhost:5173",cookie:`oss_access=${riderOne.tokens.accessToken}`};
    const headersTwo={origin:"http://localhost:5173",cookie:`oss_access=${riderTwo.tokens.accessToken}`};
    const first=await fetch(`${base}/api/v1/delivery/assignments/${assignment.rows[0]!.id}/accept`,{method:"POST",headers:headersOne});
    assert.equal(first.status,204);
    const second=await fetch(`${base}/api/v1/delivery/assignments/${assignment.rows[0]!.id}/accept`,{method:"POST",headers:headersTwo});
    assert.equal(second.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
