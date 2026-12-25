import { can } from "./permissions.js";

// The requirement levels shown as branches under "Requirements" (config/link-rules.json).
export const REQUIREMENT_LEVELS = ["UR", "SR", "SW"];
// Kinds of test cases, stored in the "test_type" attribute.
export const TEST_TYPES = ["Unit", "Integration", "System", "Acceptance"];

// A part (design item) is level DI; an object without a level counts as a part too.
export const isPart = (o) => !o.attributes?.level || o.attributes.level === "DI";

// The project opened last; the start screen shows its menu.
export const lastProject = () => {
  try { return localStorage.getItem("traqs.project"); } catch { return null; }
};
export const rememberProject = (id) => {
  try { localStorage.setItem("traqs.project", id); } catch { /* storage unavailable */ }
};

// Left navigation of an opened project. `action` is the permission a role needs to see the entry.
export const NAV_ITEMS = [
  { key: "modules", icon: "layers", path: "modules", labelKey: "nav.modules", action: "read" },
  { key: "assigned", icon: "user", path: "assigned", labelKey: "nav.assigned", action: "read" },
  { key: "requirements", icon: "doc", path: "requirements", labelKey: "nav.requirements", action: "read", branches: REQUIREMENT_LEVELS, kindKey: "level", branchLabel: "modules.level" },
  { key: "tests", icon: "check", path: "tests", labelKey: "nav.tests", action: "read", branches: TEST_TYPES, kindKey: "test_type", branchLabel: "testtype" },
  { key: "traceability", icon: "trace", path: "traceability", labelKey: "nav.traceability", action: "read" },
  { key: "changes", icon: "swap", path: "changes", labelKey: "nav.changes", action: "read" },
  { key: "baselines", icon: "flag", path: "baselines", labelKey: "nav.baselines", action: "read" },
  { key: "analysis", icon: "chart", path: "analysis", labelKey: "nav.analysis", action: "read" },
];

export const navFor = (role) => NAV_ITEMS.filter((i) => can(role, i.action));
