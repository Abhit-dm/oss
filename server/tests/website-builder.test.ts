import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("website templates and tenant website APIs are available", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config,harness.auth,harness.repository,harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve)=>server.once("listening",resolve));
    const address=server.address();
    if(!address || typeof address==="string") throw new Error("Test server did not bind.");
    const base=`http://127.0.0.1:${address.port}`;
    const response=await fetch(`${base}/api/v1/websites/templates`,{headers:{origin:"http://localhost:5173"}});
    assert.equal(response.status,200);
    const body=await response.json() as {data:{items:Array<{id:string}>}};
    // Only the two prebuilt templates (ecommerce and services) are offered.
    assert.deepEqual(body.data.items.map((item) => item.id).sort(), ["ecommerce-store", "services-studio"]);
  } finally {
    await new Promise<void>((resolve)=>server.close(()=>resolve()));
    await harness.client.close();
  }
});
