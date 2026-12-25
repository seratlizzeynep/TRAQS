import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";
import AccountMenu from "./AccountMenu.jsx";
import Icon from "./Icon.jsx";
import LanguageSwitch from "./LanguageSwitch.jsx";
import Notifications from "./Notifications.jsx";

export default function TopBar({ projects: given }) {
  const { t } = useI18n();
  const { projectId } = useParams();
  const [projects, setProjects] = useState(given ?? []);
  useEffect(() => {
    if (given) return;
    const load = () => get("/projects").then(setProjects).catch(() => setProjects([]));
    load();
    window.addEventListener("traqs:projects-changed", load);
    return () => window.removeEventListener("traqs:projects-changed", load);
  }, [given, projectId]); // reload when another project is opened, so new projects show up

  const current = projectId && projects.find((p) => String(p.id) === projectId);
  return (
    <header className="topbar" role="banner">
      {/* inside a project: the way back and where one is; another project is chosen on the project list */}
      {current && (
        <div className="topbar-project">
          <Link to="/" className="topbar-back" aria-label={t("project.back")} title={t("project.back")}><Icon name="chevronLeft" size={18} /></Link>
          <strong>{current.name}</strong>
          <span className="topbar-dot" aria-hidden="true" />
        </div>
      )}
      <div className="topbar-actions">
        <LanguageSwitch />
        <Notifications />
        <AccountMenu />
      </div>
    </header>
  );
}
