import { randomBytes } from "node:crypto";
import { HttpError } from "./errors.js";
import { signJwt, verifyJwt } from "./jwt.js";
import { hashPassword, verifyPassword } from "./password.js";
import { ACTIONS, can, ROLES } from "./permissions.js";

const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" + "00".repeat(64); // used to equalise timing for unknown users

export const DEFAULTS = {
  sessionTimeoutMs: 30 * 60 * 1000, // inactivity timeout (NFR-11)
  maxFailedLogins: 5, // lock the account after this many failures (NFR-11)
  lockMs: 15 * 60 * 1000, // how long a locked account stays locked
  tokenLifetimeSec: 12 * 60 * 60, // absolute cap on a token, independent of activity
};

export async function createUser(db, { username, password, isAdmin = false }) {
  const hash = await hashPassword(password);
  const r = db
    .prepare("INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?)")
    .run(username, hash, isAdmin ? 1 : 0);
  return r.lastInsertRowid;
}

// Express 4 does not catch rejected promises, so async handlers forward errors explicitly.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const publicUser = (u) => ({ id: u.id, username: u.username, is_admin: !!u.is_admin, locked: !!u.locked_until });

export function createAuth(db, { jwtSecret, now = () => Date.now(), ...opts }) {
  const cfg = { ...DEFAULTS, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)) };

  const membershipsOf = (userId) =>
    db
      .prepare(
        `SELECT m.project_id, m.role, r.name AS role_name, r.permissions FROM memberships m
         LEFT JOIN roles r ON r.id = m.custom_role_id WHERE m.user_id = ? ORDER BY m.project_id`
      )
      .all(userId)
      .map(({ project_id, role, role_name, permissions }) =>
        permissions ? { project_id, role, role_name, permissions: JSON.parse(permissions) } : { project_id, role }
      );

  const assignedModules = (projectId, userId) =>
    db
      .prepare(
        `SELECT a.module_id FROM module_assignees a JOIN modules mo ON mo.id = a.module_id
         WHERE mo.project_id = ? AND a.user_id = ? ORDER BY a.module_id`
      )
      .all(projectId, userId)
      .map((r) => r.module_id);
  const unassign = (projectId, userId) =>
    db
      .prepare("DELETE FROM module_assignees WHERE user_id = ? AND module_id IN (SELECT id FROM modules WHERE project_id = ?)")
      .run(userId, projectId);

  const grantsOf = (user) => {
    if (user.is_admin) return { "*": "admin" };
    const g = {};
    for (const m of membershipsOf(user.id)) g[m.project_id] = m.permissions ?? m.role;
    return g;
  };

  // ------------------------------------------------- middleware
  const authenticate = (req, _res, next) => {
    const m = /^Bearer (.+)$/.exec(req.get("authorization") ?? "");
    if (!m) throw new HttpError(401, "missing bearer token");
    let claims;
    try {
      claims = verifyJwt(m[1], jwtSecret, Math.floor(now() / 1000));
    } catch (e) {
      throw new HttpError(401, e.message);
    }
    const session = db.prepare("SELECT * FROM sessions WHERE id = ?").get(claims.sid);
    if (!session || session.revoked || session.user_id !== claims.sub) throw new HttpError(401, "invalid session");
    if (now() - session.last_activity > cfg.sessionTimeoutMs) {
      db.prepare("UPDATE sessions SET revoked = 1 WHERE id = ?").run(session.id);
      throw new HttpError(401, "session expired due to inactivity");
    }
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(session.user_id);
    if (!user) throw new HttpError(401, "invalid session");
    db.prepare("UPDATE sessions SET last_activity = ? WHERE id = ?").run(now(), session.id);
    req.auth = { user, sid: session.id, grants: grantsOf(user) };
    next();
  };

  // Rejects calls without the needed permission (role matrix) for the project (project isolation).
  // projectId === null means "all projects" and needs an administrator.
  const access = (req, projectId, action) => {
    const g = req.auth.grants;
    if (projectId === null) {
      if (!can(g["*"], action)) throw new HttpError(403, "forbidden");
      return;
    }
    const role = g[projectId] ?? g["*"];
    if (!role) throw new HttpError(403, "no access to this project");
    if (!can(role, action)) throw new HttpError(403, Array.isArray(role) ? `your role may not ${action}` : `role '${role}' may not ${action}`);
  };
  const canSeeProject = (req, projectId) => !!(req.auth.grants[projectId] ?? req.auth.grants["*"]);

  // ----------------------------------------------- public routes
  const mountPublic = (api) => {
    api.post("/auth/login", wrap(async (req, res) => {
      const { username, password } = req.body ?? {};
      if (typeof username !== "string" || typeof password !== "string") {
        throw new HttpError(422, "username and password are required");
      }
      const user = db.prepare("SELECT * FROM users WHERE username = ?").get(username);
      if (!user) {
        await verifyPassword(password, DUMMY_HASH);
        throw new HttpError(401, "invalid credentials");
      }
      if (user.locked_until && user.locked_until > now()) {
        throw new HttpError(423, "account is locked after too many failed logins");
      }
      if (user.locked_until) {
        // lock has run out: start counting again
        db.prepare("UPDATE users SET locked_until = NULL, failed_attempts = 0 WHERE id = ?").run(user.id);
        user.failed_attempts = 0;
      }
      if (!(await verifyPassword(password, user.password_hash))) {
        const failed = user.failed_attempts + 1;
        const lock = failed >= cfg.maxFailedLogins ? now() + cfg.lockMs : null;
        db.prepare("UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?").run(failed, lock, user.id);
        if (lock) throw new HttpError(423, "account is locked after too many failed logins");
        throw new HttpError(401, "invalid credentials");
      }
      db.prepare("UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?").run(user.id);
      const sid = randomBytes(16).toString("hex");
      db.prepare("INSERT INTO sessions (id, user_id, last_activity) VALUES (?, ?, ?)").run(sid, user.id, now());
      const exp = Math.floor(now() / 1000) + cfg.tokenLifetimeSec;
      res.json({
        token: signJwt({ sub: user.id, sid, exp }, jwtSecret),
        token_type: "Bearer",
        inactivity_timeout_sec: Math.floor(cfg.sessionTimeoutMs / 1000),
        user: publicUser(user),
      });
    }));
  };

  // ---------------------------------------- authenticated routes
  const mountProtected = (api, { find, id }) => {
    api.post("/auth/logout", (req, res) => {
      db.prepare("UPDATE sessions SET revoked = 1 WHERE id = ?").run(req.auth.sid);
      res.status(204).end();
    });
    api.get("/auth/me", (req, res) => {
      res.json({ ...publicUser(req.auth.user), memberships: membershipsOf(req.auth.user.id) });
    });

    api.post("/users", wrap(async (req, res) => {
      access(req, null, "manage");
      const { username, password, is_admin = false } = req.body ?? {};
      if (typeof username !== "string" || username.trim() === "" || username.length > 100) {
        throw new HttpError(422, "username is invalid");
      }
      if (typeof password !== "string" || password.length < 8) {
        throw new HttpError(422, "password must have at least 8 characters");
      }
      if (typeof is_admin !== "boolean") throw new HttpError(422, "is_admin must be a boolean");
      try {
        const uid = await createUser(db, { username, password, isAdmin: is_admin });
        res.status(201).json(publicUser(db.prepare("SELECT * FROM users WHERE id = ?").get(uid)));
      } catch (e) {
        if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new HttpError(409, "username already exists");
        throw e;
      }
    }));
    api.get("/users", (req, res) => {
      access(req, null, "manage");
      res.json(db.prepare("SELECT * FROM users ORDER BY id").all().map(publicUser));
    });
    // Deleting keeps the history intact: an account that has voted on objects stays.
    api.delete("/users/:id", (req, res) => {
      access(req, null, "manage");
      const u = find("users", "User", id(req));
      if (u.id === req.auth.user.id) throw new HttpError(409, "you cannot delete your own account");
      if (db.prepare("SELECT 1 FROM object_approvals WHERE user_id = ? AND vote <> 'not_reviewed' LIMIT 1").get(u.id)) {
        throw new HttpError(409, "this user has approval votes and cannot be deleted");
      }
      db.prepare("DELETE FROM users WHERE id = ?").run(u.id);
      res.status(204).end();
    });
    api.post("/users/:id/unlock", (req, res) => {
      access(req, null, "manage");
      const u = find("users", "User", id(req));
      db.prepare("UPDATE users SET locked_until = NULL, failed_attempts = 0 WHERE id = ?").run(u.id);
      res.json(publicUser(find("users", "User", u.id)));
    });

    // Administrator sets a new password: clears a lock and ends all sessions of that user.
    api.put("/users/:id/password", wrap(async (req, res) => {
      access(req, null, "manage");
      const u = find("users", "User", id(req));
      const password = req.body?.password;
      if (typeof password !== "string" || password.length < 8) {
        throw new HttpError(422, "password must have at least 8 characters");
      }
      const hash = await hashPassword(password);
      db.transaction(() => {
        db.prepare("UPDATE users SET password_hash = ?, failed_attempts = 0, locked_until = NULL WHERE id = ?").run(hash, u.id);
        db.prepare("UPDATE sessions SET revoked = 1 WHERE user_id = ?").run(u.id);
      })();
      res.status(204).end();
    }));

    // Roles a project defines itself. The four built-in roles cannot be changed.
    const publicRole = (r) => ({ id: r.id, project_id: r.project_id, name: r.name, permissions: JSON.parse(r.permissions) });
    const roleInput = (body, current) => {
      const name = body?.name ?? current?.name;
      const permissions = body?.permissions ?? current?.permissions;
      if (typeof name !== "string" || name.trim() === "" || name.length > 50) throw new HttpError(422, "name is required (max. 50 characters)");
      if (!Array.isArray(permissions) || !permissions.every((a) => ACTIONS.includes(a))) {
        throw new HttpError(422, `permissions must be a list of ${ACTIONS.join(", ")}`);
      }
      // every role can at least read the project
      return { name: name.trim(), permissions: JSON.stringify(ACTIONS.filter((a) => a === "read" || permissions.includes(a))) };
    };
    const unique = (fn) => {
      try {
        return fn();
      } catch (e) {
        if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new HttpError(409, "a role with this name already exists");
        throw e;
      }
    };
    api.get("/projects/:id/roles", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      res.json(db.prepare("SELECT * FROM roles WHERE project_id = ? ORDER BY name").all(p.id).map(publicRole));
    });
    api.post("/projects/:id/roles", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      const { name, permissions } = roleInput(req.body);
      const r = unique(() => db.prepare("INSERT INTO roles (project_id, name, permissions) VALUES (?, ?, ?)").run(p.id, name, permissions));
      res.status(201).json(publicRole(find("roles", "Role", r.lastInsertRowid)));
    });
    api.patch("/roles/:id", (req, res) => {
      const role = publicRole(find("roles", "Role", id(req)));
      access(req, role.project_id, "manage");
      const { name, permissions } = roleInput(req.body, role);
      unique(() => db.prepare("UPDATE roles SET name = ?, permissions = ? WHERE id = ?").run(name, permissions, role.id));
      res.json(publicRole(find("roles", "Role", role.id)));
    });
    // Members of a deleted role stay in the project as viewers.
    api.delete("/roles/:id", (req, res) => {
      const role = find("roles", "Role", id(req));
      access(req, role.project_id, "manage");
      db.prepare("DELETE FROM roles WHERE id = ?").run(role.id);
      res.status(204).end();
    });

    // Role of a user in a project (project administrators manage their own project).
    api.get("/projects/:id/members", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      res.json(
        db
          .prepare(
            `SELECT m.user_id, u.username, m.role, r.id AS role_id, r.name AS role_name FROM memberships m
             JOIN users u ON u.id = m.user_id LEFT JOIN roles r ON r.id = m.custom_role_id
             WHERE m.project_id = ? ORDER BY u.username`
          )
          .all(p.id)
          .map(({ role_id, role_name, ...m }) => ({
            ...m,
            ...(role_id && { role_id, role_name }),
            module_ids: assignedModules(p.id, m.user_id),
          }))
      );
    });
    api.put("/projects/:id/members/:userId", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      const u = find("users", "User", Number(req.params.userId));
      const roleId = req.body?.role_id;
      if (roleId !== undefined) {
        const r = db.prepare("SELECT id FROM roles WHERE id = ? AND project_id = ?").get(roleId, p.id);
        if (!r) throw new HttpError(422, "role_id is not a role of this project");
      } else if (!ROLES.includes(req.body?.role)) {
        throw new HttpError(422, `role must be one of ${ROLES.join(", ")}`);
      }
      const role = roleId !== undefined ? "viewer" : req.body.role;
      db.prepare(
        `INSERT INTO memberships (user_id, project_id, role, custom_role_id) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, project_id) DO UPDATE SET role = excluded.role, custom_role_id = excluded.custom_role_id`
      ).run(u.id, p.id, role, roleId ?? null);
      res.json({ user_id: u.id, project_id: p.id, role, ...(roleId !== undefined && { role_id: roleId }) });
    });
    api.put("/projects/:id/members/:userId/modules", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      const userId = Number(req.params.userId);
      if (!db.prepare("SELECT 1 FROM memberships WHERE project_id = ? AND user_id = ?").get(p.id, userId)) {
        throw new HttpError(404, "this user is not a member of the project");
      }
      const ids = req.body?.module_ids;
      const own = new Set(db.prepare("SELECT id FROM modules WHERE project_id = ?").all(p.id).map((m) => m.id));
      if (!Array.isArray(ids) || !ids.every((x) => own.has(x))) {
        throw new HttpError(422, "module_ids must be a list of modules of this project");
      }
      db.transaction(() => {
        unassign(p.id, userId);
        const add = db.prepare("INSERT INTO module_assignees (module_id, user_id) VALUES (?, ?)");
        for (const moduleId of new Set(ids)) add.run(moduleId, userId);
      })();
      res.json({ user_id: userId, module_ids: assignedModules(p.id, userId) });
    });
    api.delete("/projects/:id/members/:userId", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      db.transaction(() => {
        unassign(p.id, Number(req.params.userId));
        db.prepare("DELETE FROM memberships WHERE project_id = ? AND user_id = ?").run(p.id, Number(req.params.userId));
      })();
      res.status(204).end();
    });
  };

  return { authenticate, access, canSeeProject, mountPublic, mountProtected, config: cfg };
}

// Creates the first administrator from the environment if the database has no users yet.
export async function ensureAdmin(db, username, password) {
  if (db.prepare("SELECT COUNT(*) c FROM users").get().c > 0) return false;
  if (!username || !password) return false;
  await createUser(db, { username, password, isAdmin: true });
  return true;
}
