import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness, createOwnerSession } from "./harness.js";

async function withServer<T>(
  handler: (baseUrl: string, harness: Awaited<ReturnType<typeof createHarness>>) => Promise<T>,
): Promise<T> {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port.");
    return await handler(`http://127.0.0.1:${address.port}`, harness);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    await harness.database.close();
  }
}

test("tenant membership constrains employee APIs and employee grants stay least-privilege", async () => {
  await withServer(async (baseUrl, harness) => {
    const owner = await createOwnerSession(harness.database);
    const ownerCookie = `oss_access=${owner.token}`;

    const deniedOtherTenant = await fetch(`${baseUrl}/api/v1/tenants/00000000-0000-0000-0000-000000000001/employees`, {
      headers: { cookie: ownerCookie },
    });
    assert.equal(deniedOtherTenant.status, 403);

    const created = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees`, {
      method: "POST",
      headers: {
        cookie: ownerCookie,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        fullName: "Store Assistant",
        phone: "+14155550125",
        permissionKeys: ["dashboard.read", "products.manage", "inventory.manage", "orders.manage"],
      }),
    });
    assert.equal(created.status, 201);
    const invitation = await created.json() as { data: { challengeId: string; testCode: string } };
    assert.equal(invitation.data.testCode, "1234");

    const verified = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
      method: "POST",
      headers: { origin: "http://localhost:5173", "content-type": "application/json" },
      body: JSON.stringify({ challengeId: invitation.data.challengeId, code: invitation.data.testCode }),
    });
    assert.equal(verified.status, 200);
    const employeeCookies = verified.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

    const employeeContext = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { cookie: employeeCookies },
    });
    const employeeData = await employeeContext.json() as {
      data: { user: { id: string; permissions: Array<{ key: string; tenantId: string | null }> } };
    };
    assert.deepEqual(
      employeeData.data.user.permissions.map((permission) => permission.key).sort(),
      ["dashboard.read", "inventory.manage", "orders.manage", "products.manage"],
    );

    const employeeDenied = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees`, {
      headers: { cookie: employeeCookies },
    });
    assert.equal(employeeDenied.status, 403);

    const profileUpdate = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees/${employeeData.data.user.id}`, {
      method: "PATCH",
      headers: {
        cookie: ownerCookie,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({ fullName: "Store Assistant Updated", jobTitle: "Inventory Clerk" }),
    });
    assert.equal(profileUpdate.status, 204);
    const employees = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees`, {
      headers: { cookie: ownerCookie },
    });
    const employeeList = await employees.json() as {
      data: { items: Array<{ fullName: string; jobTitle: string }> };
    };
    assert.equal(employeeList.data.items[0]?.fullName, "Store Assistant Updated");
    assert.equal(employeeList.data.items[0]?.jobTitle, "Inventory Clerk");

    const deniedPrivilegeGrant = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees/${employeeData.data.user.id}/permissions`, {
      method: "PATCH",
      headers: { cookie: employeeCookies, "content-type": "application/json" },
      body: JSON.stringify({ permissionKeys: [] }),
    });
    assert.equal(deniedPrivilegeGrant.status, 403);

    const rejectedEscalation = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees/${employeeData.data.user.id}/permissions`, {
      method: "PATCH",
      headers: {
        cookie: ownerCookie,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({ permissionKeys: ["payments.read"] }),
    });
    assert.equal(rejectedEscalation.status, 422);

    const deactivated = await fetch(`${baseUrl}/api/v1/tenants/${owner.tenantId}/employees/${employeeData.data.user.id}/status`, {
      method: "PATCH",
      headers: {
        cookie: ownerCookie,
        origin: "http://localhost:5173",
        "content-type": "application/json",
      },
      body: JSON.stringify({ status: "disabled" }),
    });
    assert.equal(deactivated.status, 204);
    const revokedTenantPermissions = await fetch(
      `${baseUrl}/api/v1/auth/permissions?tenantId=${owner.tenantId}`,
      { headers: { cookie: employeeCookies } },
    );
    assert.equal(revokedTenantPermissions.status, 403);
  });
});
