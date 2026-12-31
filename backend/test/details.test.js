import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, API } from "./helpers.js";

test("rationale, criteria and tags are kept per object; only those who may write change them", async () => {
  const c = await setup();
  try {
    const mod = await c.module();
    const o = await c.add(mod, "Dose limit");
    const path = `/objects/${o.id}/details`;
    const made = (await c.get(path)).body;
    assert.deepEqual([made.rationale, made.criteria, made.tags, made.steps, made.precondition], ["", [], [], [], ""]);
    assert.ok(made.created_by && made.created_at);
    const steps = await c.put(path, { precondition: " Powered on ", steps: [{ action: "Press", expected: "Beeps" }, { action: "Wait" }] });
    assert.equal(steps.body.precondition, "Powered on");
    assert.deepEqual(steps.body.steps, [{ action: "Press", expected: "Beeps" }, { action: "Wait", expected: "" }]);
    assert.equal((await c.put(path, { steps: [{ expected: "x" }] })).status, 422);
    const saved = await c.put(path, { criteria: [{ text: " Stops at the limit ", done: true }], tags: ["Safety", "safety", " ", "Alarm"] });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.criteria, [{ text: "Stops at the limit", done: true }]);
    assert.deepEqual(saved.body.tags, ["safety", "Alarm"]);
    // a field that is not sent stays
    await c.put(path, { rationale: "Patient safety" });
    const now = (await c.get(path)).body;
    assert.equal(now.rationale, "Patient safety");
    assert.equal(now.criteria.length, 1);
    assert.deepEqual((await c.get(`/projects/${mod.project_id}/details`)).body[o.id].tags, ["safety", "Alarm"]);
    assert.equal((await c.put(path, { criteria: [{ text: "" }] })).status, 422);
    assert.equal((await c.put(path, { tags: "x" })).status, 422);
    const viewer = await c.as({ [mod.project_id]: "viewer" });
    assert.equal((await viewer.get(path)).status, 200);
    assert.equal((await viewer.put(path, { rationale: "no" })).status, 403);
    const outsider = await c.as({});
    assert.equal((await outsider.get(path)).status, 403);
  } finally {
    c.close();
  }
});

test("a file is attached, downloaded as a download only, and removed", async () => {
  const c = await setup();
  try {
    const mod = await c.module();
    const o = await c.add(mod, "With a file");
    const data = Buffer.from("<script>alert(1)</script>").toString("base64");
    const added = await c.post(`/objects/${o.id}/attachments`, { name: "../page.html", data });
    assert.equal(added.status, 201);
    const [file] = added.body;
    assert.equal(file.name, ".._page.html");
    const got = await fetch(`${c.base}/attachments/${file.id}`.replace(`${API}${API}`, API), { headers: { authorization: `Bearer ${c.token}` } });
    assert.equal(got.status, 200);
    assert.equal(got.headers.get("content-type"), "application/octet-stream");
    assert.match(got.headers.get("content-disposition"), /^attachment/);
    assert.equal(await got.text(), "<script>alert(1)</script>");
    const viewer = await c.as({ [mod.project_id]: "viewer" });
    assert.equal((await viewer.del(`/attachments/${file.id}`)).status, 403);
    assert.equal((await c.post(`/objects/${o.id}/attachments`, { name: "x", data: "%%%" })).status, 422);
    assert.equal((await c.del(`/attachments/${file.id}`)).status, 204);
    assert.deepEqual((await c.get(`/objects/${o.id}/details`)).body.attachments, []);
  } finally {
    c.close();
  }
});
