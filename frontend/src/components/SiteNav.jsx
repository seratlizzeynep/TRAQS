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
  const entries = [["/", "layers", t("topbar.home")], ["/projects", "folder", t("projects.title")]];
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
        {entries.map(([to, icon, label]) => (
          <li key={to}>
            <div className="nav-row">
              <NavLink to={to} end className={mark} title={label}>
                <span className="nav-icon"><Icon name={icon} size={17} /></span><span>{label}</span>
              </NavLink>
            </div>
          </li>
        ))}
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
