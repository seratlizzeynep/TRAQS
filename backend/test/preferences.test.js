import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

test("a preference is saved for the user who saved it only", async () => {
  const c = await setup();
  try {
    const path = "/me/preferences/hidden.objects";
    assert.deepEqual((await c.get(path)).body, { value: null });
    assert.equal((await c.put(path, { value: ["col.text"] })).status, 200);
    assert.equal((await c.put(path, { value: ["col.id"] })).status, 200);
    assert.deepEqual((await c.get(path)).body, { value: ["col.id"] });
    const other = await c.as({});
    assert.deepEqual((await other.get(path)).body, { value: null });
    assert.equal((await c.put(path, { value: "col.id" })).status, 422);
    const view = JSON.stringify({ name: "Open", hidden: ["col.text"], values: { "col.status": ["x".repeat(500)] } });
    assert.equal((await c.put("/me/preferences/views.objects", { value: [view] })).status, 200);
    assert.equal((await c.put(path, { value: ["x".repeat(4001)] })).status, 422);
    assert.equal((await c.withToken(null).get(path)).status, 401);
  } finally {
    c.close();
  }
});
