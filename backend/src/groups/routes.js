// User groups of a project (SW-55). A group only collects members; what they may do comes from their roles.
import { HttpError } from "../errors.js";

export function mountGroupRoutes(api, { db, find, id, access }) {
  const project = (req) => {
    const p = find("projects", "Project", id(req));
    access(req, p.id, "manage");
    return p;
  };
  const withMembers = (g) => ({
    id: g.id,
    name: g.name,
    members: db
      .prepare(
        `SELECT u.id AS user_id, u.username, u.full_name FROM group_members gm JOIN users u ON u.id = gm.user_id
         WHERE gm.group_id = ? ORDER BY u.username`
      )
      .all(g.id),
  });
  const findGroup = (projectId, req) => {
    const g = db.prepare("SELECT * FROM user_groups WHERE id = ? AND project_id = ?").get(Number(req.params.groupId), projectId);
    if (!g) throw new HttpError(404, "Group not found");
    return g;
  };
  const nameOf = (value) => {
    if (typeof value !== "string" || value.trim() === "" || value.length > 50) {
      throw new HttpError(422, "name is required (max. 50 characters)");
    }
    return value.trim();
  };
  // only members of the project can be in one of its groups
  const usersOf = (projectId, value) => {
    const isMember = db.prepare("SELECT 1 FROM memberships WHERE project_id = ? AND user_id = ?");
    if (!Array.isArray(value) || !value.every((u) => Number.isInteger(u) && isMember.get(projectId, u))) {
      throw new HttpError(422, "user_ids must be a list of members of this project");
    }
    return [...new Set(value)];
  };
  const setMembers = (groupId, userIds) => {
    db.prepare("DELETE FROM group_members WHERE group_id = ?").run(groupId);
    const add = db.prepare("INSERT INTO group_members (group_id, user_id) VALUES (?, ?)");
    for (const u of userIds) add.run(groupId, u);
  };
  const save = (fn) => {
    try {
      return db.transaction(fn)();
    } catch (e) {
      if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new HttpError(409, "a group with this name already exists");
      throw e;
    }
  };

  api.get("/projects/:id/groups", (req, res) => {
    const p = project(req);
    res.json(db.prepare("SELECT * FROM user_groups WHERE project_id = ? ORDER BY name").all(p.id).map(withMembers));
  });
  api.post("/projects/:id/groups", (req, res) => {
    const p = project(req);
    const name = nameOf(req.body?.name);
    const userIds = usersOf(p.id, req.body?.user_ids ?? []);
    const groupId = save(() => {
      const gid = db.prepare("INSERT INTO user_groups (project_id, name) VALUES (?, ?)").run(p.id, name).lastInsertRowid;
      setMembers(gid, userIds);
      return gid;
    });
    res.status(201).json(withMembers({ id: groupId, name }));
  });
  api.patch("/projects/:id/groups/:groupId", (req, res) => {
    const p = project(req);
    const g = findGroup(p.id, req);
    const name = req.body?.name === undefined ? g.name : nameOf(req.body.name);
    const userIds = req.body?.user_ids === undefined ? null : usersOf(p.id, req.body.user_ids);
    save(() => {
      db.prepare("UPDATE user_groups SET name = ? WHERE id = ?").run(name, g.id);
      if (userIds) setMembers(g.id, userIds);
    });
    res.json(withMembers({ id: g.id, name }));
  });
  api.delete("/projects/:id/groups/:groupId", (req, res) => {
    const p = project(req);
    db.prepare("DELETE FROM user_groups WHERE id = ?").run(findGroup(p.id, req).id);
    res.status(204).end();
  });
}
