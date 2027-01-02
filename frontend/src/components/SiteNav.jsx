import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import LogoutButton from "./LogoutButton.jsx";

const WIDE = "(min-width: 901px)";

// The side menu of the screens outside a project, drawn like the one inside. A narrow screen has no
// room for it and keeps the top bar alone.
export default function SiteNavOnWide() {
  const [wide, setWide] = useState(() => !!window.matchMedia?.(WIDE).matches);
  useEffect(() => {
    const query = window.matchMedia?.(WIDE);
    if (!query) return;
    const change = () => setWide(query.matches);
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  return wide ? <SiteNav /> : null;
}

function SiteNav() {
  const { t } = useI18n();
  const { user } = useAuth();
  const mark = ({ isActive }) => (isActive ? "active" : undefined);
  return (
    <nav className="leftnav wide site" aria-label={t("app.name")}>
      <div className="leftnav-head">
        <span className="leftnav-brand">
          <img src="/brand.jpg" alt="" draggable="false" />
          <b aria-hidden="true">TRAQS</b>
        </span>
      </div>
      <ul className="leftnav-menu">
        <li>
          <div className="nav-row">
            <NavLink to="/" end className={mark} title={t("topbar.home")}>
              <span className="nav-icon"><Icon name="layers" size={17} /></span><span>{t("topbar.home")}</span>
            </NavLink>
          </div>
        </li>
        <li className="nav-tree">
          {/* the workspace is a heading with what it holds branching under it */}
          <span className="nav-trunk">
            <span className="nav-icon"><Icon name="folder" size={17} /></span><span>{t("topbar.workspace")}</span>
          </span>
          <ul>
            <li>
              <div className="nav-row">
                <NavLink to="/projects" end className={mark} title={t("projects.title")}><span>{t("projects.title")}</span></NavLink>
              </div>
            </li>
          </ul>
        </li>
      </ul>
      <div className="leftnav-foot">
        {user?.is_admin && (
          <NavLink to="/admin" className={mark}><span className="nav-icon"><Icon name="shield" size={17} /></span><span>{t("topbar.admin")}</span></NavLink>
        )}
        <LogoutButton title={t("topbar.logout")}><span className="nav-icon"><Icon name="logout" size={17} /></span><span>{t("topbar.logout")}</span></LogoutButton>
      </div>
    </nav>
  );
}
