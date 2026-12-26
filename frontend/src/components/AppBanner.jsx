import { useLocation } from "react-router-dom";
import { useI18n } from "../i18n.jsx";
import { NAV_ITEMS } from "../nav.js";

// screens of a project that have no entry of their own in the menu
const OTHER = { objects: "nav.modules", admin: "admin.title", attributes: "attr.title" };

// Between the top bar and the screen: the name of the chosen part of the menu, and the emblem.
export default function AppBanner() {
  const { t } = useI18n();
  const [, section, branch] = useLocation().pathname.match(/^\/projects\/[^/]+\/([^/]+)(?:\/([^/]+))?/) ?? [];
  const item = NAV_ITEMS.find((i) => i.path === section);
  // a requirement level or kind of test goes by its own name, without its code
  const name = item?.branches?.includes(branch)
    ? t(`${item.branchLabel}.${branch}`).split(" – ").pop()
    : t(item?.labelKey ?? OTHER[section] ?? "app.name");
  return (
    <div className="app-banner">
      {/* an opened module writes the way back and its own name here; until then the title below shows */}
      <span id="banner-slot" className="banner-crumb" />
      <strong>{name}</strong>
      <span className="banner-mark">
        <span className="emblem"><img src="/brand.jpg" alt="" draggable="false" /></span>
        <b><i>TRAQS</i></b>
      </span>
    </div>
  );
}
