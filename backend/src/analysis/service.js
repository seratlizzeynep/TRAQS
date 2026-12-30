// Chain analysis of one project (SW-40): a background job over the requirements and tests that reports
// coverage, orphans and suspect links, and runs the requirement checks that are connected to it.
//
// Checks are the plug-in point for quality (SW-34) and domain compliance. A check is
//   async ({ id, display_id, heading, text, level }) => ({ score, reasons, fallback })
// with a score from 0 to 100, the reasons as a list of strings, and fallback = true when rules alone
// were used because the language model was unavailable (C20). It returns null for a requirement it does
// not apply to (for example a project without a domain). While no check is connected under a name, or it
// applies to nothing, the result marks that part as not available.

export const CHECKS = ["quality", "domain_compliance"];

const pause = () => new Promise((resolve) => setImmediate(resolve)); // lets other requests be answered

export function createAnalysisService(db, { trace, checks = {} }) {
  // a job cannot survive the server that ran it
  db.prepare("UPDATE analysis_runs SET status = 'failed', error = 'interrupted by a server restart' WHERE status = 'running'").run();

  const get = (runId) => db.prepare("SELECT * FROM analysis_runs WHERE id = ?").get(runId);
  const setProgress = db.prepare("UPDATE analysis_runs SET progress = ? WHERE id = ?");

  const suspectLinks = (projectId) =>
    db
      .prepare(
        `SELECT l.id, l.type, s.id AS source_id, s.display_id AS source, t.id AS target_id, t.display_id AS target,
                (s.deleted_at IS NOT NULL OR t.deleted_at IS NOT NULL) AS to_deleted
         FROM links l JOIN objects s ON s.id = l.source_id JOIN modules m ON m.id = s.module_id
         JOIN objects t ON t.id = l.target_id
         WHERE m.project_id = ? AND l.suspect = 1 AND (s.deleted_at IS NULL OR t.deleted_at IS NULL)
         ORDER BY s.display_id, t.display_id`
      )
      .all(projectId)
      .map((l) => ({ ...l, to_deleted: !!l.to_deleted }));

  async function runCheck(check, items, onItem) {
    if (!check) return { available: false };
    const results = [];
    let fallback = false;
    try {
      for (const item of items) {
        const r = await check({ id: item.id, display_id: item.display_id, heading: item.heading, text: item.text, level: item.level });
        if (r !== null) {
          fallback ||= !!r.fallback;
          results.push({ id: item.id, display_id: item.display_id, heading: item.heading, score: r.score, reasons: r.reasons ?? [] });
        }
        await onItem();
      }
    } catch (e) {
      console.error(`Analysis check failed: ${e.message}`);
      return { available: false, error: "the check failed" };
    }
    if (items.length && !results.length) return { available: false }; // it applied to none of them
    const average = results.length ? Math.round(results.reduce((sum, r) => sum + r.score, 0) / results.length) : null;
    return { available: true, fallback, average, items: results };
  }

  async function run(runId, projectId) {
    await pause();
    const coverage = trace.coverage(projectId);
    setProgress.run(20, runId);
    await pause();
    const orphans = trace.orphans(projectId);
    setProgress.run(35, runId);
    await pause();
    const suspect_links = suspectLinks(projectId);
    setProgress.run(50, runId);

    const requirements = trace.requirements(projectId);
    const text = db.prepare("SELECT text FROM objects WHERE id = ?");
    const items = requirements.map((r) => ({ ...r, text: text.get(r.id)?.text ?? "" }));
    const total = items.length * CHECKS.filter((name) => checks[name]).length;
    let done = 0;
    const onItem = async () => {
      setProgress.run(50 + Math.floor((49 * ++done) / total), runId);
      await pause();
    };
    const checked = {};
    for (const name of CHECKS) checked[name] = await runCheck(checks[name], items, onItem);

    return {
      summary: {
        requirements: items.length,
        orphans: orphans.length,
        suspect_links: suspect_links.length,
        unclassified: coverage.unclassified,
      },
      coverage,
      orphans,
      suspect_links,
      ...checked,
    };
  }

  const finish = db.prepare("UPDATE analysis_runs SET status = ?, progress = ?, result = ?, error = ?, finished_at = ? WHERE id = ?");

  return {
    get,

    list: (projectId) =>
      db
        .prepare("SELECT id, project_id, status, progress, error, created_by, created_at, finished_at FROM analysis_runs WHERE project_id = ? ORDER BY id DESC")
        .all(projectId),

    // Starts a run and returns at once. A project has one running analysis; asking again returns it.
    start(projectId, username) {
      const running = db.prepare("SELECT * FROM analysis_runs WHERE project_id = ? AND status = 'running'").get(projectId);
      if (running) return running;
      const runId = Number(
        db
          .prepare("INSERT INTO analysis_runs (project_id, created_by, created_at) VALUES (?, ?, ?)")
          .run(projectId, username, new Date().toISOString()).lastInsertRowid
      );
      run(runId, projectId)
        .then((result) => finish.run("done", 100, JSON.stringify(result), null, new Date().toISOString(), runId))
        .catch((e) => {
          console.error(`Analysis ${runId} failed: ${e.message}`);
          if (db.open) finish.run("failed", get(runId)?.progress ?? 0, null, "the analysis failed", new Date().toISOString(), runId);
        });
      return get(runId);
    },
  };
}
