import { NavLink, Outlet } from "react-router-dom";
import Icon from "../components/Icon.jsx";
import LogoutButton from "../components/LogoutButton.jsx";
import { useI18n } from "../i18n.jsx";

// Outside a project: the same side card as inside one, leading to the start screen and the projects.
export default function HomeLayout() {
  const { t } = useI18n();
  return (
    <div className="project-area">
      <nav className="leftnav wide" aria-label={t("home.menu")}>
        <div className="leftnav-inner">
          <div className="leftnav-label" aria-hidden="true">{t("nav.workspace")}</div>
          <ul className="leftnav-menu">
            {[["/", "home", "topbar.home"], ["/projects", "layers", "home.projects"]].map(([to, icon, label]) => (
              <li key={to}>
                <div className="nav-row">
                  <NavLink to={to} end className={({ isActive }) => (isActive ? "active" : undefined)}>
                    <Icon name={icon} size={18} />
                    <span>{t(label)}</span>
                  </NavLink>
                </div>
              </li>
            ))}
          </ul>
          <LogoutButton className="leftnav-logout" title={t("topbar.logout")}>
            <Icon name="logout" size={18} />
            <span>{t("topbar.logout")}</span>
          </LogoutButton>
        </div>
      </nav>
      <div className="content"><Outlet /></div>
    </div>
  );
}
