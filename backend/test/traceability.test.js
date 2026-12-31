import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ATTRIBUTES, setup } from "./helpers.js";

// shipped rules and attributes; returns helpers to build a small chain
const withApp = (fn) => async () => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const m = (await c.post(`/projects/${p.id}/modules`, { name: "M" })).body;
    const obj = (level, heading) => c.post(`/modules/${m.id}/objects`, { heading, attributes: level ? { level } : {} }).then((r) => r.body);
    const link = async (from, to, type) => {
      const r = await c.post(`/objects/${from.id}/links`, { target_id: to.id, type });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return r.body;
    };
    await fn(c, p, { obj, link });
  } finally { c.close(); }
};
const cov = (c, p) => c.get(`/projects/${p.id}/trace-coverage`).then((r) => r.body);
const tree = (c, p) => c.get(`/projects/${p.id}/trace-tree`).then((r) => r.body);

test("the tree runs UR -> SR -> SW -> test, with Satisfies and Derives giving the same branch", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr"), sw = await obj("SW", "sw"), tc = await obj("TC", "tc");
  await link(ur, sr, "Derives");
  await link(sw, sr, "Satisfies"); // SW satisfies SR = SR has SW below it
  await link(tc, sw, "Verifies");
  const t = await tree(c, p);
  assert.deepEqual(t.levels, ["UR", "SR", "SW"]);
  assert.equal(t.roots.length, 1);
  const [r] = t.roots;
  assert.equal(r.heading, "ur");
  assert.equal(r.children[0].heading, "sr");
  assert.equal(r.children[0].children[0].heading, "sw");
  assert.equal(r.children[0].children[0].children[0].heading, "tc");
  assert.deepEqual(r.rollup, { total: 3, covered: 3, percent: 100, tests: { passed: 0, failed: 0, not_run: 1 } });
}));

test("a missing level is a gap row; a skipped level is marked on the child", withApp(async (c, p, { obj, link }) => {
  const lonely = await obj("UR", "lonely"); // no SR at all
  const ur = await obj("UR", "ur"), sw = await obj("SW", "sw");
  await link(ur, sw, "Derives"); // UR -> SW skips SR (allowed, a gap)
  const t = await tree(c, p);
  const byName = Object.fromEntries(t.roots.map((r) => [r.heading, r]));
  assert.deepEqual(byName.lonely.gaps, [{ type: "missing_child", expected: "SR" }]);
  assert.equal(byName.ur.children[0].skipped, true);
  assert.deepEqual(byName.ur.gaps, []); // it has a child, the skip is reported on the child
  assert.deepEqual(byName.ur.children[0].gaps, [{ type: "missing_test", expected: "TC" }]);
  assert.equal(lonely.id, byName.lonely.id);
}));

test("a suspect link marks its child; a requirement with two parents is shared", withApp(async (c, p, { obj, link }) => {
  const u1 = await obj("UR", "u1"), u2 = await obj("UR", "u2"), sr = await obj("SR", "sr");
  const l = await link(u1, sr, "Derives");
  await link(u2, sr, "Derives");
  c.db.prepare("UPDATE links SET suspect = 1 WHERE id = ?").run(l.id);
  const t = await tree(c, p);
  const n1 = t.roots.find((r) => r.heading === "u1").children[0];
  const n2 = t.roots.find((r) => r.heading === "u2").children[0];
  assert.equal(n1.suspect, true);
  assert.equal(n2.suspect, false);
  assert.equal(n1.shared, true);
}));

