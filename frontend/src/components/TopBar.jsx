import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import AccountMenu from "./AccountMenu.jsx";
import AdminPanel, { adminSections } from "./AdminPanel.jsx";
import Icon from "./Icon.jsx";
import LanguageSwitch from "./LanguageSwitch.jsx";
import Notifications from "./Notifications.jsx";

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
  const onList = useLocation().pathname === "/projects";
  const canAdminister = adminSections(user, projectId).length > 0;
  return (
    <header className="topbar" role="banner">
      {onList && (
        <div className="topbar-brand">
          <span className="emblem"><img src="/brand.jpg" alt="" draggable="false" /></span>
          <span className="topbar-name">
            <strong>TRAQS</strong>
            {/* a gold rule with a crown in the middle */}
            <span className="crown-rule" aria-hidden="true">
              <svg viewBox="0 0 24 18" width="18" height="14"><path d="M3 13 1.5 4.5 7.5 8.5 12 2l4.5 6.5 6-4L21 13zM3.5 15h17v2h-17z" fill="currentColor" /></svg>
            </span>
          </span>
        </div>
      )}
      {/* inside a project: the way back and where one is; another project is chosen on the project list */}
      {current && (
        <div className="topbar-project">
          <Link to="/projects" className="topbar-back" aria-label={t("project.back")} title={t("project.back")}><Icon name="chevronLeft" size={18} /></Link>
          <strong>{current.name}</strong>
        </div>
      )}

      <nav className="topbar-links" aria-label={t("topbar.pages")}>
        <Link to="/projects">{t("topbar.home")}</Link>
        {canAdminister && (
          <button type="button" className="admin-button" aria-haspopup="dialog" onClick={() => setAdminOpen(true)}>{t("topbar.admin")}</button>
        )}
      </nav>
      <div className="topbar-actions">
        <LanguageSwitch />
        <Notifications />
        <AccountMenu />
      </div>
      {adminOpen && <AdminPanel projectId={projectId} onClose={() => setAdminOpen(false)} />}
    </header>
  );
}
