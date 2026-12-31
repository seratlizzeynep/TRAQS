import { useLocation, useSearchParams } from "react-router-dom";
import { useI18n } from "./i18n.jsx";
import { NAV_ITEMS } from "./nav.js";

// screens of a project that have no entry of their own in the menu
const OTHER = { objects: "modules", admin: "admin", attributes: "attributes" };

// Which part of the program is open: what the header and the banner call it.
export function useSection() {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const [, section, branch] = pathname.match(/^\/(?:projects\/[^/]+\/)?([^/]+)(?:\/([^/]+))?/) ?? [];
  const item = NAV_ITEMS.find((i) => i.path === section);
  if (section === "admin") {
    const part = params.get("section");
    const name = ["access", "users", "attributes"].includes(part) ? t(`admin.section.${part}`) : null;
    return { key: "admin", parts: name ? [t("topbar.admin"), name] : [t("topbar.admin")], title: name ?? t("topbar.admin"), eyebrow: name ? t("topbar.admin") : null, lead: name ? t(`admin.section.${part}.desc`) : t("admin.lead") };
  }
  const key = item?.key ?? OTHER[section];
  // a requirement level or kind of test goes by its own name, without its code
  const name = item?.branches?.includes(branch)
    ? t(`${item.branchLabel}.${branch}`).split(" – ").pop()
    : t(item?.labelKey ?? (key === "attributes" ? "attr.title" : key === "modules" ? "nav.modules" : "app.name"));
  return { key, parts: [name], title: name, eyebrow: null, lead: key && key !== "attributes" ? t(`nav.lead.${key}`) : null };
}