test("coverage compares neighbouring levels with counts and percentages", withApp(async (c, p, { obj, link }) => {
  const u1 = await obj("UR", "u1"), u2 = await obj("UR", "u2");
  const s1 = await obj("SR", "s1"), s2 = await obj("SR", "s2"), s3 = await obj("SR", "s3"); // s3 has no parent
  const w1 = await obj("SW", "w1");
  const t1 = await obj("TC", "t1"), t2 = await obj("TC", "t2"); // t2 unused
  await link(u1, s1, "Derives");
  await link(u1, s2, "Derives");
  await link(s1, w1, "Derives");
  await link(t1, w1, "Verifies");
  const r = await cov(c, p);
  const [urSr, srSw, swTc] = r.pairs;
  assert.equal(urSr.upper_total, 2);
  assert.equal(urSr.upper_covered, 1);
  assert.equal(urSr.downward_percent, 50);
  assert.deepEqual(urSr.uncovered.map((o) => o.heading), ["u2"]);
  assert.equal(urSr.lower_total, 3);
  assert.equal(urSr.lower_with_parent, 2);
  assert.deepEqual(urSr.orphans.map((o) => o.heading), ["s3"]);
  assert.equal(srSw.downward_percent, 33.3); // only s1 of s1, s2, s3 has an SW
  assert.equal(swTc.downward_percent, 100);
  assert.deepEqual(r.end_to_end, { from: "UR", to: "TC", total: 2, covered: 1, percent: 50, uncovered: [r.end_to_end.uncovered[0]] });
  assert.equal(r.end_to_end.uncovered[0].heading, "u2");
  assert.deepEqual(r.tests.unused.map((o) => o.heading), ["t2"]);
  assert.equal(r.tests.used, 1);
  assert.equal(t2.id, r.tests.unused[0].id);
}));

test("test usage: shared tests, requirements without a test, per level", withApp(async (c, p, { obj, link }) => {
  const s1 = await obj("SR", "s1"), s2 = await obj("SR", "s2"), w1 = await obj("SW", "w1");
  const t = await obj("TC", "t");
  await link(t, s1, "Verifies");
  await link(t, s2, "Verifies");
  const r = (await cov(c, p)).tests;
  assert.deepEqual(r.shared.map((o) => [o.heading, o.verifies]), [["t", 2]]);
  assert.equal(r.requirements_total, 3);
  assert.equal(r.requirements_with_test, 2);
  assert.deepEqual(r.by_level.map((l) => [l.level, l.with_test, l.total]), [["UR", 0, 0], ["SR", 2, 2], ["SW", 0, 1]]);
  assert.equal(w1.id > 0, true);
}));

test("a level skipped on the way down is neither an orphan nor lost", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sw = await obj("SW", "sw");
  await link(ur, sw, "Derives");
  const [, srSw] = (await cov(c, p)).pairs;
  assert.equal(srSw.orphans.length, 0);
  assert.deepEqual(srSw.skipped_level.map((o) => o.heading), ["sw"]);
}));

test("deleted objects and informative links are left out; objects without a Level are counted", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr"), gone = await obj("SR", "gone"), none = await obj(null, "none");
  await link(ur, sr, "Derives");
  await link(ur, gone, "Derives");
  await link(ur, none, "Refers");
  await c.del(`/objects/${gone.id}`);
  const t = await tree(c, p);
  assert.deepEqual(t.roots[0].children.map((n) => n.heading), ["sr"]);
  const r = await cov(c, p);
  assert.equal(r.pairs[0].lower_total, 1);
  assert.equal(r.unclassified, 1);
  assert.equal(none.id > 0, true);
}));

test("cycles in the links do not hang the tree", withApp(async (c, p, { obj }) => {
  const u = await obj("UR", "u"), a = await obj("SR", "a"), b = await obj("SR", "b");
  const ins = (s, t, type) => c.db.prepare("INSERT INTO links (source_id, target_id, type) VALUES (?, ?, ?)").run(s, t, type);
  ins(u.id, a.id, "Derives");
  ins(a.id, b.id, "Derives"); // not allowed through the API; written directly
  ins(b.id, a.id, "Derives");
  const t = await tree(c, p);
  assert.equal(t.roots.length, 1);
}));

test("access: read for every role, never across projects, and an unknown project is 404", async () => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const q = (await c.post("/projects", { name: "Q" })).body;
    const viewer = await c.as({ [p.id]: "viewer" });
    assert.equal((await viewer.get(`/projects/${p.id}/trace-tree`)).status, 200);
    assert.equal((await viewer.get(`/projects/${p.id}/trace-coverage`)).status, 200);
    for (const path of ["trace-tree", "trace-coverage"]) {
      assert.ok([403, 404].includes((await viewer.get(`/projects/${q.id}/${path}`)).status));
    }
    assert.equal((await c.as(null).then((x) => x.get(`/projects/${p.id}/trace-tree`))).status, 401);
    assert.equal((await c.get("/projects/9999/trace-tree")).status, 404);
  } finally { c.close(); }
});

