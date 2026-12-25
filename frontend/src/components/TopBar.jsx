import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import AccountMenu from "./AccountMenu.jsx";
import AdminPanel, { adminSections } from "./AdminPanel.jsx";
import LanguageSwitch from "./LanguageSwitch.jsx";
import Notifications from "./Notifications.jsx";

export default function TopBar({ projects: given }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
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
  const canAdminister = adminSections(user, projectId).length > 0;
  return (
    <header className="topbar" role="banner">
      <Link to="/projects" className="brand" aria-label={t("app.name")}><img src="/brand.jpg" alt="" aria-hidden="true" draggable="false" /><b aria-hidden="true">TRAQS</b></Link>
      <span className="topbar-area">{t("nav.workspace")}</span>

      <label className="project-switch pill">
        <span aria-hidden="true">{t("topbar.projectLabel")}</span>
        <select
          aria-label={t("topbar.project")}
          value={projectId ?? ""}
          onChange={(e) => e.target.value && navigate(`/projects/${e.target.value}/modules`)}
        >
          <option value="">{t("topbar.selectProject")}</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>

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
