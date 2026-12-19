import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("fleet blocks overlapping driver and vehicle trips", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Fleet Test");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'product','Fleet Test','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const vehicle=await harness.database.query<{id:string}>(
    "INSERT INTO fleet_vehicles (business_id,name,registration_number,category,status) VALUES ($1,'Test Van','FLEET-100','Van','available') RETURNING id",
    [business.rows[0]!.id],
  );
  const driver=await harness.database.query<{id:string}>(
    "INSERT INTO fleet_drivers (business_id,full_name,identity_status,employment_status,licence_expiry) VALUES ($1,'Verified Driver','verified','active','2027-12-31') RETURNING id",
    [business.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const headers={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const body={businessId:business.rows[0]!.id,vehicleId:vehicle.rows[0]!.id,driverId:driver.rows[0]!.id,tripCategory:"goods",pickupLocation:"Hyderabad","destinationLocation":"Vijayawada","scheduledStart":"2027-01-10T08:00:00Z","expectedEnd":"2027-01-10T12:00:00Z"};
    const first=await fetch(`${base}/api/v1/fleet/trips`,{method:"POST",headers,body:JSON.stringify(body)});
    assert.equal(first.status,201,await first.text());
    const overlap=await fetch(`${base}/api/v1/fleet/trips`,{method:"POST",headers,body:JSON.stringify({...body,pickupLocation:"Secunderabad",scheduledStart:"2027-01-10T10:00:00Z",expectedEnd:"2027-01-10T14:00:00Z"})});
    assert.equal(overlap.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