test("5,000 objects: tree and coverage answer within 2 seconds", async () => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES });
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const m = (await c.post(`/projects/${p.id}/modules`, { name: "M" })).body;
    const defId = c.db.prepare("SELECT id FROM attribute_definitions WHERE project_id = ? AND key = 'level'").get(p.id).id;
    const insO = c.db.prepare("INSERT INTO objects (module_id, heading, display_id) VALUES (?, ?, ?)");
    const insV = c.db.prepare("INSERT INTO attribute_values (object_id, definition_id, value_text) VALUES (?, ?, ?)");
    const insL = c.db.prepare("INSERT INTO links (source_id, target_id, type) VALUES (?, ?, ?)");
    c.db.transaction(() => {
      const ids = [];
      for (let i = 0; i < 5000; i++) {
        const lvl = ["UR", "SR", "SW", "TC"][i % 4];
        const id = insO.run(m.id, `o${i}`, `REQ-${i}`).lastInsertRowid;
        insV.run(id, defId, lvl);
        ids.push(id);
      }
      for (let i = 0; i + 3 < 5000; i += 4) {
        insL.run(ids[i], ids[i + 1], "Derives");
        insL.run(ids[i + 1], ids[i + 2], "Derives");
        insL.run(ids[i + 3], ids[i + 2], "Verifies");
      }
    })();
    const t0 = Date.now();
    assert.equal((await c.get(`/projects/${p.id}/trace-tree`)).status, 200);
    assert.equal((await c.get(`/projects/${p.id}/trace-coverage`)).status, 200);
    assert.ok(Date.now() - t0 < 2000, `took ${Date.now() - t0} ms`);
  } finally { c.close(); }
});

test("impact lists everything downstream, once each, with level, depth and status (SW-12)", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr"), sw1 = await obj("SW", "sw1"), sw2 = await obj("SW", "sw2");
  const tc = await obj("TC", "tc"), other = await obj("UR", "unrelated");
  await link(ur, sr, "Derives");
  await link(sw1, sr, "Satisfies");
  await link(sw2, sr, "Satisfies");
  await link(tc, sw1, "Verifies");
  await link(tc, sw2, "Verifies"); // reachable twice, listed once
  await link(other, sr, "Refers"); // informative links carry no impact
  const r = (await c.get(`/objects/${ur.id}/impact`)).body;
  assert.deepEqual(r.items.map((i) => [i.heading, i.level, i.depth]), [["sr", "SR", 1], ["sw1", "SW", 2], ["sw2", "SW", 2], ["tc", "TC", 3]]);
  assert.equal(r.total, 4);
  assert.deepEqual(r.by_level, { SR: 1, SW: 2, TC: 1 });
  assert.ok(r.items.every((i) => i.status === "not_reviewed" && i.suspect === false));
  assert.equal((await c.get(`/objects/${tc.id}/impact`)).body.total, 0); // the last level has nothing below
  assert.equal((await c.get(`/objects/${sr.id}/impact`)).body.total, 3); // starts below the chosen object
}));

test("impact skips deleted objects and flags suspect links", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr"), gone = await obj("SR", "gone");
  await link(ur, sr, "Derives");
  await link(ur, gone, "Derives");
  await c.del(`/objects/${gone.id}`);
  await c.patch(`/objects/${sr.id}`, { text: "changed" }); // makes its links suspect
  const r = (await c.get(`/objects/${ur.id}/impact`)).body;
  assert.deepEqual(r.items.map((i) => [i.heading, i.suspect]), [["sr", true]]);
}));

test("relations list each object's parents and number of tests", withApp(async (c, p, { obj, link }) => {
  const sr = await obj("SR", "sr"), di = await obj("DI", "di"), tc = await obj("TC", "tc");
  await link(di, sr, "Satisfies");
  await link(tc, sr, "Verifies");
  const r = (await c.get(`/projects/${p.id}/relations`)).body;
  assert.equal(r[sr.id].tests, 1);
  assert.deepEqual(r[di.id].parents.map((x) => x.id), [sr.id]);
}));

