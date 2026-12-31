// REST endpoints of the document intake (SW-36).
import { HttpError } from "../errors.js";
import { extractDocument } from "./extract.js";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function mountIntakeRoutes(api, { intake, find, id, access }) {
  const out = ({ result, draft, ...job }) => ({ ...job, result: result ? JSON.parse(result) : null, items: draft ? JSON.parse(draft) : null });

  api.post("/projects/:id/intake", async (req, res, next) => {
    try {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "extract");
      const { filename, content, mode = "auto" } = req.body ?? {};
      if (!["auto", "manual"].includes(mode)) throw new HttpError(422, "mode is invalid");
      if (typeof filename !== "string" || !filename.trim()) throw new HttpError(422, "filename is required");
      if (typeof content !== "string" || !content) throw new HttpError(422, "content (the file in base64) is required");
      const bytes = Buffer.from(content, "base64");
      if (bytes.length > MAX_FILE_BYTES) throw new HttpError(422, "the file is larger than 10 MB");
      const document = await extractDocument(bytes);
      res.status(202).json(out(intake.start(p.id, filename.trim().slice(0, 200), document, req.auth.user.username, mode)));
    } catch (e) {
      next(e);
    }
  });

  api.get("/projects/:id/intake", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, ["extract", "intake_add"]);
    res.json(intake.list(p.id));
  });

  // rename a document, or save the work on its drafts
  api.patch("/intake/:id", (req, res) => {
    const job = find("intake_jobs", "Intake", id(req));
    access(req, job.project_id, "extract");
    const { name, items } = req.body ?? {};
    if (name !== undefined && (typeof name !== "string" || !name.trim())) throw new HttpError(422, "name is invalid");
    if (items !== undefined && (!Array.isArray(items) || items.length > 500)) throw new HttpError(422, "items is invalid");
    if (items !== undefined && job.status === "running") throw new HttpError(409, "the run is still going");
    res.json(out(intake.update(job.id, { name: name?.trim().slice(0, 200), items })));
  });

  api.delete("/intake/:id", (req, res) => {
    const job = find("intake_jobs", "Intake", id(req));
    access(req, job.project_id, "extract");
    if (job.status === "running") throw new HttpError(409, "the run is still going");
    intake.remove(job.id);
    res.status(204).end();
  });

  api.get("/intake/:id", (req, res) => {
    const job = find("intake_jobs", "Intake", id(req));
    access(req, job.project_id, ["extract", "intake_add"]);
    res.json(out(job));
  });
}
