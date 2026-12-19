import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness,createOwnerSession } from "./harness.js";

test("tenant owner can create and marketplace can list an active product", async()=>{
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Commerce A");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories WHERE code='product_clothing' LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'product','Commerce A','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const ownership=await harness.database.query("SELECT id,owner_user_id FROM businesses WHERE id=$1",[business.rows[0]!.id]);
  assert.equal((ownership.rows[0] as {owner_user_id?:string})?.owner_user_id,owner.userId);
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();
    if(!address||typeof address==="string") throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const me=await fetch(`${base}/api/v1/auth/me`,{headers:{origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`}});
    const meBody=await me.json() as {data:{user:{id:string}}};
    assert.equal(meBody.data.user.id,owner.userId);
    const routeOwnership=await harness.database.query<{owner_user_id:string}>("SELECT owner_user_id FROM businesses WHERE id=$1",[business.rows[0]!.id]);
    assert.equal(routeOwnership.rows[0]?.owner_user_id,meBody.data.user.id);
    const created=await fetch(`${base}/api/v1/businesses/${business.rows[0]!.id}/products`,{method:"POST",headers,body:JSON.stringify({name:"Test Jacket",regularPriceMinor:9999,status:"draft"})});
    assert.equal(created.status,201,await created.text());
    const listed=await fetch(`${base}/api/v1/businesses/${business.rows[0]!.id}/products`,{headers});
    assert.equal(listed.status,200);
    const marketplace=await fetch(`${base}/api/v1/marketplace/products`,{headers:{origin:"http://localhost:5173"}});
    assert.equal(marketplace.status,200);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
