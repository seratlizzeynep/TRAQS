import test from "node:test";
import assert from "node:assert/strict";
import { setup, tokenFor } from "./helpers.js";

test("my work lists the approvals asked of me and the parts of my modules, in projects I can see", async (t) => {
  const c = await setup();
  t.after(() => c.close());
  const mod = await c.module();
  const approve = await c.add(mod, "Approve me");
  await c.add(mod, "Not mine");
  const token = await tokenFor(c.db, { [mod.project_id]: "reviewer" });
  const me = c.withToken(token);
  const { id } = (await me.get("/auth/me")).body;
  assert.deepEqual((await me.get("/me/work")).body, []);

  assert.equal((await c.put(`/objects/${approve.id}/approvers`, { user_ids: [id] })).status, 200);
  let work = (await me.get("/me/work")).body;
  assert.deepEqual(work.map((w) => [w.heading, w.status, w.project_name]), [["Approve me", "not_reviewed", "P"]]);

  await c.put(`/modules/${mod.id}/assignees`, { user_ids: [id] });
  work = (await me.get("/me/work")).body;
  assert.deepEqual(work.map((w) => w.heading), ["Approve me", "Not mine"]);

  c.db.prepare("DELETE FROM memberships WHERE user_id = ?").run(id);
  assert.deepEqual((await me.get("/me/work")).body, []);
});
