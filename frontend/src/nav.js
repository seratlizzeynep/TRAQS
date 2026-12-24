import { can } from "./permissions.js";

// The requirement levels shown as branches under "Requirements" (config/link-rules.json).
export const REQUIREMENT_LEVELS = ["UR", "SR", "SW"];

// Left navigation of an opened project. `action` is the permission a role needs to see the entry.
export const NAV_ITEMS = [
  { key: "modules", path: "modules", labelKey: "nav.modules", action: "read" },
  { key: "requirements", path: "requirements", labelKey: "nav.requirements", action: "read", branches: REQUIREMENT_LEVELS },
  { key: "design", path: "design", labelKey: "nav.design", action: "read" },
  { key: "tests", path: "tests", labelKey: "nav.tests", action: "read" },
  { key: "traceability", path: "traceability", labelKey: "nav.traceability", action: "read" },
  { key: "changes", path: "changes", labelKey: "nav.changes", action: "read" },
  { key: "baselines", path: "baselines", labelKey: "nav.baselines", action: "read" },
  { key: "analysis", path: "analysis", labelKey: "nav.analysis", action: "read" },
  { key: "attributes", path: "attributes", labelKey: "nav.attributes", action: "write" },
];

export const navFor = (role) => NAV_ITEMS.filter((i) => can(role, i.action));
