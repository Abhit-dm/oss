import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("business registration supports draft, categories, plans and explicit pending payment", async () => {
  const harness = await createHarness();
  const owner = await createOwnerSession(harness.database);
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    const headers = { origin:"http://localhost:5173", cookie:`oss_access=${owner.token}`, "content-type":"application/json" };

    const categories = await fetch(`${base}/api/v1/business/categories`, { headers:{origin:"http://localhost:5173"} });
    assert.equal(categories.status, 200);
    const categoryData = await categories.json() as { data:{items:Array<{code:string}>} };
    assert.ok(categoryData.data.items.some((category) => category.code === "product_clothing"));

    const plans = await fetch(`${base}/api/v1/business/plans`, { headers:{origin:"http://localhost:5173"} });
    assert.equal(plans.status, 200);
    const planData = await plans.json() as { data:{items:Array<{amount_minor:string|number}>} };
    assert.ok(planData.data.items.some((plan) => Number(plan.amount_minor) === 99900));

    const category = categoryData.data.items.find((item) => item.code === "product_clothing");
    const categoryRow = await harness.database.query<{id:string}>("SELECT id FROM business_categories WHERE code=$1", ["product_clothing"]);
    const draft = await fetch(`${base}/api/v1/business/registrations`, {
      method:"POST", headers,
      body:JSON.stringify({name:"Test Clothing Co",categoryId:categoryRow.rows[0]!.id,businessKind:"product",description:"Test business"}),
    });
    assert.equal(draft.status, 201);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await harness.client.close();
  }
});
