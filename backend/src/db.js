import Database from "better-sqlite3";
import { ACTIONS, FORMERLY } from "./permissions.js";

// Relational schema: projects 1-* modules 1-* objects; objects form a tree
// via parent_id, siblings are ordered by a gap-free 0-based `position`.
export function openDb(path = process.env.TRAQS_DATABASE ?? "traqs.db") {
  const db = new Database(path);
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT 'layers',
      color TEXT NOT NULL DEFAULT 'plum',
      next_seq INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS modules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT ''
    );
    -- who is responsible for a module (shown on the module; it does not change what they may access)
    CREATE TABLE IF NOT EXISTS module_assignees (
      module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (module_id, user_id)
    );
    -- what a user chose about how lists are shown, such as the hidden columns of a table
    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      PRIMARY KEY (user_id, key)
    );
    CREATE TABLE IF NOT EXISTS objects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
      parent_id INTEGER REFERENCES objects(id) ON DELETE CASCADE,
      position INTEGER NOT NULL DEFAULT 0,
      heading TEXT NOT NULL DEFAULT '',
      text TEXT NOT NULL DEFAULT '',
      display_id TEXT,
      deleted_at TEXT
    );
    -- IDs of deleted objects; an ID listed here is never issued again.
    CREATE TABLE IF NOT EXISTS id_blacklist (
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      display_id TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      PRIMARY KEY (project_id, display_id)
    );
    -- Typed links between objects (the allowed types come from config/link-types.json).
    CREATE TABLE IF NOT EXISTS links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      target_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      suspect INTEGER NOT NULL DEFAULT 0,
      UNIQUE (source_id, target_id, type)
    );
    CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_id);
    -- Trail of cleared suspect flags: who cleared which link, when, and why (append-only).
    CREATE TABLE IF NOT EXISTS suspect_clearances (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      link_id INTEGER NOT NULL,
      source_id INTEGER NOT NULL,
      target_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      reason TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      username TEXT NOT NULL,
      cleared_at TEXT NOT NULL
    );
    -- Approvers chosen per object; each casts a vote (not_reviewed = no vote yet, validated, rejected).
    CREATE TABLE IF NOT EXISTS object_approvals (
      object_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      username TEXT NOT NULL,
      vote TEXT NOT NULL DEFAULT 'not_reviewed',
      voted_at TEXT,
      PRIMARY KEY (object_id, user_id)
    );
    -- beside the text of a requirement: why it is asked, when it is met, and its tags (lists as JSON)
    CREATE TABLE IF NOT EXISTS object_details (
      object_id INTEGER PRIMARY KEY REFERENCES objects(id) ON DELETE CASCADE,
      rationale TEXT NOT NULL DEFAULT '',
      criteria TEXT NOT NULL DEFAULT '[]',
      tags TEXT NOT NULL DEFAULT '[]',
      precondition TEXT NOT NULL DEFAULT '',
      steps TEXT NOT NULL DEFAULT '[]',
      created_by TEXT,
      created_at TEXT,
      updated_by TEXT,
      updated_at TEXT
    );
    CREATE TABLE IF NOT EXISTS object_attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      object_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      size INTEGER NOT NULL,
      data BLOB NOT NULL,
      username TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    -- runs of the chain analysis; result is the JSON of a finished run
    CREATE TABLE IF NOT EXISTS analysis_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'running',
      progress INTEGER NOT NULL DEFAULT 0,
      result TEXT,
      error TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      finished_at TEXT
    );
    -- runs of the document intake; the uploaded file is not kept, result is the JSON of the drafts
    CREATE TABLE IF NOT EXISTS intake_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'running',
      progress INTEGER NOT NULL DEFAULT 0,
      result TEXT,
      error TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      finished_at TEXT
    );
    -- discussion on an object; "@name" in a comment notifies that user
    CREATE TABLE IF NOT EXISTS comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      object_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      username TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_comments_object ON comments(object_id);
    -- what a user is told about: a mention in a comment, a failed test or being added to a project
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'mention',
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      object_id INTEGER REFERENCES objects(id) ON DELETE CASCADE,
      comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
      actor TEXT NOT NULL,
      created_at TEXT NOT NULL,
      read_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      is_admin INTEGER NOT NULL DEFAULT 0,
      failed_attempts INTEGER NOT NULL DEFAULT 0,
      locked_until INTEGER
    );
    -- roles a project defines beside the four built-in ones; permissions is a JSON list of actions
    CREATE TABLE IF NOT EXISTS roles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      name TEXT NOT NULL COLLATE NOCASE,
      permissions TEXT NOT NULL,
      UNIQUE (project_id, name)
    );
    CREATE TABLE IF NOT EXISTS memberships (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      PRIMARY KEY (user_id, project_id)
    );
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      last_activity INTEGER NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0
    );
    -- User-defined, typed attributes: definitions per project, values per object.
    CREATE TABLE IF NOT EXISTS attribute_definitions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL,
      options TEXT NOT NULL DEFAULT '{}',
      position INTEGER NOT NULL DEFAULT 0,
      UNIQUE (project_id, key)
    );
    CREATE TABLE IF NOT EXISTS attribute_values (
      object_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
      definition_id INTEGER NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
      value_text TEXT,
      value_number REAL,
      PRIMARY KEY (object_id, definition_id)
    );
    CREATE INDEX IF NOT EXISTS idx_attr_values_def ON attribute_values(definition_id);
    CREATE INDEX IF NOT EXISTS idx_modules_project ON modules(project_id);
    CREATE INDEX IF NOT EXISTS idx_objects_module ON objects(module_id);
    CREATE INDEX IF NOT EXISTS idx_objects_parent ON objects(parent_id);
  `);
  migrate(db);
  return db;
}

// Bring databases created by an earlier schema version up to date.
function migrate(db) {
  const has = (table, col) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === col);
  // the name the user gave a document of the intake, and their saved work on its drafts
  if (!has("intake_jobs", "name")) db.exec("ALTER TABLE intake_jobs ADD COLUMN name TEXT NOT NULL DEFAULT ''");
  if (!has("intake_jobs", "draft")) db.exec("ALTER TABLE intake_jobs ADD COLUMN draft TEXT");
  if (!has("intake_jobs", "updated_at")) db.exec("ALTER TABLE intake_jobs ADD COLUMN updated_at TEXT");
  // databases from before test steps and authorship were kept
  for (const [col, type] of [["precondition", "TEXT NOT NULL DEFAULT ''"], ["steps", "TEXT NOT NULL DEFAULT '[]'"],
    ["created_by", "TEXT"], ["created_at", "TEXT"], ["updated_by", "TEXT"], ["updated_at", "TEXT"]]) {
    if (!has("object_details", col)) db.exec(`ALTER TABLE object_details ADD COLUMN ${col} ${type}`);
  }
  if (!has("projects", "next_seq")) db.exec("ALTER TABLE projects ADD COLUMN next_seq INTEGER NOT NULL DEFAULT 1");
  // the symbol and colour of a project's card
  if (!has("projects", "icon")) db.exec("ALTER TABLE projects ADD COLUMN icon TEXT NOT NULL DEFAULT 'layers'");
  if (!has("projects", "color")) db.exec("ALTER TABLE projects ADD COLUMN color TEXT NOT NULL DEFAULT 'plum'");
  // set: the member has this custom role; `role` then is 'viewer', what remains if it is deleted
  if (!has("memberships", "custom_role_id")) db.exec("ALTER TABLE memberships ADD COLUMN custom_role_id INTEGER REFERENCES roles(id) ON DELETE SET NULL");
  // builtin: this row changes one of the four built-in roles in its project (name '@<role>' = keeps its own name)
  if (!has("roles", "builtin")) db.exec("ALTER TABLE roles ADD COLUMN builtin TEXT");
  if (!has("roles", "active")) db.exec("ALTER TABLE roles ADD COLUMN active INTEGER NOT NULL DEFAULT 1");
  if (!has("roles", "deleted")) db.exec("ALTER TABLE roles ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0");
  // actions a single member may do in this project on top of the role (JSON list)
  if (!has("memberships", "extra_permissions")) db.exec("ALTER TABLE memberships ADD COLUMN extra_permissions TEXT NOT NULL DEFAULT '[]'");
  for (const col of ["full_name", "email", "title"]) {
    if (!has("users", col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
  }
  // Accounts made before all have a password that was set for them.
  if (!has("users", "must_change_password")) {
    db.exec("ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0");
    db.exec("UPDATE users SET must_change_password = 1");
  }
  // when and from what a session was opened (shown in the profile)
  if (!has("sessions", "created_at")) db.exec("ALTER TABLE sessions ADD COLUMN created_at INTEGER");
  if (!has("sessions", "user_agent")) db.exec("ALTER TABLE sessions ADD COLUMN user_agent TEXT NOT NULL DEFAULT ''");
  if (!has("objects", "display_id")) db.exec("ALTER TABLE objects ADD COLUMN display_id TEXT");
  if (!has("objects", "validation_status")) {
    db.exec(`
      ALTER TABLE objects ADD COLUMN validation_status TEXT NOT NULL DEFAULT 'not_reviewed';
      ALTER TABLE objects ADD COLUMN validated_by TEXT;
      ALTER TABLE objects ADD COLUMN validated_at TEXT;
    `);
  }
  // the last outcome recorded for a test case: not_run, passed or failed
  if (!has("objects", "test_result")) db.exec("ALTER TABLE objects ADD COLUMN test_result TEXT NOT NULL DEFAULT 'not_run'");
  // Notifications used to be mentions only; the table is rebuilt so that other kinds fit.
  if (!has("notifications", "type")) {
    db.transaction(() => db.exec(`
      ALTER TABLE notifications RENAME TO notifications_old;
      CREATE TABLE notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL DEFAULT 'mention',
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        object_id INTEGER REFERENCES objects(id) ON DELETE CASCADE,
        comment_id INTEGER REFERENCES comments(id) ON DELETE CASCADE,
        actor TEXT NOT NULL,
        created_at TEXT NOT NULL,
        read_at TEXT
      );
      INSERT INTO notifications (id, user_id, project_id, object_id, comment_id, actor, created_at, read_at)
        SELECT n.id, n.user_id, m.project_id, n.object_id, n.comment_id, n.actor, n.created_at, n.read_at
        FROM notifications_old n JOIN objects o ON o.id = n.object_id JOIN modules m ON m.id = o.module_id;
      DROP TABLE notifications_old;
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    `))();
  }
  if (!has("objects", "deleted_at")) db.exec("ALTER TABLE objects ADD COLUMN deleted_at TEXT");
  // Links created before link types existed become informative "Refers" links.
  if (!has("links", "type")) {
    db.exec(`
      ALTER TABLE links RENAME TO links_old;
      CREATE TABLE links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
        target_id INTEGER NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        suspect INTEGER NOT NULL DEFAULT 0,
        UNIQUE (source_id, target_id, type)
      );
      INSERT INTO links (id, source_id, target_id, type, suspect) SELECT id, source_id, target_id, 'Refers', suspect FROM links_old;
      DROP TABLE links_old;
      CREATE INDEX IF NOT EXISTS idx_links_target ON links(target_id);
    `);
  }
  // Backfill IDs for objects that were created before display IDs existed.
  const missing = db
    .prepare(
      `SELECT o.id, m.project_id FROM objects o JOIN modules m ON m.id = o.module_id
       WHERE o.display_id IS NULL ORDER BY o.id`
    )
    .all();
  for (const o of missing) {
    const display = nextDisplayId(db, o.project_id);
    db.prepare("UPDATE objects SET display_id = ? WHERE id = ?").run(display, o.id);
  }
  // Once: parts and test cases created before they had their own prefix are renamed; the number stays.
  if (db.pragma("user_version", { simple: true }) < 1) {
    db.transaction(() => {
      renamePrefixes(db);
      db.pragma("user_version = 1");
    })();
  }
  openRoleNames(db);
  // Once: the permissions of roles and members are spread over the finer actions.
  if (db.pragma("user_version", { simple: true }) < 2) {
    db.transaction(() => {
      splitPermissions(db);
      db.pragma("user_version = 2");
    })();
  }
}

// Earlier databases knew four actions; what they covered is now spread over more of them.
function splitPermissions(db) {
  const widen = (json) => {
    const had = JSON.parse(json);
    const has = new Set([...had, ...had.flatMap((a) => FORMERLY[a] ?? [])]);
    return JSON.stringify(ACTIONS.filter((a) => has.has(a)));
  };
  for (const r of db.prepare("SELECT id, permissions FROM roles").all()) {
    db.prepare("UPDATE roles SET permissions = ? WHERE id = ?").run(widen(r.permissions), r.id);
  }
  for (const m of db.prepare("SELECT user_id, project_id, extra_permissions FROM memberships").all()) {
    db.prepare("UPDATE memberships SET extra_permissions = ? WHERE user_id = ? AND project_id = ?")
      .run(widen(m.extra_permissions), m.user_id, m.project_id);
  }
}

// The role column used to list the four built-in roles in a CHECK; the table is rebuilt without it.
function openRoleNames(db) {
  const { sql } = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'memberships'").get();
  if (!sql.includes("CHECK")) return;
  db.transaction(() => db.exec(`
    ${sql.replace(/CREATE TABLE "?memberships"?/, "CREATE TABLE memberships_new").replace(/\s*CHECK \(role IN \([^)]*\)\)/, "")};
    INSERT INTO memberships_new SELECT * FROM memberships;
    DROP TABLE memberships;
    ALTER TABLE memberships_new RENAME TO memberships;
  `))();
}

// In projects with a Level attribute an object without a level counts as a part, as on screen.
// Deleted objects keep their ID: it is on the blacklist.
function renamePrefixes(db) {
  const rows = db
    .prepare(
      `SELECT o.id, o.display_id, v.value_text AS level
       FROM objects o JOIN modules m ON m.id = o.module_id
       JOIN attribute_definitions d ON d.project_id = m.project_id AND d.key = 'level'
       LEFT JOIN attribute_values v ON v.object_id = o.id AND v.definition_id = d.id
       WHERE o.deleted_at IS NULL AND o.display_id LIKE 'REQ-%'`
    )
    .all();
  const rename = db.prepare("UPDATE objects SET display_id = ? WHERE id = ?");
  for (const o of rows) {
    const prefix = ID_PREFIX[o.level || "DI"];
    if (prefix) rename.run(o.display_id.replace("REQ", prefix), o.id);
  }
}

// The prefix says what an object is when it is created: a part (DI), a test case (TC) or else a requirement.
const ID_PREFIX = { DI: "NSN", TC: "TC" };
export const formatDisplayId = (n, level) => `${ID_PREFIX[level] ?? "REQ"}-${String(n).padStart(4, "0")}`;

// Issues the next sequential ID of a project (REQ-0001, NSN-0002, ...).
// The counter only moves forward and blacklisted IDs are skipped, so an ID is never reused.
export function nextDisplayId(db, projectId, level) {
  for (;;) {
    const { next_seq } = db.prepare("SELECT next_seq FROM projects WHERE id = ?").get(projectId);
    db.prepare("UPDATE projects SET next_seq = next_seq + 1 WHERE id = ?").run(projectId);
    const candidate = formatDisplayId(next_seq, level);
    const blocked = db
      .prepare("SELECT 1 FROM id_blacklist WHERE project_id = ? AND display_id = ?")
      .get(projectId, candidate);
    if (!blocked) return candidate;
  }
}
