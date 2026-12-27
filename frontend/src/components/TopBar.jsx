import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { can, roleIn } from "../permissions.js";
import AccountMenu from "./AccountMenu.jsx";
import ThemePicker from "./ThemePicker.jsx";
import AdminPanel, { adminSections } from "./AdminPanel.jsx";
import Icon from "./Icon.jsx";
import Notifications from "./Notifications.jsx";

// the pointed end of a step in the project trail
const TrailTip = () => (
  <svg className="trail-tip" viewBox="0 0 20 56" preserveAspectRatio="none" aria-hidden="true">
    <path className="trail-tip-fill" d="M0 0 L20 28 L0 56 Z" />
    <path className="trail-tip-edge" d="M0 .5 L19.5 28 L0 55.5" vectorEffect="non-scaling-stroke" />
  </svg>
);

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

  const [adminOpen, setAdminOpen] = useState(false);
  const current = projectId && projects.find((p) => String(p.id) === projectId);
  const outside = ["/", "/projects"].includes(useLocation().pathname);
  // only administrators and project managers have an admin panel; outside a project a manager chooses one
  const managed = projectId ? [] : projects.filter((p) => can(roleIn(user, p.id), "manage"));
  const canAdminister = adminSections(user, projectId).length > 0 || managed.length > 0;
  return (
    <header className="topbar" role="banner">
      {outside && (
        <div className="topbar-brand">
          <span className="emblem"><img src="/brand.jpg" alt="" draggable="false" /></span>
          <span className="topbar-name">
            <strong>TRAQS</strong>
          </span>
        </div>
      )}
      {/* inside a project: the way back and where one is; another project is chosen on the project list */}
      {current && (
        <div className="topbar-project">
          {/* one link for the arrow and the word, so it is plain where going back leads */}
          <Link to="/projects" className="trail-back" aria-label={t("project.back")} title={t("project.back")}>
            <span className="trail-arrow"><Icon name="chevronLeft" size={22} /></span>
            <span className="trail-step">{t("projects.title")}<TrailTip /></span>
          </Link>
          <span className="trail-step trail-here">
            <strong title={current.name}>{current.name}</strong>
            <TrailTip />
          </span>
        </div>
      )}

      <nav className="topbar-links" aria-label={t("topbar.pages")}>
        <NavLink to="/" end>{t("topbar.home")}</NavLink>
        <NavLink to="/projects">{t("topbar.workspace")}</NavLink>
      </nav>
      <div className="topbar-actions">
        <ThemePicker />
        <Notifications />
        <AccountMenu onAdmin={canAdminister ? () => setAdminOpen(true) : null} />
      </div>
      {adminOpen && <AdminPanel projectId={projectId} choices={managed} onClose={() => setAdminOpen(false)} />}
    </header>
  );
}
