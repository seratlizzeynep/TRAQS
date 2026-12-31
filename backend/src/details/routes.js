// What a requirement or test case holds beside its text: the reason for it, its acceptance criteria,
// tags and attached files.
import express from "express";
import { HttpError } from "../errors.js";

export const MAX_FILE = 5 * 1024 * 1024;
const EMPTY = { rationale: "", criteria: [], tags: [], precondition: "", steps: [], created_by: null, created_at: null, updated_by: null, updated_at: null };

const read = (row) => {
  if (!row) return EMPTY;
  const { object_id, criteria, tags, steps, ...rest } = row;
  return { ...rest, criteria: JSON.parse(criteria), tags: JSON.parse(tags), steps: JSON.parse(steps) };
};

// remembers who made an object and who changed it last
export function stamp(db, objectId, username, created = false) {
  const now = new Date().toISOString();
  db.prepare("INSERT OR IGNORE INTO object_details (object_id, created_by, created_at) VALUES (?, ?, ?)")
    .run(objectId, created ? username : null, created ? now : null);
  db.prepare("UPDATE object_details SET updated_by = ?, updated_at = ? WHERE object_id = ?").run(username, now, objectId);
}

// the given fields, checked; a field that is not sent stays as it is
function changes(body) {
  const out = {};
  const { rationale, criteria, tags, precondition, steps } = body ?? {};
  if (precondition !== undefined) {
    if (typeof precondition !== "string" || precondition.length > 5000) throw new HttpError(422, "precondition must be a text of at most 5000 characters");
    out.precondition = precondition.trim();
  }
  if (steps !== undefined) {
    const fits = (s) => typeof s?.action === "string" && s.action.trim() && s.action.length <= 1000 && typeof (s.expected ?? "") === "string" && (s.expected ?? "").length <= 1000;
    if (!Array.isArray(steps) || steps.length > 100 || !steps.every(fits)) throw new HttpError(422, "steps must be a list of at most 100 {action, expected}");
    out.steps = steps.map((s) => ({ action: s.action.trim(), expected: (s.expected ?? "").trim() }));
  }
  if (rationale !== undefined) {
    if (typeof rationale !== "string" || rationale.length > 10000) throw new HttpError(422, "rationale must be a text of at most 10000 characters");
    out.rationale = rationale.trim();
  }
  if (criteria !== undefined) {
    const fits = (c) => typeof c?.text === "string" && c.text.trim() && c.text.length <= 1000;
    if (!Array.isArray(criteria) || criteria.length > 100 || !criteria.every(fits)) throw new HttpError(422, "criteria must be a list of at most 100 {text, done}");
    out.criteria = criteria.map((c) => ({ text: c.text.trim(), done: c.done === true }));
  }
  if (tags !== undefined) {
    if (!Array.isArray(tags) || tags.length > 20 || !tags.every((x) => typeof x === "string" && x.trim().length <= 40)) {
      throw new HttpError(422, "tags must be at most 20 texts of at most 40 characters");
    }
    // the same tag written twice, or with other capitals, is one tag
    const seen = new Map(tags.map((x) => x.trim()).filter(Boolean).map((x) => [x.toLocaleLowerCase("tr"), x]));
    out.tags = [...seen.values()];
  }
  return out;
}

export function mountDetailRoutes(api, { db, find, id, access, projectOfObject, kindOf }) {
  const object = (req, objectId, change) => {
    const o = find("objects", "Object", objectId);
    const projectId = projectOfObject(o);
    access(req, projectId, change ? kindOf(o) : "read");
    return o;
  };
  const of = (objectId) => read(db.prepare("SELECT * FROM object_details WHERE object_id = ?").get(objectId));
  const files = (objectId) =>
    db.prepare("SELECT id, name, size, username, created_at FROM object_attachments WHERE object_id = ? ORDER BY id").all(objectId);

  api.get("/objects/:id/details", (req, res) => {
    const o = object(req, id(req));
    res.json({ ...of(o.id), attachments: files(o.id) });
  });

  api.put("/objects/:id/details", (req, res) => {
    const o = object(req, id(req), true);
    const next = { ...of(o.id), ...changes(req.body) };
    db.transaction(() => {
      stamp(db, o.id, req.auth.user.username);
      db.prepare("UPDATE object_details SET rationale = ?, criteria = ?, tags = ?, precondition = ?, steps = ? WHERE object_id = ?")
        .run(next.rationale, JSON.stringify(next.criteria), JSON.stringify(next.tags), next.precondition, JSON.stringify(next.steps), o.id);
    })();
    res.json({ ...of(o.id), attachments: files(o.id) });
  });

  // every object of a project that has something filled in, for the list and document views
  api.get("/projects/:id/details", (req, res) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "read");
    const rows = db
      .prepare(
        `SELECT d.* FROM object_details d JOIN objects o ON o.id = d.object_id JOIN modules m ON m.id = o.module_id
         WHERE m.project_id = ? AND o.deleted_at IS NULL`
      )
      .all(p.id);
    res.json(Object.fromEntries(rows.map((r) => [r.object_id, read(r)])));
  });

  api.post("/objects/:id/attachments", (req, res) => {
    const o = object(req, id(req), true);
    const name = typeof req.body?.name === "string" ? req.body.name.replace(/[\\/\u0000-\u001f]/g, "_").trim() : "";
    if (!name || name.length > 200) throw new HttpError(422, "name is required (1-200 characters)");
    if (typeof req.body?.data !== "string" || !/^[A-Za-z0-9+/]*={0,2}$/.test(req.body.data)) throw new HttpError(422, "data must be base64");
    const data = Buffer.from(req.body.data, "base64");
    if (!data.length || data.length > MAX_FILE) throw new HttpError(422, "the file must be between 1 byte and 5 MB");
    if (files(o.id).length >= 20) throw new HttpError(422, "at most 20 files per object");
    db.prepare("INSERT INTO object_attachments (object_id, name, size, data, username, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .run(o.id, name, data.length, data, req.auth.user.username, new Date().toISOString());
    res.status(201).json(files(o.id));
  });

  const attachment = (req, change) => {
    const file = db.prepare("SELECT * FROM object_attachments WHERE id = ?").get(id(req));
    if (!file) throw new HttpError(404, "Attachment not found");
    object(req, file.object_id, change);
    return file;
  };

  // always a download, never shown by the browser: an uploaded page or script must not run here
  api.get("/attachments/:id", (req, res) => {
    const file = attachment(req);
    res.set({ "content-type": "application/octet-stream", "x-content-type-options": "nosniff" });
    res.attachment(file.name).type("application/octet-stream").send(file.data);
  });

  api.delete("/attachments/:id", (req, res) => {
    const file = attachment(req, true);
    db.prepare("DELETE FROM object_attachments WHERE id = ?").run(file.id);
    res.status(204).end();
  });
}

// a file arrives as text (base64), a third larger than itself
export const attachmentBody = express.json({ limit: "8mb" });
