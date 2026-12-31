// Role permission matrix. Roles apply per project; a user flagged as administrator
// holds the Admin role in every project.
//
//   action      what it covers
//   read        view projects, modules, objects, links
//   write       create / edit / move requirements, parts and modules; choose approvers
//   extract     upload a document and draft requirements from it
//   intake_add  add drafted requirements to the project
//   review      review and validate requirements
//   delete      delete what one may write (and test cases one may test)
//   comment     comment on objects
//   test        create / edit test cases and record their results
//   trace       create / delete links, clear suspect flags
//   change      decide on change requests (screen not built yet)
//   baseline    take and restore baselines (screen not built yet)
//   export      import and export (not built yet)
//   attributes  define the attributes of a project
//   manage      edit or delete the project, manage its members
export const ROLES = ["admin", "author", "tester", "reviewer", "viewer"];
export const ACTIONS = [
  "read", "write", "extract", "intake_add", "review", "delete", "comment",
  "test", "trace", "change", "baseline", "export", "attributes", "manage",
];

const MATRIX = {
  admin: ACTIONS,
  author: ["read", "write", "extract", "intake_add", "delete", "comment", "test", "trace", "export"],
  tester: ["read", "test", "trace", "comment", "export"],
  reviewer: ["read", "review", "comment", "export"],
  viewer: ["read"],
};

// A grant is the name of a built-in role, or the list of actions of a role the project defined.
export const builtinPermissions = (role) => [...(MATRIX[role] ?? [])];
// Several actions: one of them is enough.
export const can = (grant, action) => {
  const has = Array.isArray(grant) ? grant : MATRIX[grant] ?? [];
  return [action].flat().some((a) => has.includes(a));
};

// What the four actions of earlier databases covered, so that nobody loses anything.
export const FORMERLY = {
  write: ["extract", "intake_add", "delete", "comment", "test", "trace"],
  review: ["comment"],
  manage: ["attributes"],
};
