import { test } from "node:test";
import assert from "node:assert/strict";
import { setup } from "./helpers.js";

const withApp = (fn) => async () => {
  const c = await setup();
  try { await fn(c, await c.module()); } finally { c.close(); }
};

test("a new object is not reviewed", withApp(async (c, m) => {
  const o = await c.add(m, "A");
  const r = (await c.get(`/objects/${o.id}`)).body;
  assert.equal(r.validation_status, "not_reviewed");
  assert.equal(r.validated_by, null);
  assert.equal(r.validated_at, null);
}));

test("only a reviewer sets the status; reviewer name and date are stored (SW-47)", withApp(async (c, m) => {
  const o = await c.add(m, "A");
  const author = await c.as({ [m.project_id]: "author" });
  const viewer = await c.as({ [m.project_id]: "viewer" });
  const reviewer = await c.as({ [m.project_id]: "reviewer" });
  assert.equal((await author.post(`/objects/${o.id}/validation`, { status: "validated" })).status, 403);
  assert.equal((await viewer.post(`/objects/${o.id}/validation`, { status: "validated" })).status, 403);
  assert.equal((await reviewer.post(`/objects/${o.id}/validation`, { status: "bogus" })).status, 422);
  const r = await reviewer.post(`/objects/${o.id}/validation`, { status: "validated" });
  assert.equal(r.status, 200);
  assert.equal(r.body.validation_status, "validated");
  assert.ok(r.body.validated_by && r.body.validated_at);
  const rej = await reviewer.post(`/objects/${o.id}/validation`, { status: "rejected" });
  assert.equal(rej.body.validation_status, "rejected");
  const back = await reviewer.post(`/objects/${o.id}/validation`, { status: "not_reviewed" });
  assert.equal(back.body.validated_by, null);
  assert.equal((await author.get(`/objects/${o.id}`)).body.validation_status, "not_reviewed");
}));
