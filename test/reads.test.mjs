// Free accounts open 3 full reads a week. The read comes from the server, never from the free data the terminal loads.
import test from "node:test";
import assert from "node:assert/strict";
import { boot, account } from "./helpers.mjs";

test("a free account opens 3 different reads a week, and opening one again costs nothing", async () => {
  const s = await boot(); const c = s.client();
  try {
    assert.equal((await c.post("/api/free-reads/unlock", { id: "suez" })).status, 401, "accounts only");
    await c.post("/api/auth/signup", account());
    const first = await c.get("/api/free-reads"); assert.deepEqual([first.json.paid, first.json.left, first.json.limit], [false, 3, 3]);
    const hot = (await c.get("/api/public/points")).json.points.map((p) => p.id);
    const one = await c.post("/api/free-reads/unlock", { id: hot[0] }); assert.equal(one.status, 200); assert.equal(one.json.left, 2); assert.ok(one.json.point.read && one.json.point.checks.length);
    assert.equal((await c.post("/api/free-reads/unlock", { id: hot[0] })).json.left, 2, "the same read again is free");
    await c.post("/api/free-reads/unlock", { id: hot[1] }); assert.equal((await c.post("/api/free-reads/unlock", { id: hot[2] })).json.left, 0);
    const no = await c.post("/api/free-reads/unlock", { id: hot[3] }); assert.equal(no.status, 403); assert.match(no.json.error, /More open on Monday/);
    const back = await c.get("/api/free-reads"); assert.deepEqual(Object.keys(back.json.points).sort(), hot.slice(0, 3).sort());
    assert.equal((await c.post("/api/free-reads/unlock", { id: "not-a-point" })).status, 404);
    assert.ok(!(await c.get("/app/data.js")).text.includes(one.json.point.read.slice(0, 60)), "the free data still carries no read");
  } finally { s.close(); }
});
