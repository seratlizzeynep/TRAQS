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
  // the home page has a bar of its own: its name on the left, no brand and no page links
  const atHome = useLocation().pathname === "/";
  // only administrators and project managers have an admin panel; outside a project a manager chooses one
  const managed = projectId ? [] : projects.filter((p) => can(roleIn(user, p.id), "manage"));
  const canAdminister = adminSections(user, projectId).length > 0 || managed.length > 0;
  return (
    <header className={projectId ? "topbar appbar" : atHome ? "topbar homebar" : "topbar"} role="banner">
      {atHome && <Link to="/" className="homebar-title" aria-current="page">{t("topbar.home")}</Link>}
      {!projectId && !atHome && (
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

      {!atHome && (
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
