import assert from "node:assert/strict";
import test from "node:test";
import { createApp } from "../app.js";
import { createHarness } from "./harness.js";

type Session = { userId: string; cookie: string };

test("businesses route pincode orders into one claimable route that an agent completes stop by stop", async () => {
  const harness = await createHarness();
  const app = createApp(harness.config, harness.auth, harness.repository, harness.database);
  const server = app.listen(0);
  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind.");
    const base = `http://127.0.0.1:${address.port}`;

    const signup = async (phone: string, fullName: string, accountType?: "customer" | "business_owner" | "delivery_boy"): Promise<Session> => {
      const challenge = await harness.auth.startOtp({
        phone,
        purpose: "register",
        registration: { fullName, email: null, accountType },
        remoteAddress: "127.0.0.1",
      });
      const session = await harness.auth.verifyOtp({
        challengeId: challenge.challengeId,
        code: "1234",
        remoteAddress: "127.0.0.1",
      });
      return { userId: session.user.id, cookie: `oss_access=${session.tokens.accessToken}` };
    };
    const call = (method: string, path: string, session: Session | null, body?: unknown) =>
      fetch(`${base}${path}`, {
        method,
        headers: {
          origin: "http://localhost:5173",
          ...(session ? { cookie: session.cookie } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

    const owner = await signup("+14155550901", "Shop Owner", "business_owner");
    const customerOne = await signup("+14155550902", "Customer One", "customer");
    const customerTwo = await signup("+14155550903", "Customer Two", "customer");
    const agent = await signup("+14155550904", "Delivery Agent", "delivery_boy");
    const admin = await signup("+14155550905", "OSS Admin");
    await harness.database.query("INSERT INTO user_role_assignments (user_id, role_id) SELECT $1, id FROM roles WHERE role_key = 'super_admin'", [admin.userId]);

    const category = await harness.database.query<{ id: string }>("SELECT id FROM business_categories WHERE business_kind = 'product' LIMIT 1");
    const business = await harness.database.query<{ id: string }>(
      `INSERT INTO businesses (owner_user_id, category_id, business_kind, name, status)
       VALUES ($1, $2, 'product', 'Route Test Store', 'active') RETURNING id`,
      [owner.userId, category.rows[0]!.id],
    );
    const businessId = business.rows[0]!.id;
    await harness.database.query(
      "INSERT INTO business_addresses (business_id, door_number, street, city, state, pin_code, is_registered) VALUES ($1, '1', 'Main Road', 'Bengaluru', 'Karnataka', '560001', true)",
      [businessId],
    );
    const product = await harness.database.query<{ id: string }>(
      `INSERT INTO products (business_id, name, slug, regular_price_minor, tax_percent, stock_quantity, status)
       VALUES ($1, 'Filter Coffee', 'filter-coffee', 10000, 0, 20, 'active') RETURNING id`,
      [businessId],
    );
    const productId = product.rows[0]!.id;

    const pincodes = await call("PUT", `/api/v1/businesses/${businessId}/delivery-pincodes`, owner, { pinCodes: ["560001"] });
    assert.equal(pincodes.status, 200);

    const addressInDelivery = await harness.database.query<{ id: string }>(
      `INSERT INTO customer_addresses (customer_id, full_name, phone, address_line1, city, state, pin_code)
       VALUES ($1, 'Customer One', '+14155550902', '12 Park Street', 'Bengaluru', 'Karnataka', '560001') RETURNING id`,
      [customerOne.userId],
    );
    const addressTwo = await harness.database.query<{ id: string }>(
      `INSERT INTO customer_addresses (customer_id, full_name, phone, address_line1, city, state, pin_code)
       VALUES ($1, 'Customer Two', '+14155550903', '4 Lake View', 'Bengaluru', 'Karnataka', '560001') RETURNING id`,
      [customerTwo.userId],
    );
    const outOfArea = await harness.database.query<{ id: string }>(
      `INSERT INTO customer_addresses (customer_id, full_name, phone, address_line1, city, state, pin_code)
       VALUES ($1, 'Customer One', '+14155550902', 'Far Away Lane', 'Delhi', 'Delhi', '110001') RETURNING id`,
      [customerOne.userId],
    );

    const addToCart = await call("POST", "/api/v1/cart/items", customerOne, { businessId, productId, quantity: 2 });
    assert.ok(addToCart.status >= 200 && addToCart.status < 300, `add to cart failed with ${addToCart.status}`);
    const blocked = await call("POST", "/api/v1/orders/checkout", customerOne, {
      businessId, addressId: outOfArea.rows[0]!.id, paymentMethod: "cod",
    });
    assert.equal(blocked.status, 422);
    assert.equal((await blocked.json() as { code: string }).code, "NOT_SERVICEABLE");

    const firstOrder = await call("POST", "/api/v1/orders/checkout", customerOne, {
      businessId, addressId: addressInDelivery.rows[0]!.id, paymentMethod: "cod",
    });
    assert.equal(firstOrder.status, 201);

    await call("POST", "/api/v1/cart/items", customerTwo, { businessId, productId, quantity: 2 });
    const secondOrder = await call("POST", "/api/v1/orders/checkout", customerTwo, {
      businessId, addressId: addressTwo.rows[0]!.id, paymentMethod: "cod",
    });
    assert.equal(secondOrder.status, 201);

    const unapproved = await call("POST", "/api/v1/delivery/profile", agent, { fullName: "Delivery Agent", phone: "+14155550904" });
    assert.equal(unapproved.status, 201);
    const before = await call("GET", "/api/v1/delivery/routes/available", agent);
    assert.equal(before.status, 403, "agents must be approved before seeing routes");

    const approval = await call("PATCH", `/api/v1/admin/delivery-profiles/${(await harness.database.query<{ id: string }>("SELECT id FROM delivery_profiles WHERE user_id = $1", [agent.userId])).rows[0]!.id}/approval`, admin, { status: "approved" });
    assert.equal(approval.status, 204);
    const online = await call("PATCH", "/api/v1/delivery/availability", agent, { availability: "online" });
    assert.equal(online.status, 204);

    const available = await (await call("GET", "/api/v1/delivery/routes/available", agent)).json() as {
      data: Array<{ id: string; stopCount: number; codTotalMinor: number; pinCode: string }>;
    };
    assert.equal(available.data.length, 1, "both orders in the same pincode share one open route");
    const route = available.data[0]!;
    assert.equal(route.stopCount, 2);
    assert.equal(route.codTotalMinor, 40000);
    assert.equal(route.pinCode, "560001");

    const claim = await call("POST", `/api/v1/delivery/routes/${route.id}/claim`, agent);
    assert.equal(claim.status, 204);
    const claimAgain = await call("POST", `/api/v1/delivery/routes/${route.id}/claim`, agent);
    assert.equal(claimAgain.status, 409);

    const mine = await (await call("GET", "/api/v1/delivery/routes/mine", agent)).json() as {
      data: Array<{ id: string; stops: Array<{ id: string; status: string }> }>;
    };
    assert.equal(mine.data.length, 1);
    assert.deepEqual(mine.data[0]!.stops.map((stop) => stop.status), ["accepted", "accepted"]);
    const [stopOne, stopTwo] = mine.data[0]!.stops;

    const walk = ["reaching_pickup", "arrived_pickup", "picked_up", "on_the_way", "reaching_customer", "delivered"];
    for (const status of walk) {
      const step = await call("PATCH", `/api/v1/delivery/assignments/${stopOne!.id}/status`, agent, { status });
      assert.equal(step.status, 204, `stop one could not move to ${status}`);
    }
    const midRoute = await harness.database.query<{ availability_status: string }>(
      "SELECT availability_status FROM delivery_profiles WHERE user_id = $1",
      [agent.userId],
    );
    assert.equal(midRoute.rows[0]!.availability_status, "busy", "agent stays busy while a stop is open");
    const routeStillClaimed = await harness.database.query<{ status: string }>("SELECT status FROM delivery_routes WHERE id = $1", [route.id]);
    assert.equal(routeStillClaimed.rows[0]!.status, "claimed");

    for (const status of walk) {
      const step = await call("PATCH", `/api/v1/delivery/assignments/${stopTwo!.id}/status`, agent, { status });
      assert.equal(step.status, 204, `stop two could not move to ${status}`);
    }
    const finalRoute = await harness.database.query<{ status: string }>("SELECT status FROM delivery_routes WHERE id = $1", [route.id]);
    assert.equal(finalRoute.rows[0]!.status, "completed");
    const finalAgent = await harness.database.query<{ availability_status: string }>(
      "SELECT availability_status FROM delivery_profiles WHERE user_id = $1",
      [agent.userId],
    );
    assert.equal(finalAgent.rows[0]!.availability_status, "online");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await harness.client.close();
  }
});
