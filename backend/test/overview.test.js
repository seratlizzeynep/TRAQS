import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ATTRIBUTES, setup, tokenFor } from "./helpers.js";

test("the overview counts requirements, missing and failed tests, for the projects one is a member of", async (t) => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  t.after(() => c.close());
  const mod = await c.module();
  const add = async (heading, level) => (await c.post(`/modules/${mod.id}/objects`, { heading, attributes: { level } })).body;
  const ur = await add("A", "UR");
  await add("B", "SR");
  const tc = await add("T", "TC");
  assert.equal((await c.post(`/objects/${tc.id}/test-result`, { result: "failed" })).status, 200);

  const me = c.withToken(await tokenFor(c.db, { [mod.project_id]: "viewer" }));
  assert.deepEqual((await me.get("/me/overview")).body, [
    { id: mod.project_id, name: "P", validated: 0, not_reviewed: 2, rejected: 0, untested: 2, failed: 1, suspect: 0 },
  ]);
  c.db.prepare("UPDATE objects SET validation_status = 'validated' WHERE id = ?").run(ur.id);
  assert.equal((await me.get("/me/overview")).body[0].validated, 1);

  const outsider = c.withToken(await tokenFor(c.db, {}));
  assert.deepEqual((await outsider.get("/me/overview")).body, []);
});

test("the home page names what is waiting and what happened, only in one's own projects", async (t) => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  t.after(() => c.close());
  const mod = await c.module();
  const add = async (heading, level) => (await c.post(`/modules/${mod.id}/objects`, { heading, attributes: { level } })).body;
  const sr = await add("B", "SR");
  const tc = await add("T", "TC");
  assert.equal((await c.post(`/objects/${tc.id}/test-result`, { result: "failed" })).status, 200);
  assert.equal((await c.post(`/objects/${sr.id}/comments`, { text: "look" })).status, 201);

  // an administrator who is not a member of the project has nothing on their own home page
  assert.deepEqual((await c.get("/me/overview")).body, []);
  assert.deepEqual((await c.get("/me/home")).body.waiting, []);
  const manager = c.withToken(await tokenFor(c.db, { [mod.project_id]: "admin" }));
  const home = (await manager.get("/me/home")).body;
  assert.deepEqual(home.totals, { requirements: 1, tests: 1, links: 0, approved: 0 });
  assert.deepEqual(home.waiting.map((w) => [w.kind, w.id]), [["failed", tc.id], ["untested", sr.id]]);
  assert.deepEqual(home.activity.map((a) => [a.kind, a.object_id]), [["comment", sr.id]]);

  const viewer = c.withToken(await tokenFor(c.db, { [mod.project_id]: "viewer" }));
  assert.deepEqual((await viewer.get("/me/home")).body.waiting.map((w) => w.kind), ["failed"]);
  const outsider = c.withToken(await tokenFor(c.db, {}));
  assert.deepEqual((await outsider.get("/me/home")).body, { totals: { requirements: 0, tests: 0, links: 0, approved: 0 }, waiting: [], activity: [] });
});
