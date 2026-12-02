const assert = require("node:assert/strict");
const { once } = require("node:events");
const { readFile } = require("node:fs/promises");
const { createServer } = require("node:http");
const { join } = require("node:path");
const { test } = require("node:test");
const { PGlite } = require("@electric-sql/pglite");

const ids = {
  agent: "00000000-0000-4000-8000-000000000001",
  reviewer: "00000000-0000-4000-8000-000000000002",
  unassigned: "00000000-0000-4000-8000-000000000003",
};

async function listen(server, t) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return "http://127.0.0.1:" + server.address().port;
}

test("staff permissions and the returns workflow over HTTP", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY, email text NOT NULL);
  `);
  const dbDir = join(__dirname, "../../db");
  await db.exec(await readFile(join(dbDir, "schema.sql"), "utf8"));
  await db.exec(await readFile(join(dbDir, "migrations/001_roles_and_return_activity.sql"), "utf8"));
  await db.exec(await readFile(join(dbDir, "migrations/002_return_photos.sql"), "utf8"));
  for (const [role, id] of Object.entries(ids)) {
    await db.query("INSERT INTO auth.users VALUES ($1, $2)", [id, role + "@example.test"]);
    if (role !== "unassigned") {
      await db.query("INSERT INTO staff_roles VALUES ($1, $2)", [id, role]);
    }
  }

  const auth = createServer((request, response) => {
    const token = request.headers.authorization?.split(" ")[1];
    const id = Object.hasOwn(ids, token) ? ids[token] : null;
    if (!id || request.url !== "/auth/v1/user") {
      response.writeHead(401).end();
      return;
    }
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify({ id, email: token + "@example.test" }));
  });
  process.env.SUPABASE_URL = await listen(auth, t);
  process.env.SUPABASE_PUBLISHABLE_KEY = "test-key";
  process.env.DATABASE_URL = "postgresql://unused/unused";

  const pool = require("../db");
  t.mock.method(pool, "query", db.query.bind(db));
  t.mock.method(pool, "connect", async () => ({ query: db.query.bind(db), release() {} }));
  const base = await listen(createServer(require("../server")), t);

  async function call(path, { role, method = "GET", body, status }) {
    const headers = {};
    if (role) headers.Authorization = "Bearer " + role;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(base + "/api" + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = response.status === 204 ? null : await response.json();
    assert.equal(response.status, status, JSON.stringify(data));
    return data;
  }

  assert.equal((await call("/returns", { status: 401 })).error.code, "AUTH_REQUIRED");
  await call("/returns", { role: "invalid", status: 401 });
  await call("/returns", { role: "unassigned", status: 403 });
  assert.equal((await call("/auth/me", { role: "reviewer", status: 200 })).data.role, "reviewer");
  await call("/unknown", { status: 404 });

  const details = {
    customer_name: "Sample Customer", customer_email: "customer@example.test",
    order_id: "ORD-1", item_id: "ITEM-1", quantity: 1, reason: "Damaged",
  };
  await call("/returns", { role: "reviewer", method: "POST", body: details, status: 403 });
  const created = await call("/returns", { role: "agent", method: "POST", body: details, status: 201 });
  await call("/returns", { role: "agent", method: "POST", body: details, status: 409 });
  const path = "/returns/" + created.data.id;

  const transition = (role, status, expected, fields = {}) =>
    call(path + "/transitions", { role, method: "POST", body: { status, ...fields }, status: expected });

  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j0N0AAAAASUVORK5CYII=",
    "base64",
  );
  const photoUrl = base + "/api" + path + "/photo";
  const uploadPhoto = (bytes, role = "reviewer") => fetch(photoUrl, {
    method: "PUT", headers: { Authorization: "Bearer " + role, "Content-Type": "image/png" },
    body: bytes,
  });

  assert.equal((await fetch(photoUrl)).status, 401);
  await call(path + "/photo", { role: "reviewer", status: 404 });
  assert.equal((await uploadPhoto(png)).status, 409);
  await transition("agent", "Completed", 409);
  await transition("agent", "In Review", 200);
  assert.equal((await uploadPhoto(Buffer.from("invalid"))).status, 415);
  assert.equal((await uploadPhoto(Buffer.alloc(2 * 1024 * 1024 + 1))).status, 413);
  assert.equal((await uploadPhoto(png)).status, 204);
  const photo = await fetch(photoUrl, { headers: { Authorization: "Bearer agent" } });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), png);
  await transition("agent", "Approved", 403, { resolution: "Replacement" });
  await transition("reviewer", "Rejected", 400);
  await transition("reviewer", "Approved", 400, { resolution: "Refund", refundAmount: "0" });
  await transition("reviewer", "Approved", 200, { resolution: "Refund", refundAmount: "10.50" });
  await call(path, { role: "agent", method: "PATCH", body: { quantity: 2 }, status: 409 });
  assert.equal((await uploadPhoto(png)).status, 409);
  await transition("agent", "Completed", 200);
  await call(path + "/notes", { role: "reviewer", method: "POST", body: { body: "Done" }, status: 201 });
  const { data } = await call(path, { role: "agent", status: 200 });
  assert.equal(data.refund_amount, "10.50");
  assert.equal(data.notes[0].body, "Done");
  assert.deepEqual(data.activity.map((event) => event.action), [
    "created", "status_changed", "status_changed", "status_changed", "note_added",
  ]);
  assert.equal(data.activity[2].actor_email, "reviewer@example.test");
  await call(path, { role: "agent", method: "DELETE", status: 409 });

  const reopened = await call("/returns", { role: "agent", method: "POST", body: details, status: 201 });
  const secondPath = "/returns/" + reopened.data.id;
  await call(secondPath + "/transitions", {
    role: "agent", method: "POST", body: { status: "In Review" }, status: 200,
  });
  const list = await call("/returns?q=Sample&status=In+Review&reason=Damaged&sort=oldest&pageSize=1", {
    role: "reviewer", status: 200,
  });
  assert.equal(list.data[0].id, reopened.data.id);
  await call(secondPath + "/transitions", {
    role: "reviewer", method: "POST", body: { status: "Rejected", rejectionReason: "Outside return window." }, status: 200,
  });
  const rejected = await call(secondPath, { role: "agent", status: 200 });
  assert.equal(rejected.data.rejection_reason, "Outside return window.");
  await call(secondPath, { role: "agent", method: "DELETE", status: 204 });
  await call(secondPath, { role: "agent", status: 404 });
  assert.equal((await db.query("SELECT removed_at FROM return_requests WHERE id = $1", [reopened.data.id])).rows[0].removed_at instanceof Date, true);
});
