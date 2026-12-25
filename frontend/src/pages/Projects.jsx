import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { del, get, patch, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import { ProjectPeople } from "../components/PeopleDialogs.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";
import { can, roleIn, roleLabel } from "../permissions.js";

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

// S2: project list with role badges.
export default function Projects() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [projects, setProjects] = useState(null);
  const [name, setName] = useState("");
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(null); // { id, name, description }
  const [confirm, confirmDialog] = useConfirm();
  const [people, setPeople] = useState(null); // the project people are being added to

  const load = () => get("/projects").then(setProjects).catch(() => setError(true));
  useEffect(() => { load(); }, []);

  // Save a change, then refresh this list and the top bar's project picker.
  const run = async (request) => {
    setError(false);
    try {
      await request();
      setEditing(null);
      window.dispatchEvent(new Event("traqs:projects-changed"));
      load();
    } catch {
      setError(true);
    }
  };

  const save = (e) => {
    e.preventDefault();
    const { id, name, description } = editing;
    run(() => patch(`/projects/${id}`, { name, description }));
  };

  const remove = async (p) => {
    if (await confirm(p.name, t("projects.confirmDelete"))) run(() => del(`/projects/${p.id}`));
  };

  const create = async (e) => {
    e.preventDefault();
    try {
      await post("/projects", { name });
      setName("");
      window.dispatchEvent(new Event("traqs:projects-changed"));
      load();
    } catch {
      setError(true);
    }
  };

  return (
    <section className="plain">
      <h1>{t("projects.title")}</h1>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {can(roleIn(user, null), "manage") && (
        <form onSubmit={create} className="inline-form">
          <input
            aria-label={t("projects.name")}
            placeholder={t("projects.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <button className="primary" type="submit">{t("projects.add")}</button>
        </form>
      )}
      {projects === null ? (
        <p>{t("common.loading")}</p>
      ) : projects.length === 0 ? (
        <p>{t("projects.empty")}</p>
      ) : (
        <ul className="cards project-cards">
          {projects.map((p) => (
            <li key={p.id} className="card">
              <div className="project-head">
                <span className="project-mark" aria-hidden="true">{p.name.charAt(0).toLocaleUpperCase()}</span>
                <span className="project-name">{p.name}</span>
                {can(roleIn(user, p.id), "manage") && (
                  <div className="project-actions">
                    {user?.is_admin && (
                      <button type="button" title={t("people.add")} aria-label={`${t("people.add")}: ${p.name}`} onClick={() => setPeople(p)}>
                        <Icon d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 7v6M16 10h6" />
                      </button>
                    )}
                    <button type="button" title={t("common.edit")} aria-label={`${t("common.edit")}: ${p.name}`}
                      onClick={() => setEditing({ id: p.id, name: p.name, description: p.description ?? "" })}>
                      <Icon d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                    </button>
                    <button type="button" title={t("common.delete")} aria-label={`${t("common.delete")}: ${p.name}`}
                      onClick={() => remove(p)}>
                      <Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
                    </button>
                  </div>
                )}
              </div>
              {editing?.id === p.id ? (
                <form className="project-edit" onSubmit={save} onKeyDown={(e) => e.key === "Escape" && setEditing(null)}>
                  <input aria-label={t("projects.name")} value={editing.name} maxLength={200} required autoFocus
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                  <input aria-label={t("projects.description")} placeholder={t("projects.description")} value={editing.description}
                    onChange={(e) => setEditing({ ...editing, description: e.target.value })} />
                  <div>
                    <button className="primary" type="submit">{t("common.save")}</button>
                    <button type="button" onClick={() => setEditing(null)}>{t("common.cancel")}</button>
                  </div>
                </form>
              ) : (
                <p>{p.description}</p>
              )}
              <div className="project-foot">
                <span className="badge">{user?.is_admin ? t("role.system") : roleLabel(roleIn(user, p.id), t)}</span>
                <Link className="project-open" to={`/projects/${p.id}/modules`} aria-label={`${t("modules.open")}: ${p.name}`}>{t("modules.open")}</Link>
              </div>
            </li>
          ))}
        </ul>
      )}
      {people && <ProjectPeople project={people} onClose={() => setPeople(null)} />}
      {confirmDialog}
    </section>
  );
}
