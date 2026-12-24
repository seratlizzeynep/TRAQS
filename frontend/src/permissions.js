// Mirrors backend/src/permissions.js: which role may do which action.
const MATRIX = {
  admin: ["read", "write", "review", "manage"],
  author: ["read", "write"],
  reviewer: ["read", "review"],
  viewer: ["read"],
};
// A role is the name of a built-in role, or { name, permissions } for one the project defined.
export const can = (role, action) => (typeof role === "string" ? MATRIX[role] : role?.permissions)?.includes(action) ?? false;
export const roleLabel = (role, t) => (typeof role === "string" ? t(`role.${role}`) : role.name || t(`role.${role.key}`));

// Role of the user in a project; administrators hold the Admin role everywhere.
export function roleIn(user, projectId) {
  if (!user) return null;
  if (user.is_admin) return "admin";
  const m = (user.memberships ?? []).find((x) => String(x.project_id) === String(projectId));
  if (!m) return null;
  return m.permissions ? { key: m.role, name: m.role_name, permissions: m.permissions } : m.role;
}
