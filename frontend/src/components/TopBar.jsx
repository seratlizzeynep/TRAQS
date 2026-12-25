import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { NAV_ITEMS } from "../nav.js";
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

  const section = useLocation().pathname.split("/")[3];
  const page = projectId && NAV_ITEMS.find((i) => i.path === section);
  const [adminOpen, setAdminOpen] = useState(false);
  const current = projectId && projects.find((p) => String(p.id) === projectId);
  const canAdminister = adminSections(user, projectId).length > 0;
  return (
    <header className="topbar" role="banner">
      <Link to="/projects" className="brand">
        <img src="/brand.jpg" alt="" draggable="false" />
        <b>TRAQS</b>
      </Link>
      {/* inside a project: the way back and where one is; another project is chosen on the project list */}
      {current && (
        <>
          <Link to="/projects" className="back-projects"><Icon name="chevronLeft" size={14} />{t("project.back")}</Link>
          <span className="topbar-project-name">{current.name}</span>
          {page && <span className="topbar-crumbs">{t("nav.workspace")}<span aria-hidden="true">›</span><b>{t(page.labelKey)}</b></span>}
        </>
      )}
      <div className="topbar-actions">
        <LanguageSwitch />
        <Notifications />
        {canAdminister && (
          <button type="button" className="admin-button" aria-haspopup="dialog" onClick={() => setAdminOpen(true)}>{t("topbar.admin")}</button>
        )}
        <AccountMenu />
      </div>
      {adminOpen && <AdminPanel projectId={projectId} onClose={() => setAdminOpen(false)} />}
    </header>
  );
}
