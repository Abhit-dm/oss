import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("accounting rejects unbalanced journals and posts balanced tenant journals", async () => {
  const harness = await createHarness();
  const owner = await createOwnerSession(harness.database, "Accounting Test");
  const category = await harness.database.query<{id:string}>("SELECT id FROM business_categories LIMIT 1");
  const business = await harness.database.query<{id:string}>(
    "INSERT INTO businesses (tenant_id,owner_user_id,category_id,business_kind,name,status) VALUES ($1,$2,$3,'service','Accounting Test','active') RETURNING id",
    [owner.tenantId,owner.userId,category.rows[0]!.id],
  );
  const businessId = business.rows[0]!.id;
  const app = createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening",resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = {origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`,"content-type":"application/json"};

    const createAccount = async (code:string,name:string,type:"asset"|"expense") => {
      const response=await fetch(`${base}/api/v1/accounting/accounts`,{method:"POST",headers,body:JSON.stringify({businessId,code,name,accountType:type})});
      const text=await response.text();
      assert.equal(response.status,201,text);
      return ((JSON.parse(text)) as {data:{id:string}}).data.id;
    };
    const cash=await createAccount("1000","Cash","asset");
    const sales=await createAccount("4000","Sales","expense");

    const unbalanced=await fetch(`${base}/api/v1/accounting/journal-entries`,{method:"POST",headers,body:JSON.stringify({
      businessId,entryNumber:"JE-1",entryDate:"2026-12-17",description:"Unbalanced",
      lines:[{accountId:cash,debitMinor:10000},{accountId:sales,creditMinor:9000}],
    })});
    assert.equal(unbalanced.status,422);

    const balanced=await fetch(`${base}/api/v1/accounting/journal-entries`,{method:"POST",headers,body:JSON.stringify({
      businessId,entryNumber:"JE-2",entryDate:"2026-12-17",description:"Balanced",
      lines:[{accountId:cash,debitMinor:10000},{accountId:sales,creditMinor:10000}],
    })});
    const balancedText=await balanced.text();
    assert.equal(balanced.status,201,balancedText);
    const entry=((JSON.parse(balancedText)) as {data:{id:string}}).data.id;
    const posted=await fetch(`${base}/api/v1/accounting/journal-entries/${entry}/post`,{method:"POST",headers,body:JSON.stringify({businessId})});
    assert.equal(posted.status,204);
    const trial=await fetch(`${base}/api/v1/accounting/trial-balance?businessId=${businessId}`,{headers:{origin:"http://localhost:5173",cookie:`oss_access=${owner.token}`}});
    assert.equal(trial.status,200);
  } finally {
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
