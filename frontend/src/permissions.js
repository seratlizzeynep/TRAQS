// Mirrors backend/src/permissions.js: which role may do which action.
export const ROLES = ["admin", "author", "tester", "reviewer", "viewer"];
export const ACTIONS = [
  "read", "write", "extract", "intake_add", "review", "delete", "comment",
  "test", "trace", "change", "baseline", "export", "attributes", "manage",
];
// How the actions are grouped where they are ticked; `soon` marks those whose screen is not built yet.
export const ACTION_GROUPS = [
  { key: "requirements", actions: ["write", "extract", "intake_add", "review", "delete", "comment"] },
  { key: "verification", actions: ["test", "trace"] },
  { key: "tracking", actions: ["change", "baseline"] },
  { key: "project", actions: ["read", "export", "attributes", "manage"] },
];
export const SOON = ["change", "baseline", "export"];
const MATRIX = {
  admin: ACTIONS,
  author: ["read", "write", "extract", "intake_add", "delete", "comment", "test", "trace", "export"],
  tester: ["read", "test", "trace", "comment", "export"],
  reviewer: ["read", "review", "comment", "export"],
  viewer: ["read"],
};
// A role is the name of a built-in role, or { name, permissions } for one the project defined.
// With a list of actions, one of them is enough.
export const can = (role, action) => {
  const has = (typeof role === "string" ? MATRIX[role] : role?.permissions) ?? [];
  return [action].flat().some((a) => has.includes(a));
};
export const roleLabel = (role, t) => (typeof role === "string" ? t(`role.${role}`) : role.name || t(`role.${role.key}`));

// Role of the user in a project; administrators hold the Admin role everywhere.
export function roleIn(user, projectId) {
  if (!user) return null;
  if (user.is_admin) return "admin";
  const m = (user.memberships ?? []).find((x) => String(x.project_id) === String(projectId));
  if (!m) return null;
  return m.permissions ? { key: m.role, name: m.role_name, permissions: m.permissions } : m.role;
}
