import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("bus schedule seat holds prevent a second customer from holding the seat", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Bus Operator");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'product','Bus Operator','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const operator=await harness.database.query<{id:string}>(
    "INSERT INTO bus_operators (business_id,status,operator_name) VALUES ($1,'active','Test Bus Co') RETURNING id",
    [business.rows[0]!.id],
  );
  const bus=await harness.database.query<{id:string}>(
    "INSERT INTO buses (operator_id,registration_number,display_name,bus_type,capacity,active) VALUES ($1,'TS01AB1234','Test Coach','AC Seater',40,true) RETURNING id",
    [operator.rows[0]!.id],
  );
  const seat=await harness.database.query<{id:string}>(
    "INSERT INTO bus_seats (bus_id,seat_code,seat_type,available,fare_minor) VALUES ($1,'A1','seater',true,150000) RETURNING id",
    [bus.rows[0]!.id],
  );
  const route=await harness.database.query<{id:string}>(
    "INSERT INTO bus_routes (operator_id,name,origin,destination) VALUES ($1,'Test Route','Hyderabad','Vijayawada') RETURNING id",
    [operator.rows[0]!.id],
  );
  const schedule=await harness.database.query<{id:string}>(
    "INSERT INTO bus_schedules (operator_id,route_id,bus_id,departure_at,arrival_at,status) VALUES ($1,$2,$3,'2027-01-10 08:00:00+00','2027-01-10 14:00:00+00','published') RETURNING id",
    [operator.rows[0]!.id,route.rows[0]!.id,bus.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address(); if(!address||typeof address==="string") throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const firstChallenge=await harness.auth.startOtp({phone:"+14155550881",purpose:"register",registration:{fullName:"Bus One",email:null},remoteAddress:"127.0.0.1"});
    const first=await harness.auth.verifyOtp({challengeId:firstChallenge.challengeId,code:"1234",remoteAddress:"127.0.0.1"});
    const secondChallenge=await harness.auth.startOtp({phone:"+14155550882",purpose:"register",registration:{fullName:"Bus Two",email:null},remoteAddress:"127.0.0.1"});
    const second=await harness.auth.verifyOtp({challengeId:secondChallenge.challengeId,code:"1234",remoteAddress:"127.0.0.1"});
    const held=await fetch(`${base}/api/v1/bus-schedules/${schedule.rows[0]!.id}/holds`,{
      method:"POST",headers:{origin:"http://localhost:5173",cookie:`oss_access=${first.tokens.accessToken}`,"content-type":"application/json"},
      body:JSON.stringify({seatIds:[seat.rows[0]!.id]}),
    });
    assert.equal(held.status,201,await held.text());
    const secondHeld=await fetch(`${base}/api/v1/bus-schedules/${schedule.rows[0]!.id}/holds`,{
      method:"POST",headers:{origin:"http://localhost:5173",cookie:`oss_access=${second.tokens.accessToken}`,"content-type":"application/json"},
      body:JSON.stringify({seatIds:[seat.rows[0]!.id]}),
    });
    assert.equal(secondHeld.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
