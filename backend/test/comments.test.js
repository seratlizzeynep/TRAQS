import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, PERSON } from "./helpers.js";

const login = async (c, username) =>
  c.withToken((await c.withToken(null).post("/auth/login", { username, password: "long-enough-pw" })).body.token);

// joining the project is notified too; these checks are about mentions only
const mentionsOf = async (who) => (await who.get("/notifications")).body.filter((n) => n.type === "mention");

test("writers comment; a mentioned member is notified and marks it read", async () => {
  const c = await setup();
  try {
    const mod = await c.module();
    const o = await c.add(mod, "Part");
    for (const [name, role] of [["ali", "author"], ["alice", "viewer"], ["zey", "viewer"], ["out", null]]) {
      const u = (await c.post("/users", { ...PERSON, username: name, password: "long-enough-pw" })).body;
      if (role) await c.put(`/projects/${mod.project_id}/members/${u.id}`, { role });
    }
    const [ali, alice, zey, out] = [await login(c, "ali"), await login(c, "alice"), await login(c, "zey"), await login(c, "out")];
    const path = `/objects/${o.id}/comments`;
    assert.equal((await zey.post(path, { text: "hi" })).status, 403);
    assert.equal((await out.get(path)).status, 403);
    assert.equal((await ali.post(path, { text: "  " })).status, 422);
    // "@alice" is not "@ali" and outsiders are not notified
    assert.equal((await ali.post(path, { text: "@alice and @out: see this" })).status, 201);
    const list = (await zey.get(path)).body;
    assert.equal(list.comments[0].username, "ali");
    assert.ok(list.people.some((p) => p.username === "zey"));
    assert.ok(!list.people.some((p) => p.username === "out"));
    assert.deepEqual(await mentionsOf(zey), []);
    assert.deepEqual(await mentionsOf(ali), []);
    assert.deepEqual(await mentionsOf(out), []);
    const [n] = await mentionsOf(alice);
    assert.equal(n.actor, "ali");
    assert.equal(n.object_id, o.id);
    assert.equal(n.project_id, mod.project_id);
    assert.equal(n.read_at, null);
    // one's own name counts too, and "@alice" still does not count for "ali"
    assert.deepEqual(await mentionsOf(ali), []);
    await ali.post(path, { text: "note to @ali" });
    assert.equal((await mentionsOf(ali)).length, 1);
    await zey.post("/notifications/read", { id: n.id }); // not theirs: nothing happens
    assert.equal((await mentionsOf(alice))[0].read_at, null);
    await alice.post("/notifications/read", { id: n.id });
    assert.ok((await mentionsOf(alice))[0].read_at);
  } finally {
    c.close();
  }
});
