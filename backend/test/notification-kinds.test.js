import test from "node:test";
import assert from "node:assert/strict";
import Database from "better-sqlite3";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb } from "../src/db.js";
import { DEFAULT_ATTRIBUTES, setup, tokenFor } from "./helpers.js";

test("being added to a project and a failed test are notified", async (t) => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  t.after(() => c.close());
  const mod = await c.module();
  const me = c.withToken(await tokenFor(c.db, {}));
  const { id } = (await me.get("/auth/me")).body;

  assert.equal((await c.put(`/projects/${mod.project_id}/members/${id}`, { role: "author" })).status, 200);
  await c.put(`/projects/${mod.project_id}/members/${id}`, { role: "reviewer" }); // already in: not told again
  assert.deepEqual((await me.get("/notifications")).body.map((n) => [n.type, n.project_name]), [["project_added", "P"]]);

  const tc = (await c.post(`/modules/${mod.id}/objects`, { heading: "Login test", attributes: { level: "TC" } })).body;
  assert.equal(tc.test_result, "not_run");
  await c.put(`/modules/${mod.id}/assignees`, { user_ids: [id] });
  assert.equal((await c.post(`/objects/${tc.id}/test-result`, { result: "failed" })).body.test_result, "failed");
  await c.post(`/objects/${tc.id}/test-result`, { result: "failed" }); // still failed: one notification
  const list = (await me.get("/notifications")).body;
  assert.deepEqual(list.map((n) => n.type), ["test_failed", "project_added"]);
  assert.equal(list[0].display_id, tc.display_id);

  // the one who did it is told too
  assert.deepEqual((await c.get("/notifications")).body.map((n) => n.type), ["test_failed"]);
  const admin = (await c.get("/auth/me")).body;
  await c.put(`/projects/${mod.project_id}/members/${admin.id}`, { role: "admin" });
  assert.deepEqual((await c.get("/notifications")).body.map((n) => n.type), ["project_added", "test_failed"]);

  const plain = await c.add(mod, "Not a test");
  assert.equal((await c.post(`/objects/${plain.id}/test-result`, { result: "failed" })).status, 422);
  assert.equal((await c.post(`/objects/${tc.id}/test-result`, { result: "maybe" })).status, 422);
});

test("mentions of an older database are kept when notifications get kinds", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "traqs-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "old.db");
  openDb(path).close();
  const old = new Database(path);
  old.exec(`
    DROP TABLE notifications;
    CREATE TABLE notifications (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, object_id INTEGER NOT NULL, comment_id INTEGER NOT NULL, actor TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT);
    INSERT INTO users (id, username, password_hash) VALUES (1, 'a', 'x');
    INSERT INTO projects (id, name) VALUES (5, 'P');
    INSERT INTO modules (id, project_id, name) VALUES (1, 5, 'M');
    INSERT INTO objects (id, module_id, display_id) VALUES (1, 1, 'REQ-0001');
    INSERT INTO comments (id, object_id, user_id, username, text, created_at) VALUES (1, 1, 1, 'a', '@a', 'now');
    INSERT INTO notifications VALUES (7, 1, 1, 1, 'b', 'now', NULL);
  `);
  old.close();
  const db = openDb(path);
  assert.deepEqual(db.prepare("SELECT id, type, project_id, actor FROM notifications").all(), [{ id: 7, type: "mention", project_id: 5, actor: "b" }]);
  db.close();
});
