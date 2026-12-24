import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

const login = async (c, username) =>
  c.withToken((await c.withToken(null).post("/auth/login", { username, password: "long-enough-pw" })).body.token);

test("a role a project defines gives its permissions, nothing while inactive, and takes its members with it", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const u = (await c.post("/users", { username: "qa", password: "long-enough-pw" })).body;
    const role = (await c.post(`/projects/${p.id}/roles`, { name: "Quality" })).body;
    assert.deepEqual(role.permissions, ["read"]);
    assert.equal((await c.post(`/projects/${p.id}/roles`, { name: "quality" })).status, 409);
    const path = `/projects/${p.id}/roles/${role.id}`;
    assert.equal((await c.put(`/projects/${p.id}/members/${u.id}`, { role_id: role.id })).status, 200);
    const qa = await login(c, "qa");
    assert.equal((await qa.post(`/projects/${p.id}/modules`, { name: "M" })).status, 403);
    await c.patch(path, { permissions: ["write"] });
    assert.equal((await qa.post(`/projects/${p.id}/modules`, { name: "M" })).status, 201);
    await c.patch(path, { active: false });
    assert.equal((await qa.get(`/projects/${p.id}`)).status, 403);
    assert.deepEqual((await qa.get("/projects")).body, []);
    assert.equal((await c.del(path)).status, 204);
    assert.deepEqual((await qa.get("/auth/me")).body.memberships, []);
  } finally {
    c.close();
  }
});

test("a project may change and delete a built-in role", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const u = (await c.post("/users", { username: "au", password: "long-enough-pw" })).body;
    await c.put(`/projects/${p.id}/members/${u.id}`, { role: "author" });
    const au = await login(c, "au");
    assert.equal((await c.patch(`/projects/${p.id}/roles/author`, { permissions: ["review"] })).status, 200);
    assert.equal((await au.post(`/projects/${p.id}/modules`, { name: "M" })).status, 403);
    assert.deepEqual((await c.get(`/projects/${p.id}/reviewers`)).body.map((x) => x.username).includes("au"), true);
    assert.equal((await c.del(`/projects/${p.id}/roles/author`)).status, 204);
    assert.equal((await au.get(`/projects/${p.id}`)).status, 403);
    assert.equal((await c.put(`/projects/${p.id}/members/${u.id}`, { role: "author" })).status, 422);
    assert.deepEqual((await c.get(`/projects/${p.id}/roles`)).body.map((r) => r.key), ["admin", "reviewer", "viewer"]);
  } finally {
    c.close();
  }
});

test("an administrator changes a user's name, user name, e-mail and job title", async () => {
  const c = await setup();
  try {
    const u = (await c.post("/users", { username: "a", password: "long-enough-pw" })).body;
    await c.post("/users", { username: "b", password: "long-enough-pw" });
    assert.equal((await c.patch(`/users/${u.id}`, { username: "b" })).status, 409);
    assert.equal((await c.patch(`/users/${u.id}`, { email: "no" })).status, 422);
    const r = await c.patch(`/users/${u.id}`, { username: "ayse", full_name: "Ayşe Yılmaz", email: "a@b.co", title: "Test mühendisi" });
    assert.equal(r.body.full_name, "Ayşe Yılmaz");
    assert.equal((await login(c, "ayse")).get !== undefined, true);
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
