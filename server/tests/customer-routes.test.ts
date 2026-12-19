import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

test("customers manage addresses and see their cart totals, including removing items", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;

    const challenge = await harness.auth.startOtp({
      phone: "+14155550951",
      purpose: "register",
      registration: { fullName: "Cart Customer", email: null, accountType: "customer" },
      remoteAddress: "127.0.0.1",
    });
    const session = await harness.auth.verifyOtp({ challengeId: challenge.challengeId, code: "1234", remoteAddress: "127.0.0.1" });
    const cookie = `oss_access=${session.tokens.accessToken}`;
    const call = (method: string, path: string, body?: unknown) =>
      fetch(`${base}${path}`, {
        method,
        headers: { origin: "http://localhost:5173", cookie, ...(body !== undefined ? { "content-type": "application/json" } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    const owner = await harness.database.query<{ id: string }>(
      "INSERT INTO users (full_name, phone_e164, status, phone_verified_at) VALUES ('Shop Owner', '+14155550952', 'active', now()) RETURNING id",
    );
    const category = await harness.database.query<{ id: string }>("SELECT id FROM business_categories WHERE business_kind = 'product' LIMIT 1");
    const business = await harness.database.query<{ id: string }>(
      "INSERT INTO businesses (owner_user_id, category_id, business_kind, name, status) VALUES ($1, $2, 'product', 'Cart Shop', 'active') RETURNING id",
      [owner.rows[0]!.id, category.rows[0]!.id],
    );
    const product = await harness.database.query<{ id: string }>(
      "INSERT INTO products (business_id, name, slug, regular_price_minor, tax_percent, stock_quantity, status) VALUES ($1, 'Tea', 'tea', 1000, 10, 5, 'active') RETURNING id",
      [business.rows[0]!.id],
    );
    const businessId = business.rows[0]!.id;
    const productId = product.rows[0]!.id;

    const emptyAddresses = await (await call("GET", "/api/v1/customer/addresses")).json() as { data: unknown[] };
    assert.equal(emptyAddresses.data.length, 0);

    const created = await call("POST", "/api/v1/customer/addresses", {
      label: "Home", fullName: "Cart Customer", phone: "+14155550951", addressLine1: "7 Garden Lane",
      city: "Bengaluru", state: "Karnataka", pinCode: "560001", isDefault: true,
    });
    assert.equal(created.status, 201);
    const invalid = await call("POST", "/api/v1/customer/addresses", {
      fullName: "Cart Customer", phone: "+14155550951", addressLine1: "7 Garden Lane",
      city: "Bengaluru", state: "Karnataka", pinCode: "5600",
    });
    assert.equal(invalid.status, 422);

    const addresses = await (await call("GET", "/api/v1/customer/addresses")).json() as { data: Array<{ id: string; pinCode: string; isDefault: boolean }> };
    assert.equal(addresses.data.length, 1);
    assert.equal(addresses.data[0]!.pinCode, "560001");
    assert.equal(addresses.data[0]!.isDefault, true);

    assert.equal((await call("POST", "/api/v1/cart/items", { businessId, productId, quantity: 3 })).status < 300, true);
    const cart = await (await call("GET", `/api/v1/cart?businessId=${businessId}`)).json() as {
      data: { items: Array<{ lineTotalMinor: number; taxMinor: number }>; subtotalMinor: number; taxMinor: number; totalMinor: number };
    };
    assert.equal(cart.data.subtotalMinor, 3000);
    assert.equal(cart.data.taxMinor, 300);
    assert.equal(cart.data.totalMinor, 3300);

    const removed = await call("DELETE", `/api/v1/cart/items?businessId=${businessId}&productId=${productId}`);
    assert.equal(removed.status, 204);
    const emptyCart = await (await call("GET", `/api/v1/cart?businessId=${businessId}`)).json() as { data: { items: unknown[]; totalMinor: number } };
    assert.equal(emptyCart.data.items.length, 0);
    assert.equal(emptyCart.data.totalMinor, 0);

    const deleted = await call("DELETE", `/api/v1/customer/addresses/${addresses.data[0]!.id}`);
    assert.equal(deleted.status, 204);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await harness.client.close();
  }
});
