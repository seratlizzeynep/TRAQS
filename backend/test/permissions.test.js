// The finer permissions (#84): each action asks for its own, and nobody loses what they could do.
import { test } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";
import Database from "better-sqlite3";
import { openDb } from "../src/db.js";
import { ACTIONS } from "../src/permissions.js";
import { setup, DEFAULT_ATTRIBUTES } from "./helpers.js";

const world = async () => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  const p = (await c.post("/projects", { name: "P" })).body;
  const m = (await c.post(`/projects/${p.id}/modules`, { name: "M" })).body;
  const make = async (level) => (await c.post(`/modules/${m.id}/objects`, { heading: level, text: "t", attributes: { level } })).body;
  return { c, p, m, req: await make("SR"), tc: await make("TC") };
};

test("a tester works on test cases and links, not on requirements", async () => {
  const { c, p, m, req, tc } = await world();
  try {
    const t = await c.as({ [p.id]: "tester" });
    assert.equal((await t.patch(`/objects/${tc.id}`, { heading: "x" })).status, 200);
    assert.equal((await t.post(`/objects/${tc.id}/test-result`, { result: "passed" })).status, 200);
    assert.equal((await t.post(`/modules/${m.id}/objects`, { heading: "n", attributes: { level: "TC" } })).status, 201);
    assert.equal((await t.post(`/objects/${tc.id}/links`, { target_id: req.id, type: "Verifies" })).status, 201);
    assert.equal((await t.post(`/objects/${req.id}/comments`, { text: "ok" })).status, 201);
    assert.equal((await t.patch(`/objects/${req.id}`, { heading: "x" })).status, 403);
    assert.equal((await t.post(`/modules/${m.id}/objects`, { heading: "n" })).status, 403);
    assert.equal((await t.del(`/objects/${tc.id}`)).status, 403); // deleting is its own permission
    // a test case cannot be turned into a requirement, nor the other way round
    assert.equal((await t.put(`/objects/${tc.id}/attributes`, { level: "SR" })).status, 403);
    assert.equal((await t.put(`/objects/${req.id}/attributes`, { level: "TC" })).status, 403);
  } finally {
    c.close();
  }
});

test("a reviewer comments but changes nothing", async () => {
  const { c, p, req } = await world();
  try {
    const r = await c.as({ [p.id]: "reviewer" });
    assert.equal((await r.post(`/objects/${req.id}/comments`, { text: "why" })).status, 201);
    assert.equal((await r.patch(`/objects/${req.id}`, { heading: "x" })).status, 403);
    assert.equal((await r.del(`/objects/${req.id}`)).status, 403);
  } finally {
    c.close();
  }
});

test("delete, extracting and adding drafts are asked for one by one", async () => {
  const { c, p, m, req } = await world();
  try {
    const role = (await c.post(`/projects/${p.id}/roles`, { name: "Taker" })).body;
    await c.patch(`/projects/${p.id}/roles/${role.id}`, { permissions: ["intake_add"] });
    const writer = (await c.post(`/projects/${p.id}/roles`, { name: "Writer" })).body;
    await c.patch(`/projects/${p.id}/roles/${writer.id}`, { permissions: ["write"] });
    const member = async (r) => {
      const who = await c.as({ [p.id]: "viewer" });
      const uid = (await who.get("/auth/me")).body.id;
      await c.put(`/projects/${p.id}/members/${uid}`, { role_id: r.id });
      return who;
    };
    const w = await member(writer);
    assert.equal((await w.patch(`/objects/${req.id}`, { heading: "y" })).status, 200);
    assert.equal((await w.del(`/objects/${req.id}`)).status, 403);
    assert.equal((await w.del(`/modules/${m.id}`)).status, 403);
    assert.equal((await w.post(`/projects/${p.id}/intake`, { filename: "a.txt", content: "aGk=" })).status, 403);

    const job = (await c.post(`/projects/${p.id}/intake`, { filename: "a.txt", content: Buffer.from("The pump shall stop.").toString("base64"), mode: "manual" })).body;
    await c.patch(`/intake/${job.id}`, { items: [{ heading: "Stop", text: "The pump shall stop.", level: "SR" }] });
    const t = await member(role);
    assert.equal((await t.get(`/intake/${job.id}`)).status, 200);
    assert.equal((await t.patch(`/intake/${job.id}`, { name: "n" })).status, 403);
    const add = (body) => t.post(`/modules/${m.id}/objects`, body);
    assert.equal((await add({ heading: "Stop", text: "The pump shall stop.", intake_id: job.id })).status, 201);
    assert.equal((await add({ heading: "Other", text: "made up", intake_id: job.id })).status, 403);
    assert.equal((await add({ heading: "Stop", text: "The pump shall stop." })).status, 403);
    assert.equal((await w.post(`/modules/${m.id}/objects`, { heading: "Stop", text: "x", intake_id: job.id })).status, 403);
  } finally {
    c.close();
  }
});

test("an earlier database keeps what its roles and members could do", () => {
  const file = join(tmpdir(), `traqs-perm-${process.pid}.db`);
  try {
    openDb(file).close();
    // back to the earlier shape: the CHECK on the role and the four actions
    const old = new Database(file);
    old.exec(`
      DROP TABLE memberships;
      CREATE TABLE memberships (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('admin', 'author', 'reviewer', 'viewer')),
        custom_role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL,
        extra_permissions TEXT NOT NULL DEFAULT '[]',
        PRIMARY KEY (user_id, project_id)
      );
      INSERT INTO users (id, username, password_hash) VALUES (1, 'a', 'x');
      INSERT INTO projects (id, name) VALUES (1, 'P');
      INSERT INTO roles (project_id, name, permissions) VALUES (1, 'Q', '["read","write"]');
      INSERT INTO memberships (user_id, project_id, role, extra_permissions) VALUES (1, 1, 'reviewer', '["manage"]');
      PRAGMA user_version = 1;
    `);
    old.close();
    const db = openDb(file);
    const role = JSON.parse(db.prepare("SELECT permissions FROM roles").get().permissions);
    assert.deepEqual(role, ACTIONS.filter((a) => ["read", "write", "extract", "intake_add", "delete", "comment", "test", "trace"].includes(a)));
    const m = db.prepare("SELECT * FROM memberships").get();
    assert.deepEqual([m.role, JSON.parse(m.extra_permissions)], ["reviewer", ["attributes", "manage"]]);
    db.prepare("UPDATE memberships SET role = 'tester'").run();
    db.close();
  } finally {
    for (const end of ["", "-wal", "-shm"]) rmSync(file + end, { force: true });
  }
});
