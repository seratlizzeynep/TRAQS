import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

test("a role a project defines gives exactly its permissions, and members become viewers when it is deleted", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const u = (await c.post("/users", { username: "qa", password: "long-enough-pw" })).body;
    const role = (await c.post(`/projects/${p.id}/roles`, { name: "Quality", permissions: ["write"] })).body;
    assert.deepEqual(role.permissions, ["read", "write"]);
    assert.equal((await c.post(`/projects/${p.id}/roles`, { name: "quality", permissions: [] })).status, 409);
    assert.equal((await c.put(`/projects/${p.id}/members/${u.id}`, { role_id: role.id })).status, 200);
    const token = (await c.withToken(null).post("/auth/login", { username: "qa", password: "long-enough-pw" })).body.token;
    const qa = c.withToken(token);
    assert.equal((await qa.post(`/projects/${p.id}/modules`, { name: "M" })).status, 201);
    assert.equal((await qa.get(`/projects/${p.id}/members`)).status, 403);
    await c.patch(`/roles/${role.id}`, { permissions: ["read"] });
    assert.equal((await qa.post(`/projects/${p.id}/modules`, { name: "N" })).status, 403);
    assert.equal((await c.del(`/roles/${role.id}`)).status, 204);
    assert.deepEqual((await qa.get("/auth/me")).body.memberships, [{ project_id: p.id, role: "viewer" }]);
  } finally {
    c.close();
  }
});

test("modules assigned to a member are listed with the module and go when the member is removed", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const m = (await c.post(`/projects/${p.id}/modules`, { name: "M" })).body;
    const u = (await c.post("/users", { username: "qa", password: "long-enough-pw" })).body;
    const path = `/projects/${p.id}/members/${u.id}`;
    assert.equal((await c.put(`${path}/modules`, { module_ids: [m.id] })).status, 404); // not a member yet
    await c.put(path, { role: "author" });
    assert.equal((await c.put(`${path}/modules`, { module_ids: [999] })).status, 422);
    assert.equal((await c.put(`${path}/modules`, { module_ids: [m.id] })).status, 200);
    assert.deepEqual((await c.get(`/projects/${p.id}/modules`)).body[0].assignees, [{ id: u.id, username: "qa" }]);
    assert.deepEqual((await c.get(`/projects/${p.id}/members`)).body[0].module_ids, [m.id]);
    await c.del(path);
    assert.deepEqual((await c.get(`/projects/${p.id}/modules`)).body[0].assignees, []);
  } finally {
    c.close();
  }
});
