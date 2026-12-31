import { randomBytes } from "node:crypto";
import { HttpError } from "./errors.js";
import { signJwt, verifyJwt } from "./jwt.js";
import { hashPassword, verifyPassword } from "./password.js";
import { ACTIONS, builtinPermissions, can, ROLES } from "./permissions.js";

const DUMMY_HASH =
  "scrypt$00000000000000000000000000000000$" + "00".repeat(64); // used to equalise timing for unknown users

export const DEFAULTS = {
  sessionTimeoutMs: 30 * 60 * 1000, // inactivity timeout (NFR-11)
  maxFailedLogins: 5, // lock the account after this many failures (NFR-11)
  lockMs: 15 * 60 * 1000, // how long a locked account stays locked
  tokenLifetimeSec: 12 * 60 * 60, // absolute cap on a token, independent of activity
  forcePasswordChange: true, // a password someone else set must be replaced at the first login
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

const PROFILE = ["full_name", "email", "title"];
const publicUser = (u) => ({
  id: u.id,
  username: u.username,
  is_admin: !!u.is_admin,
  locked: !!u.locked_until,
  ...(u.must_change_password ? { must_change_password: true } : {}),
  ...Object.fromEntries(PROFILE.filter((f) => u[f]).map((f) => [f, u[f]])),
});

const profileOf = (body) => {
  const out = {};
  for (const f of PROFILE) {
    const v = body?.[f];
    if (v === undefined) continue;
    if (typeof v !== "string" || v.length > 200) throw new HttpError(422, `${f} must be a text of at most 200 characters`);
    out[f] = v.trim();
  }
  if (out.email && !/^[^\s@]+@[^\s@]+$/.test(out.email)) throw new HttpError(422, "email is invalid");
  return out;
};
// Everyone but a system administrator needs a name and an e-mail; a field that is not sent stays as it is.
const requireProfile = (profile, fields) => {
  for (const f of fields) if (!profile[f]) throw new HttpError(422, `${f} is required`);
};
const checkUsername = (username) => {
  if (typeof username !== "string" || username.trim() === "" || username.length > 100) {
    throw new HttpError(422, "username is invalid");
  }
};

const ownName = (name) => (name.startsWith("@") ? null : name); // null: the built-in role keeps its own name

export function createAuth(db, { jwtSecret, now = () => Date.now(), ...opts }) {
  const cfg = { ...DEFAULTS, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)) };

  // Memberships with the role that applies: the project's own role, or its changes to a built-in one.
  // An inactive role grants nothing. A member's own permissions are added to what the role gives.
  const effective = (where, value) =>
    db
      .prepare(
        `SELECT m.user_id, m.project_id, m.role, m.extra_permissions, r.name, r.permissions, r.active FROM memberships m
         LEFT JOIN roles r ON r.id = m.custom_role_id
              OR (m.custom_role_id IS NULL AND r.project_id = m.project_id AND r.builtin = m.role)
         WHERE ${where} ORDER BY m.project_id`
      )
      .all(value)
      .map(({ user_id, project_id, role, extra_permissions, name, permissions, active }) => {
        const fromRole = permissions ? (active ? JSON.parse(permissions) : []) : role;
        const extra = JSON.parse(extra_permissions);
        const has = (a) => can(fromRole, a) || extra.includes(a);
        return {
          user_id,
          project_id,
          role,
          // with own permissions the member can at least read the project
          grant: extra.length ? ACTIONS.filter((a) => a === "read" || has(a)) : fromRole,
          name: permissions ? ownName(name) : undefined,
        };
      });
  const membershipsOf = (userId) =>
    effective("m.user_id = ?", userId).map(({ project_id, role, grant, name }) =>
      Array.isArray(grant) ? { project_id, role, role_name: name, permissions: grant } : { project_id, role }
    );
  // Administrators of the system and the members whose role allows the action.
  const usersWhoCan = (projectId, action) => {
    const members = new Set(effective("m.project_id = ?", projectId).filter((m) => can(m.grant, action)).map((m) => m.user_id));
    return db
      .prepare("SELECT id, username, is_admin FROM users ORDER BY username")
      .all()
      .filter((u) => u.is_admin || members.has(u.id))
      .map(({ id, username }) => ({ id, username }));
  };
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
    // until the password is changed, nothing but that (and logging out) is possible
    if (user.must_change_password && !["/auth/me", "/auth/logout", "/auth/password"].includes(req.path)) {
      throw new HttpError(403, "the password must be changed first");
    }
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
    if (!can(role, action)) {
      const what = [action].flat().join(" or ");
      throw new HttpError(403, Array.isArray(role) ? `your role may not ${what}` : `role '${role}' may not ${what}`);
    }
  };
  const canSeeProject = (req, projectId) => can(req.auth.grants[projectId] ?? req.auth.grants["*"], "read");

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
      db.prepare("INSERT INTO sessions (id, user_id, last_activity, created_at, user_agent) VALUES (?, ?, ?, ?, ?)")
        .run(sid, user.id, now(), now(), (req.get("user-agent") ?? "").slice(0, 300));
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
    // Everyone changes their own password here; it ends their other sessions.
    api.post("/auth/password", wrap(async (req, res) => {
      const { user, sid } = req.auth;
      const { current_password: current, new_password: next } = req.body ?? {};
      if (typeof current !== "string" || typeof next !== "string" || next.length < 8) {
        throw new HttpError(422, "current_password and a new_password of at least 8 characters are required");
      }
      if (!(await verifyPassword(current, user.password_hash))) {
        // guessing is limited the same way as at the login
        const failed = user.failed_attempts + 1;
        const lock = failed >= cfg.maxFailedLogins ? now() + cfg.lockMs : null;
        db.prepare("UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?").run(failed, lock, user.id);
        if (!lock) throw new HttpError(422, "the current password is wrong");
        db.prepare("UPDATE sessions SET revoked = 1 WHERE user_id = ?").run(user.id);
        throw new HttpError(423, "account is locked after too many failed logins");
      }
      if (next === current) throw new HttpError(409, "the new password must differ from the current one");
      const hash = await hashPassword(next);
      db.transaction(() => {
        db.prepare("UPDATE users SET password_hash = ?, failed_attempts = 0, must_change_password = 0 WHERE id = ?").run(hash, user.id);
        db.prepare("UPDATE sessions SET revoked = 1 WHERE user_id = ? AND id <> ?").run(user.id, sid);
      })();
      res.status(204).end();
    }));
    // The own sessions that can still be used, and when the account was logged in before this session.
    const openSessions = (userId) =>
      db
        .prepare(
          `SELECT rowid AS id, id AS sid, created_at, last_activity, user_agent FROM sessions
           WHERE user_id = ? AND revoked = 0 AND last_activity >= ? AND (created_at IS NULL OR created_at >= ?)
           ORDER BY last_activity DESC`
        )
        .all(userId, now() - cfg.sessionTimeoutMs, now() - cfg.tokenLifetimeSec * 1000);
    api.get("/auth/sessions", (req, res) => {
      const { user, sid } = req.auth;
      const before = db
        .prepare(
          `SELECT created_at FROM sessions WHERE user_id = ? AND created_at IS NOT NULL
           AND rowid < (SELECT rowid FROM sessions WHERE id = ?) ORDER BY rowid DESC LIMIT 1`
        )
        .get(user.id, sid);
      res.json({
        previous_login: before?.created_at ?? null,
        sessions: openSessions(user.id).map(({ sid: other, ...s }) => ({ ...s, current: other === sid })),
      });
    });
    // End one of the own sessions, or all but the one in use.
    api.delete("/auth/sessions", (req, res) => {
      db.prepare("UPDATE sessions SET revoked = 1 WHERE user_id = ? AND id <> ?").run(req.auth.user.id, req.auth.sid);
      res.status(204).end();
    });
    api.delete("/auth/sessions/:sessionId", (req, res) => {
      const r = db
        .prepare("UPDATE sessions SET revoked = 1 WHERE rowid = ? AND user_id = ?")
        .run(Number(req.params.sessionId), req.auth.user.id);
      if (!r.changes) throw new HttpError(404, "Session not found");
      res.status(204).end();
    });
    api.get("/auth/me", (req, res) => {
      res.json({ ...publicUser(req.auth.user), memberships: membershipsOf(req.auth.user.id) });
    });

    const saveProfile = (uid, fields) => {
      for (const [f, v] of Object.entries(fields)) db.prepare(`UPDATE users SET ${f} = ? WHERE id = ?`).run(v, uid);
    };
    api.patch("/users/:id", (req, res) => {
      access(req, null, "manage");
      const u = find("users", "User", id(req));
      const profile = profileOf(req.body);
      if (!u.is_admin) requireProfile(profile, ["full_name", "email"].filter((f) => f in profile));
      const username = req.body?.username;
      if (username !== undefined) checkUsername(username);
      try {
        db.transaction(() => {
          if (username !== undefined) db.prepare("UPDATE users SET username = ? WHERE id = ?").run(username, u.id);
          saveProfile(u.id, profile);
        })();
      } catch (e) {
        if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new HttpError(409, "username already exists");
        throw e;
      }
      res.json(publicUser(find("users", "User", u.id)));
    });

    api.post("/users", wrap(async (req, res) => {
      access(req, null, "manage");
      const { username, password, is_admin = false } = req.body ?? {};
      checkUsername(username);
      const profile = profileOf(req.body);
      if (typeof password !== "string" || password.length < 8) {
        throw new HttpError(422, "password must have at least 8 characters");
      }
      if (typeof is_admin !== "boolean") throw new HttpError(422, "is_admin must be a boolean");
      if (!is_admin) requireProfile(profile, ["full_name", "email"]);
      try {
        const uid = await createUser(db, { username, password, isAdmin: is_admin });
        saveProfile(uid, profile);
        if (cfg.forcePasswordChange) db.prepare("UPDATE users SET must_change_password = 1 WHERE id = ?").run(uid);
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
        // a password set for somebody else is only a temporary one
        if (cfg.forcePasswordChange && u.id !== req.auth.user.id) {
          db.prepare("UPDATE users SET must_change_password = 1 WHERE id = ?").run(u.id);
        }
      })();
      res.status(204).end();
    }));

    // The roles of a project: the four built-in ones (which it may change or remove) and its own.
    // A role is addressed by its built-in key or, for its own roles, by its id.
    const rowOf = (projectId, ref) =>
      ROLES.includes(ref)
        ? db.prepare("SELECT * FROM roles WHERE project_id = ? AND builtin = ?").get(projectId, ref)
        : db.prepare("SELECT * FROM roles WHERE project_id = ? AND builtin IS NULL AND id = ?").get(projectId, Number(ref));
    const publicRole = (key, row) => ({
      ...(key ? { key } : { id: row.id }),
      name: row ? ownName(row.name) : null,
      permissions: row ? JSON.parse(row.permissions) : builtinPermissions(key),
      active: row ? !!row.active : true,
    });
    const findRole = (projectId, ref) => {
      const row = rowOf(projectId, ref);
      const key = ROLES.includes(ref) ? ref : null;
      if (key ? row?.deleted : !row) throw new HttpError(404, "Role not found");
      return { key, row, ...publicRole(key, row) };
    };
    const rolesOf = (projectId) => [
      ...ROLES.filter((key) => !rowOf(projectId, key)?.deleted).map((key) => publicRole(key, rowOf(projectId, key))),
      ...db
        .prepare("SELECT * FROM roles WHERE project_id = ? AND builtin IS NULL ORDER BY name")
        .all(projectId)
        .map((row) => publicRole(null, row)),
    ];
    const roleInput = (body, current) => {
      const name = body?.name ?? current?.name;
      const permissions = body?.permissions ?? current?.permissions ?? [];
      const active = body?.active ?? current?.active ?? true;
      const named = name !== null && name !== undefined;
      if (named || !current?.key) {
        if (typeof name !== "string" || name.trim() === "" || name.length > 50 || name.startsWith("@")) {
          throw new HttpError(422, "name is required (max. 50 characters)");
        }
      }
      if (!Array.isArray(permissions) || !permissions.every((a) => ACTIONS.includes(a))) {
        throw new HttpError(422, `permissions must be a list of ${ACTIONS.join(", ")}`);
      }
      if (typeof active !== "boolean") throw new HttpError(422, "active must be a boolean");
      return {
        name: named ? name.trim() : `@${current.key}`,
        // every role can at least read the project
        permissions: JSON.stringify(ACTIONS.filter((a) => a === "read" || permissions.includes(a))),
        active: active ? 1 : 0,
      };
    };
    const unique = (fn) => {
      try {
        return fn();
      } catch (e) {
        if (String(e.code).startsWith("SQLITE_CONSTRAINT")) throw new HttpError(409, "a role with this name already exists");
        throw e;
      }
    };
    const insertRole = (projectId, key, v, deleted = 0) =>
      db
        .prepare("INSERT INTO roles (project_id, builtin, name, permissions, active, deleted) VALUES (?, ?, ?, ?, ?, ?)")
        .run(projectId, key, v.name, v.permissions, v.active, deleted).lastInsertRowid;
    const project = (req) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      return p;
    };
    api.get("/projects/:id/roles", (req, res) => res.json(rolesOf(project(req).id)));
    api.post("/projects/:id/roles", (req, res) => {
      const p = project(req);
      const v = roleInput(req.body);
      const rid = unique(() => insertRole(p.id, null, v));
      res.status(201).json(publicRole(null, rowOf(p.id, rid)));
    });
    api.patch("/projects/:id/roles/:ref", (req, res) => {
      const p = project(req);
      const role = findRole(p.id, req.params.ref);
      const v = roleInput(req.body, role);
      unique(() => {
        if (!role.row) insertRole(p.id, role.key, v);
        else db.prepare("UPDATE roles SET name = ?, permissions = ?, active = ? WHERE id = ?").run(v.name, v.permissions, v.active, role.row.id);
      });
      res.json(publicRole(role.key, rowOf(p.id, req.params.ref)));
    });
    // The members of a deleted role leave the project.
    api.delete("/projects/:id/roles/:ref", (req, res) => {
      const p = project(req);
      const role = findRole(p.id, req.params.ref);
      db.transaction(() => {
        const holders = role.key
          ? db.prepare("SELECT user_id FROM memberships WHERE project_id = ? AND role = ? AND custom_role_id IS NULL").all(p.id, role.key)
          : db.prepare("SELECT user_id FROM memberships WHERE project_id = ? AND custom_role_id = ?").all(p.id, role.row.id);
        for (const { user_id } of holders) {
          unassign(p.id, user_id);
          db.prepare("DELETE FROM memberships WHERE project_id = ? AND user_id = ?").run(p.id, user_id);
        }
        if (!role.key) db.prepare("DELETE FROM roles WHERE id = ?").run(role.row.id);
        else if (role.row) db.prepare("UPDATE roles SET deleted = 1 WHERE id = ?").run(role.row.id);
        else insertRole(p.id, role.key, { name: `@${role.key}`, permissions: "[]", active: 0 }, 1);
      })();
      res.status(204).end();
    });

    // Role of a user in a project (project administrators manage their own project).
    api.get("/projects/:id/members", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      res.json(
        db
          .prepare(
            `SELECT m.user_id, u.username, u.full_name, u.email, u.title, m.role, m.extra_permissions, r.id AS role_id, r.name AS role_name FROM memberships m
             JOIN users u ON u.id = m.user_id LEFT JOIN roles r ON r.id = m.custom_role_id
             WHERE m.project_id = ? ORDER BY u.username`
          )
          .all(p.id)
          .map(({ role_id, role_name, full_name, email, title, extra_permissions, ...m }) => ({
            ...m,
            ...(extra_permissions !== "[]" && { extra_permissions: JSON.parse(extra_permissions) }),
            ...(full_name && { full_name }),
            ...(title && { title }),
            ...(email && { email }),
            ...(role_id && { role_id, role_name }),
          }))
      );
    });
    api.put("/projects/:id/members/:userId", (req, res) => {
      const p = find("projects", "Project", id(req));
      access(req, p.id, "manage");
      const u = find("users", "User", Number(req.params.userId));
      const roleId = req.body?.role_id;
      if (roleId === undefined && !ROLES.includes(req.body?.role)) {
        throw new HttpError(422, `role must be one of ${ROLES.join(", ")}`);
      }
      const row = rowOf(p.id, roleId === undefined ? req.body.role : roleId);
      if (roleId !== undefined && !row) throw new HttpError(422, "role_id is not a role of this project");
      if (row && (row.deleted || !row.active)) throw new HttpError(422, "this role is not active in this project");
      const role = roleId !== undefined ? "viewer" : req.body.role;
      const joins = !db.prepare("SELECT 1 FROM memberships WHERE project_id = ? AND user_id = ?").get(p.id, u.id);
      db.prepare(
        `INSERT INTO memberships (user_id, project_id, role, custom_role_id) VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, project_id) DO UPDATE SET role = excluded.role, custom_role_id = excluded.custom_role_id`
      ).run(u.id, p.id, role, roleId ?? null);
      // someone new to the project is told so, also when they added themselves
      if (joins) {
        db.prepare("INSERT INTO notifications (user_id, type, project_id, actor, created_at) VALUES (?, 'project_added', ?, ?, ?)")
          .run(u.id, p.id, req.auth.user.username, new Date().toISOString());
      }
      res.json({ user_id: u.id, project_id: p.id, role, ...(roleId !== undefined && { role_id: roleId }) });
    });
    // Permissions of one member in this project, on top of the role; the list replaces the earlier one.
    api.put("/projects/:id/members/:userId/permissions", (req, res) => {
      const p = project(req);
      const permissions = req.body?.permissions;
      if (!Array.isArray(permissions) || !permissions.every((a) => ACTIONS.includes(a))) {
        throw new HttpError(422, `permissions must be a list of ${ACTIONS.join(", ")}`);
      }
      const own = ACTIONS.filter((a) => permissions.includes(a));
      const r = db
        .prepare("UPDATE memberships SET extra_permissions = ? WHERE project_id = ? AND user_id = ?")
        .run(JSON.stringify(own), p.id, Number(req.params.userId));
      if (!r.changes) throw new HttpError(404, "Member not found");
      res.json({ user_id: Number(req.params.userId), project_id: p.id, extra_permissions: own });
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

  return { authenticate, access, canSeeProject, usersWhoCan, mountPublic, mountProtected, config: cfg };
}

// Creates the first administrator from the environment if the database has no users yet.
export async function ensureAdmin(db, username, password) {
  if (db.prepare("SELECT COUNT(*) c FROM users").get().c > 0) return false;
  if (!username || !password) return false;
  const uid = await createUser(db, { username, password, isAdmin: true });
  db.prepare("UPDATE users SET must_change_password = 1 WHERE id = ?").run(uid);
  return true;
}
