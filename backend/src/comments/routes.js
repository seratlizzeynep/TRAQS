// Comments on an object, the notifications their @mentions create, and reading notifications of any kind.
import { HttpError } from "../errors.js";

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// "@name" counts when the name is not just the beginning of a longer word
const mentions = (text, username) => new RegExp(`(^|[^\\p{L}\\p{N}_@])@${escape(username)}(?![\\p{L}\\p{N}_])`, "iu").test(text);

export function mountCommentRoutes(api, { db, find, id, access, canSeeProject, usersWhoCan, projectOfObject }) {
  const object = (req, action) => {
    const o = find("objects", "Object", id(req));
    const projectId = projectOfObject(o);
    access(req, projectId, action);
    return { o, projectId };
  };
  // who can be mentioned: everyone who may read the project
  const people = (projectId) => {
    const profile = db.prepare("SELECT full_name, title FROM users WHERE id = ?");
    return usersWhoCan(projectId, "read").map((u) => ({ ...u, ...profile.get(u.id) }));
  };

  api.get("/objects/:id/comments", (req, res) => {
    const { o, projectId } = object(req, "read");
    res.json({
      comments: db.prepare("SELECT id, user_id, username, text, created_at FROM comments WHERE object_id = ? ORDER BY id").all(o.id),
      people: people(projectId),
    });
  });

  api.post("/objects/:id/comments", (req, res) => {
    const { o, projectId } = object(req, "write");
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text || text.length > 4000) throw new HttpError(422, "text is required (1-4000 characters)");
    const author = req.auth.user;
    const now = new Date().toISOString();
    const comment = db.transaction(() => {
      const r = db.prepare("INSERT INTO comments (object_id, user_id, username, text, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(o.id, author.id, author.username, text, now);
      for (const u of people(projectId)) {
        if (u.id !== author.id && mentions(text, u.username)) {
          db.prepare("INSERT INTO notifications (user_id, project_id, object_id, comment_id, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)")
            .run(u.id, projectId, o.id, r.lastInsertRowid, author.username, now);
        }
      }
      return { id: r.lastInsertRowid, user_id: author.id, username: author.username, text, created_at: now };
    })();
    res.status(201).json(comment);
  });

  // The signed-in user's own notifications, newest first; those of projects they lost access to are left out.
  api.get("/notifications", (req, res) => {
    const rows = db
      .prepare(
        `SELECT n.id, n.type, n.project_id, p.name AS project_name, n.object_id, n.actor, n.created_at, n.read_at, c.text, o.display_id
         FROM notifications n JOIN projects p ON p.id = n.project_id
         LEFT JOIN comments c ON c.id = n.comment_id LEFT JOIN objects o ON o.id = n.object_id
         WHERE n.user_id = ? AND o.deleted_at IS NULL ORDER BY n.id DESC LIMIT 50`
      )
      .all(req.auth.user.id);
    res.json(rows.filter((n) => canSeeProject(req, n.project_id)));
  });

  // Marks one notification of the signed-in user as read, or all of them without an id.
  api.post("/notifications/read", (req, res) => {
    const one = req.body?.id;
    if (one !== undefined && !Number.isInteger(one)) throw new HttpError(422, "id must be an integer");
    db.prepare("UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL AND (? IS NULL OR id = ?)")
      .run(new Date().toISOString(), req.auth.user.id, one ?? null, one ?? null);
    res.status(204).end();
  });
}
