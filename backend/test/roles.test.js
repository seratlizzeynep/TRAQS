import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, PERSON } from "./helpers.js";

const login = async (c, username) =>
  c.withToken((await c.withToken(null).post("/auth/login", { username, password: "long-enough-pw" })).body.token);

test("a role a project defines gives its permissions, nothing while inactive, and takes its members with it", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const u = (await c.post("/users", { ...PERSON, username: "qa", password: "long-enough-pw" })).body;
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
    const u = (await c.post("/users", { ...PERSON, username: "au", password: "long-enough-pw" })).body;
    await c.put(`/projects/${p.id}/members/${u.id}`, { role: "author" });
    const au = await login(c, "au");
    assert.equal((await c.patch(`/projects/${p.id}/roles/author`, { permissions: ["review"] })).status, 200);
    assert.equal((await au.post(`/projects/${p.id}/modules`, { name: "M" })).status, 403);
    assert.deepEqual((await c.get(`/projects/${p.id}/reviewers`)).body.map((x) => x.username).includes("au"), true);
    assert.equal((await c.del(`/projects/${p.id}/roles/author`)).status, 204);
    assert.equal((await au.get(`/projects/${p.id}`)).status, 403);
    assert.equal((await c.put(`/projects/${p.id}/members/${u.id}`, { role: "author" })).status, 422);
    assert.deepEqual((await c.get(`/projects/${p.id}/roles`)).body.map((r) => r.key), ["admin", "tester", "reviewer", "viewer"]);
  } finally {
    c.close();
  }
});

test("an administrator changes a user's name, user name, e-mail and job title", async () => {
  const c = await setup();
  try {
    const u = (await c.post("/users", { ...PERSON, username: "a", password: "long-enough-pw" })).body;
    await c.post("/users", { ...PERSON, username: "b", password: "long-enough-pw" });
    assert.equal((await c.patch(`/users/${u.id}`, { username: "b" })).status, 409);
    assert.equal((await c.patch(`/users/${u.id}`, { email: "no" })).status, 422);
    const r = await c.patch(`/users/${u.id}`, { username: "ayse", full_name: "Ayşe Yılmaz", email: "a@b.co", title: "Test mühendisi" });
    assert.equal(r.body.full_name, "Ayşe Yılmaz");
    assert.equal((await login(c, "ayse")).get !== undefined, true);
  } finally {
    c.close();
  }
});

test("people assigned to a module are listed with it and go when they leave the project", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const m = (await c.post(`/projects/${p.id}/modules`, { name: "M" })).body;
    const u = (await c.post("/users", { ...PERSON, username: "qa", password: "long-enough-pw" })).body;
    const path = `/modules/${m.id}/assignees`;
    assert.equal((await c.put(path, { user_ids: [u.id] })).status, 422); // not a member yet
    await c.put(`/projects/${p.id}/members/${u.id}`, { role: "author" });
    assert.equal((await (await login(c, "qa")).put(path, { user_ids: [] })).status, 403);
    assert.equal((await c.put(path, { user_ids: [u.id] })).status, 200);
    assert.deepEqual((await c.get(`/projects/${p.id}/modules`)).body[0].assignees, [{ id: u.id, username: "qa", full_name: PERSON.full_name, title: "" }]);
    await c.del(`/projects/${p.id}/members/${u.id}`);
    assert.deepEqual((await c.get(`/projects/${p.id}/modules`)).body[0].assignees, []);
  } finally {
    c.close();
  }
});

test("a member can have permissions of their own on top of the role, in that project only", async () => {
  const c = await setup();
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const other = (await c.post("/projects", { name: "O" })).body;
    const u = (await c.post("/users", { ...PERSON, username: "vi", password: "long-enough-pw" })).body;
    await c.put(`/projects/${p.id}/members/${u.id}`, { role: "viewer" });
    await c.put(`/projects/${other.id}/members/${u.id}`, { role: "viewer" });
    const vi = await login(c, "vi");
    const path = `/projects/${p.id}/members/${u.id}/permissions`;
    const addModule = (pid) => vi.post(`/projects/${pid}/modules`, { name: "M" });
    assert.equal((await addModule(p.id)).status, 403);
    assert.equal((await vi.put(path, { permissions: ["write"] })).status, 403); // not for themselves
    assert.equal((await c.put(path, { permissions: ["fly"] })).status, 422);
    assert.equal((await c.put(path, { permissions: ["write"] })).status, 200);
    assert.equal((await addModule(p.id)).status, 201);
    assert.equal((await addModule(other.id)).status, 403);
    assert.deepEqual((await vi.get("/auth/me")).body.memberships[0].permissions, ["read", "write"]);
    assert.deepEqual((await c.get(`/projects/${p.id}/members`)).body[0].extra_permissions, ["write"]);
    await c.put(path, { permissions: [] });
    assert.equal((await addModule(p.id)).status, 403);
  } finally {
    c.close();
  }
});
