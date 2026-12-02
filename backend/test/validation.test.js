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

const uid = (cl) => JSON.parse(Buffer.from(cl.token.split(".")[1], "base64url").toString()).sub;

test("with chosen approvers all must approve; one rejection rejects; only they vote", withApp(async (c, m) => {
  const o = await c.add(m, "A");
  const reviewer = () => c.as({ [m.project_id]: "reviewer" });
  const [r1, r2, outsider] = [await reviewer(), await reviewer(), await reviewer()];
  const author = await c.as({ [m.project_id]: "author" });
  const listed = (await author.get(`/projects/${m.project_id}/reviewers`)).body.map((u) => u.id);
  assert.ok(listed.includes(uid(r1)) && !listed.includes(uid(author)));
  const pick = [uid(r1), uid(r2)];
  assert.equal((await r1.put(`/objects/${o.id}/approvers`, { user_ids: pick })).status, 403); // reviewers cannot choose
  assert.equal((await author.put(`/objects/${o.id}/approvers`, { user_ids: [uid(author)] })).status, 422); // an author cannot approve
  const set = await author.put(`/objects/${o.id}/approvers`, { user_ids: pick });
  assert.equal(set.body.approvals.length, 2);
  assert.equal((await outsider.post(`/objects/${o.id}/validation`, { status: "validated" })).status, 403); // not chosen
  const first = await r1.post(`/objects/${o.id}/validation`, { status: "validated" });
  assert.equal(first.body.validation_status, "not_reviewed"); // r2 still open
  const both = await r2.post(`/objects/${o.id}/validation`, { status: "validated" });
  assert.equal(both.body.validation_status, "validated");
  const rej = await r1.post(`/objects/${o.id}/validation`, { status: "rejected" });
  assert.equal(rej.body.validation_status, "rejected"); // one rejection is enough
  const tree = (await c.get(`/modules/${m.id}/objects`)).body[0];
  assert.deepEqual(tree.approvals.map((a) => a.vote).sort(), ["rejected", "validated"]);
  const cleared = await author.put(`/objects/${o.id}/approvers`, { user_ids: [] });
  assert.equal(cleared.body.validation_status, "not_reviewed");
}));
