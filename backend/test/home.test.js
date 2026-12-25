import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

test("the start screen sums up the visible projects, and to-dos belong to their owner", async () => {
  const c = await setup();
  try {
    const mod = await c.module();
    const o = await c.add(mod, "Part");
    const home = (await c.get("/home")).body;
    assert.equal(home.projects[0].modules, 1);
    assert.ok(home.projects[0].updated_at);
    const outsider = await c.as({});
    assert.deepEqual((await outsider.get("/home")).body.projects, []);

    const added = await c.post("/todos", { title: "Call the customer" });
    assert.equal(added.status, 201);
    const [todo] = added.body;
    assert.equal(todo.done, false);
    assert.deepEqual((await outsider.get("/todos")).body, []);
    assert.equal((await outsider.patch(`/todos/${todo.id}`, { done: true })).status, 404);
    assert.equal((await outsider.del(`/todos/${todo.id}`)).status, 404);
    assert.equal((await c.patch(`/todos/${todo.id}`, { done: true })).body[0].done, true);
    assert.deepEqual((await c.del(`/todos/${todo.id}`)).body, []);
    assert.equal((await c.post("/todos", { title: " " })).status, 422);
    assert.ok(o.id);
  } finally {
    c.close();
  }
});
