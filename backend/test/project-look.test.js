import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

test("a project keeps the symbol and colour chosen for its card", async (t) => {
  const c = await setup();
  t.after(() => c.close?.());
  const plain = (await c.post("/projects", { name: "Plain" })).body;
  assert.deepEqual([plain.icon, plain.color], ["layers", "plum"]);
  const made = (await c.post("/projects", { name: "Chosen", icon: "rocket", color: "teal" })).body;
  assert.deepEqual([made.icon, made.color], ["rocket", "teal"]);
  const changed = (await c.patch(`/projects/${made.id}`, { color: "rose" })).body;
  assert.deepEqual([changed.name, changed.icon, changed.color], ["Chosen", "rocket", "rose"]);
  assert.equal((await c.patch(`/projects/${made.id}`, { icon: "<svg>" })).status, 422);
});
