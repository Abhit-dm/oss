import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("hotel inventory rejects a request that exceeds a stay-night room availability", async () => {
  const harness=await createHarness();
  const owner=await createOwnerSession(harness.database,"Hotel Test");
  const category=await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business=await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'service','Hotel Test','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const app=createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server=app.listen(0);
  try{
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();if(!address||typeof address==="string")throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const ownerHeaders={origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};
    const hotelResponse=await fetch(`${base}/api/v1/hotels`,{method:"POST",headers:ownerHeaders,body:JSON.stringify({businessId:business.rows[0]!.id,name:"Test Hotel",propertyType:"hotel",city:"Hyderabad"})});
    const hotelText=await hotelResponse.text();
    assert.equal(hotelResponse.status,201,hotelText);
    const hotelId=((JSON.parse(hotelText)) as {data:{id:string}}).data.id;
    const roomResponse=await fetch(`${base}/api/v1/hotels/${hotelId}/room-types`,{method:"POST",headers:ownerHeaders,body:JSON.stringify({name:"Standard",capacityAdults:2,capacityChildren:1,totalRooms:1})});
    const roomText=await roomResponse.text();assert.equal(roomResponse.status,201,roomText);
    const roomTypeId=((JSON.parse(roomText)) as {data:{id:string}}).data.id;
    for(const date of ["2027-02-10","2027-02-11"]){
      const inventory=await fetch(`${base}/api/v1/hotel-room-types/${roomTypeId}/inventory`,{method:"PUT",headers:ownerHeaders,body:JSON.stringify({stayDate:date,totalRooms:1,blockedRooms:0})});
      assert.equal(inventory.status,204,await inventory.text());
      const rate=await fetch(`${base}/api/v1/hotel-room-types/${roomTypeId}/rates`,{method:"PUT",headers:ownerHeaders,body:JSON.stringify({stayDate:date,basePriceMinor:500000,mealPlan:"room_only"})});
      assert.equal(rate.status,204,await rate.text());
    }
    const customerChallenge=await harness.auth.startOtp({phone:"+14155550777",purpose:"register",registration:{fullName:"Hotel Guest",email:null},remoteAddress:"127.0.0.1"});
    const customer=await harness.auth.verifyOtp({challengeId:customerChallenge.challengeId,code:"1234",remoteAddress:"127.0.0.1"});
    const customerHeaders={origin:"http://localhost:5173",cookie:`oss_access=${customer.tokens.accessToken}`,"content-type":"application/json"};
    const hold=await fetch(`${base}/api/v1/hotel-room-types/${roomTypeId}/holds`,{method:"POST",headers:customerHeaders,body:JSON.stringify({checkIn:"2027-02-10",checkOut:"2027-02-12",rooms:1,adults:2,children:0,mealPlan:"room_only"})});
    assert.equal(hold.status,201,await hold.text());
    const second=await fetch(`${base}/api/v1/hotel-room-types/${roomTypeId}/holds`,{method:"POST",headers:customerHeaders,body:JSON.stringify({checkIn:"2027-02-10",checkOut:"2027-02-12",rooms:1,adults:1,children:0,mealPlan:"room_only"})});
    assert.equal(second.status,409);
  }finally{
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
