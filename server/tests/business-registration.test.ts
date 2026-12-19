import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { hashOpaqueToken } from "../auth-service.js";
import { createHarness, createOwnerSession } from "./harness.js";

test("business registration supports draft, categories and plans", async () => {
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

test("subscription is paid in cash and business approval needs the recorded receipt", async () => {
  const harness = await createHarness();
  const owner = await createOwnerSession(harness.database);
  const employeeToken = "test-employee-access-token";
  const employee = await harness.database.query<{ id: string }>(
    `INSERT INTO users (full_name, phone_e164, status, phone_verified_at)
     VALUES ('OSS Employee', '+14155550199', 'active', now()) RETURNING id`,
  );
  await harness.database.query(
    `INSERT INTO user_role_assignments (user_id, role_id, tenant_id)
     SELECT $1, id, NULL FROM roles WHERE role_key = 'oss_employee'`,
    [employee.rows[0]!.id],
  );
  await harness.database.query(
    `INSERT INTO user_sessions (user_id, access_token_hash, refresh_token_hash, access_expires_at, refresh_expires_at)
     VALUES ($1, $2, $3, now() + interval '10 minutes', now() + interval '1 day')`,
    [employee.rows[0]!.id, hashOpaqueToken(employeeToken), hashOpaqueToken(`${employeeToken}-refresh`)],
  );
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;
    const ownerHeaders = { origin:"http://localhost:5173", cookie:`oss_access=${owner.token}`, "content-type":"application/json" };
    const employeeHeaders = { origin:"http://localhost:5173", cookie:`oss_access=${employeeToken}`, "content-type":"application/json" };
    const categoryRow = await harness.database.query<{ id: string }>("SELECT id FROM business_categories WHERE code=$1", ["product_clothing"]);
    const planRow = await harness.database.query<{ id: string }>("SELECT id FROM subscription_plans WHERE name='OSS Business Initial'");
    const draft = await fetch(`${base}/api/v1/business/registrations`, {
      method:"POST", headers: ownerHeaders,
      body:JSON.stringify({name:"Cash Clothing Co",categoryId:categoryRow.rows[0]!.id,businessKind:"product",description:"Cash test"}),
    });
    assert.equal(draft.status, 201);
    const businessRow = await harness.database.query<{ id: string }>("SELECT id FROM businesses WHERE name='Cash Clothing Co'");
    const businessId = businessRow.rows[0]!.id;

    const submit = await fetch(`${base}/api/v1/business/registrations/${businessId}/submit`, {
      method:"POST", headers: ownerHeaders,
      body:JSON.stringify({planId:planRow.rows[0]!.id,termsAccepted:true}),
    });
    const submitBody = await submit.text();
    assert.equal(submit.status, 200, submitBody);
    assert.equal((JSON.parse(submitBody) as { data: { status: string } }).data.status, "pending_admin_approval");

    const gateway = await fetch(`${base}/api/v1/business/registrations/${businessId}/payment/initiate`, { method:"POST", headers: ownerHeaders, body:"{}" });
    assert.equal(gateway.status, 404);

    const earlyApproval = await fetch(`${base}/api/v1/admin/businesses/${businessId}/status`, {
      method:"PATCH", headers: employeeHeaders, body:JSON.stringify({status:"active"}),
    });
    assert.equal(earlyApproval.status, 409);
    assert.equal(((await earlyApproval.json()) as { code: string }).code, "PAYMENT_REQUIRED");

    const wrongAmount = await fetch(`${base}/api/v1/admin/businesses/${businessId}/cash-payment`, {
      method:"POST", headers: employeeHeaders, body:JSON.stringify({amountMinor:100,receiptReference:"R-0"}),
    });
    assert.equal(wrongAmount.status, 422);

    const cash = await fetch(`${base}/api/v1/admin/businesses/${businessId}/cash-payment`, {
      method:"POST", headers: employeeHeaders, body:JSON.stringify({amountMinor:99900,receiptReference:"R-1001"}),
    });
    assert.equal(cash.status, 201, await cash.text());

    const approval = await fetch(`${base}/api/v1/admin/businesses/${businessId}/status`, {
      method:"PATCH", headers: employeeHeaders, body:JSON.stringify({status:"active"}),
    });
    assert.equal(approval.status, 204, await approval.text());

    const ownerApproval = await fetch(`${base}/api/v1/admin/businesses/${businessId}/status`, {
      method:"PATCH", headers: ownerHeaders, body:JSON.stringify({status:"active"}),
    });
    assert.equal(ownerApproval.status, 403);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await harness.client.close();
  }
});