test("the ID prefix tells parts and test cases from requirements, with one number sequence", withApp(async (c, p, { obj }) => {
  const ids = [(await obj("DI", "part")).display_id, (await obj("SR", "req")).display_id, (await obj("TC", "case")).display_id];
  assert.deepEqual(ids, ["NSN-0001", "REQ-0002", "TC-0003"]);
}));

test("kinds lists only the levels that are in use", withApp(async (c, p, { obj }) => {
  await obj("SR", "a");
  const gone = await obj("UR", "b");
  await c.del(`/objects/${gone.id}`);
  assert.deepEqual((await c.get(`/projects/${p.id}/kinds`)).body, { level: ["SR"], test_type: [], requirements: 1 });
}));

test("test results roll up to requirements and branches; tests that need another run are stale", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr"), sw = await obj("SW", "sw");
  const ok = await obj("TC", "ok"), bad = await obj("TC", "bad"), fresh = await obj("TC", "fresh");
  await link(ur, sr, "Derives");
  await link(sr, sw, "Derives");
  await link(ok, sw, "Verifies");
  await link(bad, sr, "Verifies");
  await link(fresh, sw, "Verifies");
  for (const [tc, result] of [[ok, "passed"], [bad, "failed"]]) {
    assert.equal((await c.post(`/objects/${tc.id}/test-result`, { result })).status, 200);
  }

  const [r] = (await tree(c, p)).roots;
  assert.deepEqual(r.rollup.tests, { passed: 1, failed: 1, not_run: 1 });
  assert.equal(r.verification, "failed"); // no test of its own: it follows what is below
  const s = r.children[0];
  assert.equal(s.verification, "failed");
  assert.equal(s.children.find((n) => n.level === "SW").verification, "not_run"); // one test has not run

  let t = (await cov(c, p)).tests;
  assert.deepEqual(t.stale.map((x) => [x.heading, x.reason]), [["fresh", "not_run"]]);
  const srLevel = t.by_level.find((l) => l.level === "SR");
  assert.deepEqual([srLevel.passed, srLevel.failed, srLevel.not_run, srLevel.verified_percent], [0, 1, 0, 0]);

  c.db.prepare("UPDATE links SET suspect = 1 WHERE source_id = ?").run(ok.id);
  t = (await cov(c, p)).tests;
  assert.deepEqual(t.stale.map((x) => [x.heading, x.reason]).sort(), [["fresh", "not_run"], ["ok", "changed"]]);
}));

test("verification follows the levels below and is lost when something changes", withApp(async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr"), sw = await obj("SW", "sw"), tc = await obj("TC", "tc");
  await link(ur, sr, "Derives");
  await link(sr, sw, "Derives");
  await link(tc, sw, "Verifies");
  const levels = async () => {
    const [u] = (await tree(c, p)).roots;
    return [u.verification, u.children[0].verification, u.children[0].children.find((n) => n.heading === "sw").verification];
  };
  await c.post(`/objects/${tc.id}/test-result`, { result: "passed" });
  assert.deepEqual(await levels(), ["passed", "passed", "passed"]);

  // one lower requirement without a test leaves everything above it open
  const other = await obj("SW", "other");
  await link(sr, other, "Derives");
  assert.deepEqual(await levels(), ["not_run", "not_run", "passed"]);
  await c.del(`/objects/${other.id}`);

  await c.patch(`/objects/${sw.id}`, { text: "changed" });
  assert.deepEqual(await levels(), ["not_run", "not_run", "not_run"]);
  const bySw = (await cov(c, p)).tests.by_level.find((l) => l.level === "SW");
  assert.deepEqual([bySw.passed, bySw.not_run], [0, 1]);
}));

test("tree nodes carry their priority for the filter", withApp(async (c, p, { obj }) => {
  const ur = await obj("UR", "ur");
  assert.equal((await tree(c, p)).roots[0].priority, null);
  await c.put(`/objects/${ur.id}/attributes`, { priority: "Must" });
  assert.equal((await tree(c, p)).roots[0].priority, "Must");
}));
