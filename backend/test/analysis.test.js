import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_ATTRIBUTES, setup } from "./helpers.js";

const withApp = (options, fn) => async () => {
  const c = await setup({ defaultAttributes: DEFAULT_ATTRIBUTES, ...options });
  try {
    const p = (await c.post("/projects", { name: "P" })).body;
    const m = (await c.post(`/projects/${p.id}/modules`, { name: "M" })).body;
    const obj = (level, heading) => c.post(`/modules/${m.id}/objects`, { heading, text: `${heading} shall work`, attributes: level ? { level } : {} }).then((r) => r.body);
    const link = async (from, to, type) => assert.equal((await c.post(`/objects/${from.id}/links`, { target_id: to.id, type })).status, 201);
    await fn(c, p, { obj, link });
  } finally { c.close(); }
};

// starts a run and polls it until it is no longer running
const analyse = async (c, p) => {
  const started = await c.post(`/projects/${p.id}/analysis`);
  assert.equal(started.status, 202, JSON.stringify(started.body));
  for (let i = 0; i < 200; i++) {
    const run = (await c.get(`/analysis/${started.body.id}`)).body;
    if (run.status !== "running") return run;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail("the analysis did not finish");
};

test("the job reports coverage, orphans and suspect links; unconnected checks are not available", withApp({}, async (c, p, { obj, link }) => {
  const ur = await obj("UR", "ur"), sr = await obj("SR", "sr");
  await obj("UR", "lonely");
  await obj("SW", "loose");
  await obj("TC", "idle");
  await obj(null, "note");
  await link(ur, sr, "Derives");
  c.db.prepare("UPDATE links SET suspect = 1").run();

  const run = await analyse(c, p);
  assert.equal(run.status, "done");
  assert.equal(run.progress, 100);
  const r = run.result;
  assert.deepEqual(r.summary, { requirements: 4, orphans: 3, suspect_links: 1, unclassified: 1 });
  assert.deepEqual(r.orphans.map((o) => o.heading).sort(), ["idle", "lonely", "loose"]);
  assert.deepEqual([r.suspect_links[0].source, r.suspect_links[0].target], [ur.display_id, sr.display_id]);
  assert.equal(r.coverage.pairs[0].downward_percent, 50);
  assert.deepEqual(r.quality, { available: false });
  assert.deepEqual(r.domain_compliance, { available: false });

  const list = (await c.get(`/projects/${p.id}/analysis`)).body;
  assert.equal(list.length, 1);
  assert.equal(list[0].result, undefined);
}));

const quality = async ({ heading, text, level }) => ({ score: heading === "ur" ? 100 : 60, reasons: [`${level}: ${text}`], fallback: true });

test("a connected check is run for every requirement and keeps its fallback mark", withApp({ analysisChecks: { quality } }, async (c, p, { obj }) => {
  await obj("UR", "ur");
  await obj("SR", "sr");
  await obj("TC", "tc");
  const { result } = await analyse(c, p);
  assert.equal(result.quality.available, true);
  assert.equal(result.quality.fallback, true);
  assert.equal(result.quality.average, 80);
  assert.deepEqual(result.quality.items.map((i) => i.reasons[0]).sort(), ["SR: sr shall work", "UR: ur shall work"]);
}));

const broken = async () => { throw new Error("boom"); };

test("a failing check does not fail the run", withApp({ analysisChecks: { quality: broken } }, async (c, p, { obj }) => {
  await obj("UR", "ur");
  const run = await analyse(c, p);
  assert.equal(run.status, "done");
  assert.equal(run.result.quality.available, false);
}));

let release;
const slow = () => new Promise((resolve) => { release = () => resolve({ score: 1, reasons: [] }); });

test("the request returns while the job runs; a second start gives the same run; roles are checked", withApp({ analysisChecks: { quality: slow } }, async (c, p, { obj }) => {
  await obj("UR", "ur");
  const first = (await c.post(`/projects/${p.id}/analysis`)).body;
  assert.equal(first.status, "running");
  while (!release) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await c.get(`/analysis/${first.id}`)).body.progress, 50);
  assert.equal((await c.post(`/projects/${p.id}/analysis`)).body.id, first.id);

  const viewer = await c.as({ [p.id]: "viewer" });
  assert.equal((await viewer.post(`/projects/${p.id}/analysis`)).status, 403);
  assert.equal((await viewer.get(`/analysis/${first.id}`)).status, 200);
  const outsider = await c.as({});
  assert.equal((await outsider.get(`/analysis/${first.id}`)).status, 403);
  release();
}));

const onlyUr = async ({ level }) => (level === "UR" ? { score: 40, reasons: [] } : null);
const nothing = async () => null;

test("a check may skip a requirement; one that applies to none is not available", withApp({ analysisChecks: { quality: onlyUr, domain_compliance: nothing } }, async (c, p, { obj }) => {
  await obj("UR", "ur");
  await obj("SR", "sr");
  const { result } = await analyse(c, p);
  assert.deepEqual(result.quality.items.map((i) => i.heading), ["ur"]);
  assert.equal(result.quality.average, 40);
  assert.deepEqual(result.domain_compliance, { available: false });
}));
