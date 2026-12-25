import { useEffect, useState } from "react";
import { Link, Outlet, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import LeftNav from "../components/LeftNav.jsx";
import { useI18n } from "../i18n.jsx";
import { roleIn } from "../permissions.js";

// Per-project area: left navigation + the selected screen.
export default function ProjectLayout() {
  const { projectId } = useParams();
  const { user } = useAuth();
  const { t } = useI18n();
  const [state, setState] = useState("loading"); // loading | ok | missing
  const [name, setName] = useState("");

  // An address can point to a project that was deleted or never existed (e.g. an old bookmark).
  useEffect(() => {
    let current = true;
    setState("loading");
    get(`/projects/${projectId}`)
      .then((p) => { if (current) { setName(p?.name ?? ""); setState("ok"); } })
      .catch(() => current && setState("missing"));
    return () => { current = false; };
  }, [projectId]);

  if (!roleIn(user, projectId) || state === "missing") {
    return (
      <div className="plain">
        <p role="alert" className="error">{t("project.notFound")}</p>
        <Link to="/projects">{t("project.back")}</Link>
      </div>
    );
  }
  return (
    <div className="project-area">
      <LeftNav projectId={projectId} />
      <div className="project-column">
        {/* the way back and where one is; another project is chosen on the project list */}
        <div className="project-strip">
          <Link to="/projects" className="back-projects"><Icon name="chevronLeft" size={14} />{t("project.back")}</Link>
          {name && <><span aria-hidden="true">/</span><strong>{name}</strong></>}
        </div>
        <div className="content">{state === "ok" ? <Outlet /> : <p>{t("common.loading")}</p>}</div>
      </div>
    </div>
  );
}
