// REST endpoints of the chain analysis (SW-40).
export function mountAnalysisRoutes(api, { analysis, find, id, access }) {
  const out = ({ result, ...run }) => ({ ...run, result: result ? JSON.parse(result) : null });

  api.post("/projects/:id/analysis", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "write");
    res.status(202).json(out(analysis.start(p.id, req.auth.user.username)));
  });

  api.get("/projects/:id/analysis", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "read");
    res.json(analysis.list(p.id));
  });

  api.get("/analysis/:id", (req, res) => {
    const run = find("analysis_runs", "Analysis", id(req));
    access(req, run.project_id, "read");
    res.json(out(run));
  });
}
