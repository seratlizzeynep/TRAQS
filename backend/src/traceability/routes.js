// REST endpoints for the traceability tree and the level-by-level coverage of a project.
export function mountTraceabilityRoutes(api, { trace, find, id, access, projectOfObject }) {
  // Everything downstream of an object (requirements, design items, test cases) that a change to it affects.
  api.get("/objects/:id/impact", (req, res) => {
    const o = find("objects", "Object", id(req));
    access(req, projectOfObject(o), "read");
    res.json({ object: { id: o.id, display_id: o.display_id, heading: o.heading }, ...trace.impact(o.id) });
  });

  api.get("/projects/:id/trace-tree", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "read");
    res.json(trace.tree(p.id));
  });

  api.get("/projects/:id/relations", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "read");
    res.json(trace.relations(p.id));
  });

  api.get("/projects/:id/trace-coverage", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "read");
    res.json(trace.coverage(p.id));
  });
}
