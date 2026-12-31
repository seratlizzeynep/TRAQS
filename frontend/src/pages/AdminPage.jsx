import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import { useI18n } from "../i18n.jsx";
import { can, roleIn } from "../permissions.js";
import Administration from "./Administration.jsx";
import Attributes from "./Attributes.jsx";

// The sections a person may open: members need the right to manage them, accounts a global
// administrator, attribute definitions the right to define them.
export const adminSections = (user, projectId) => {
  const role = roleIn(user, projectId);
  return [
    projectId && can(role, "manage") && { key: "access", icon: "key" },
    user?.is_admin && { key: "users", icon: "users" },
    projectId && can(role, "attributes") && { key: "attributes", icon: "columns" },
  ].filter(Boolean);
};

// The admin panel: first the sections as cards, then the chosen one with tabs. Which one is open
// stands in the address, so that the way back and a reload work as everywhere else.
export default function AdminPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const inProject = useParams().projectId;
  const [params, setParams] = useSearchParams();

  // outside a project, members and attributes need one to be picked
  const [projects, setProjects] = useState([]);
  useEffect(() => {
    if (!inProject) get("/projects").then((all) => setProjects((all ?? []).filter((p) => can(roleIn(user, p.id), "manage")))).catch(() => {});
  }, [inProject]);
  const picked = params.get("project") ?? (projects[0] && String(projects[0].id));
  const projectId = inProject ?? picked;

  const sections = adminSections(user, projectId);
  if (!sections.length) return <p role="alert" className="error">{t("common.notFound")}</p>;
  // with only one section there is nothing to choose: it is opened right away
  const only = sections.length === 1;
  const asked = sections.find((s) => s.key === params.get("section"))?.key;
  const open = asked ?? (only ? sections[0].key : null);
  const go = (values) => setParams((now) => {
    const next = new URLSearchParams(now);
    Object.entries(values).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
    return next;
  });

  return (
    <section className="admin-page">
      <header className="admin-banner">
        <div>
          <h1>{t("topbar.admin")}</h1>
          <p>{t("admin.lead")}</p>
        </div>
        <span className="emblem"><img src="/brand.jpg" alt="" draggable="false" /></span>
      </header>
      {!inProject && projects.length > 1 && (
        <label className="admin-project">{t("topbar.project")}
          <select value={picked ?? ""} onChange={(e) => go({ project: e.target.value })}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      {!open ? (
        <>
          <div className="admin-cards">
            {sections.map((s, i) => (
              <button key={s.key} type="button" className={i === 0 ? "admin-card hero" : "admin-card"} onClick={() => go({ section: s.key })}>
                <span className="admin-card-icon"><Icon name={s.icon} size={26} /></span>
                <span className="admin-card-text">
                  <strong>{t(`admin.section.${s.key}`)}</strong>
                  <span>{t(`admin.section.${s.key}.desc`)}</span>
                </span>
                <span className="admin-card-go" aria-hidden="true">{i === 0 ? `${t("admin.open")} →` : "→"}</span>
              </button>
            ))}
          </div>
          <p className="admin-hint">{t("admin.chooseOne")}</p>
        </>
      ) : (
        <>
          {!only && (
            <div className="admin-tabs" role="tablist" aria-label={t("topbar.admin")}>
              {sections.map((s) => (
                <button key={s.key} type="button" role="tab" aria-selected={open === s.key} onClick={() => go({ section: s.key })}>
                  <Icon name={s.icon} size={22} />
                  <span><strong>{t(`admin.section.${s.key}`)}</strong><small>{t(`admin.section.${s.key}.desc`)}</small></span>
                </button>
              ))}
            </div>
          )}
          <div role="tabpanel">
            {open === "access" && <Administration key={projectId} projectId={projectId} section="members" />}
            {open === "users" && <Administration projectId={projectId} section="users" />}
            {open === "attributes" && <Attributes key={projectId} projectId={projectId} embedded />}
          </div>
        </>
      )}
    </section>
  );
}
