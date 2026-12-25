import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

test("groups are created, filled with project members, renamed and deleted", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const u = (await c.post("/users", { username: "ali", password: "long-enough-pw" })).body;
    const path = `/projects/${p.id}/groups`;

    const g = (await c.post(path, { name: "Testers" })).body;
    assert.deepEqual(g.members, []);
    assert.equal((await c.post(path, { name: "testers" })).status, 409);
    assert.equal((await c.post(path, { name: " " })).status, 422);
    assert.equal((await c.patch(`${path}/${g.id}`, { user_ids: [u.id] })).status, 422); // not in the project yet

    await c.put(`/projects/${p.id}/members/${u.id}`, { role: "author" });
    const filled = (await c.patch(`${path}/${g.id}`, { name: "QA", user_ids: [u.id] })).body;
    assert.equal(filled.name, "QA");
    assert.deepEqual(filled.members.map((m) => m.username), ["ali"]);

    // leaving the project also leaves its groups
    await c.del(`/projects/${p.id}/members/${u.id}`);
    assert.deepEqual((await c.get(path)).body[0].members, []);

    assert.equal((await c.del(`${path}/${g.id}`)).status, 204);
    assert.deepEqual((await c.get(path)).body, []);
  } finally {
    c.close();
  }
});

test("only project administrators manage groups, and only in their own project", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const other = (await c.post("/projects", { name: "O" })).body;
    const g = (await c.post(`/projects/${other.id}/groups`, { name: "G" })).body;
    const author = await c.as({ [p.id]: "author" });
    assert.equal((await author.get(`/projects/${p.id}/groups`)).status, 403);
    assert.equal((await author.post(`/projects/${p.id}/groups`, { name: "X" })).status, 403);
    const admin = await c.as({ [p.id]: "admin" });
    assert.equal((await admin.post(`/projects/${p.id}/groups`, { name: "X" })).status, 201);
    assert.equal((await admin.del(`/projects/${p.id}/groups/${g.id}`)).status, 404);
  } finally {
    c.close();
  }
});
