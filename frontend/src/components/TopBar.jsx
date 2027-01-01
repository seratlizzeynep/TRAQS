import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { can, roleIn, roleLabel } from "../permissions.js";
import AccountMenu from "./AccountMenu.jsx";
import ThemePicker from "./ThemePicker.jsx";
import { adminSections } from "../pages/AdminPage.jsx";
import Notifications from "./Notifications.jsx";
import { useSection } from "../useSection.js";

export default function TopBar({ projects: given }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { projectId } = useParams();
  const [projects, setProjects] = useState(given ?? []);
  useEffect(() => {
    if (given) return;
    const load = () => get("/projects").then(setProjects).catch(() => setProjects([]));
    load();
    window.addEventListener("traqs:projects-changed", load);
    return () => window.removeEventListener("traqs:projects-changed", load);
  }, [given, projectId]); // reload when another project is opened, so new projects show up

  const navigate = useNavigate();
  const { parts } = useSection();
  const current = projectId && projects.find((p) => String(p.id) === projectId);
  const { pathname } = useLocation();
  const outside = ["/", "/projects"].includes(pathname);
  // the home page carries the emblem and the way in itself, so the bar keeps to the account there
  const home = pathname === "/";
  // only administrators and project managers have an admin panel; outside a project a manager chooses one
  const managed = projectId ? [] : projects.filter((p) => can(roleIn(user, p.id), "manage"));
  const canAdminister = adminSections(user, projectId).length > 0 || managed.length > 0;
  return (
    <header className={projectId ? "topbar appbar" : home ? "topbar onhome" : "topbar"} role="banner">
      {!projectId && !home && (
        <Link to="/" className="topbar-brand">
          <span className="emblem"><img src="/brand.jpg" alt="" draggable="false" /></span>
          <span className="topbar-name">
            <strong>TRAQS</strong>
          </span>
        </Link>
      )}
      {/* inside a project: where one is */}
      {current && (
        <div className="topbar-crumb">
          <span title={current.name}>{current.name}</span>
          {parts.map((p) => <span key={p}>{p}</span>)}
        </div>
      )}

      {!home && (
        <nav className="topbar-links" aria-label={t("topbar.pages")}>
          <NavLink to="/" end>{t("topbar.home")}</NavLink>
          {/* inside a project this is still the workspace */}
          <NavLink to="/projects">{t("topbar.workspace")}</NavLink>
        </nav>
      )}
      <div className="topbar-actions">
        <ThemePicker />
        <Notifications />
        <AccountMenu role={roleIn(user, projectId) ? roleLabel(roleIn(user, projectId), t) : null} onAdmin={canAdminister ? () => navigate(projectId ? `/projects/${projectId}/admin` : "/admin") : null} />
      </div>
    </header>
  );
}
