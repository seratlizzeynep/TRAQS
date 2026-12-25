import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import AdminPanel, { adminSections } from "./AdminPanel.jsx";
import Icon from "./Icon.jsx";
import LanguageSwitch from "./LanguageSwitch.jsx";
import LogoutButton from "./LogoutButton.jsx";
import Notifications from "./Notifications.jsx";
import ProfileDialog from "./ProfileDialog.jsx";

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
  const [profileOpen, setProfileOpen] = useState(false);
  const canAdminister = adminSections(user, projectId).length > 0;
  return (
    <header className="topbar" role="banner">
      <Link to="/projects" className="brand" aria-label={t("app.name")}><img src="/brand.jpg" alt="" aria-hidden="true" draggable="false" /></Link>

      {projectId && <Link to="/projects" className="back-projects">← {t("project.back")}</Link>}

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

      {/* what is managed on the left of the divider, one's own things on the right */}
      <div className="topbar-actions">
        {canAdminister && (
          <>
            <button type="button" className="admin-button" aria-haspopup="dialog" onClick={() => setAdminOpen(true)}>
              <Icon name="settings" />{t("topbar.admin")}
            </button>
            <span className="topbar-divider" aria-hidden="true" />
          </>
        )}
        <LanguageSwitch />
        <Notifications />
        {/* inside a project the account is behind the left menu */}
        {!projectId && (
          <>
            <button type="button" className="logout-button" aria-haspopup="dialog" onClick={() => setProfileOpen(true)}><Icon name="gear" />{t("profile.title")}</button>
            <LogoutButton className="logout-button"><Icon name="logout" />{t("topbar.logout")}</LogoutButton>
          </>
        )}
      </div>
      {profileOpen && <ProfileDialog onClose={() => setProfileOpen(false)} />}
      {adminOpen && <AdminPanel projectId={projectId} onClose={() => setAdminOpen(false)} />}
    </header>
  );
}
