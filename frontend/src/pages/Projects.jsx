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

const SEARCH_FROM = 5; // with more projects than this, they can be searched by name

// The user's projects on the start screen: open, create, rename, delete and add people.
// `stats` holds the progress numbers of each project, by id.
export default function Projects({ stats = {} }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [projects, setProjects] = useState(null);
  const [name, setName] = useState("");
  const [query, setQuery] = useState("");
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
    <>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {can(roleIn(user, null), "manage") && (
        <form onSubmit={create} className="home-add">
          <input
            aria-label={t("projects.name")}
            placeholder={t("projects.name")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <button type="submit">{t("projects.add")}</button>
        </form>
      )}
      {projects === null ? (
        <p>{t("common.loading")}</p>
      ) : projects.length === 0 ? (
        <p>{t("projects.empty")}</p>
      ) : (
        <>
        {projects.length > SEARCH_FROM && (
          <input type="search" className="home-search" aria-label={t("home.search")} placeholder={t("home.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        )}
        <ul className="home-projects">
          {projects.filter((p) => p.name.toLocaleLowerCase(lang).includes(query.trim().toLocaleLowerCase(lang))).map((p) => {
            const numbers = stats[p.id];
            const share = numbers?.requirements ? Math.round((numbers.validated / numbers.requirements) * 100) : 0;
            return (
              <li key={p.id}>
                <div className="home-row">
                  {editing?.id === p.id ? (
                    <b>{p.name}</b>
                  ) : (
                    <Link to={`/projects/${p.id}/modules`}>{p.name}</Link>
                  )}
                  {(user?.is_admin || roleIn(user, p.id)) && <span className="home-chip">{user?.is_admin ? t("role.system") : roleLabel(roleIn(user, p.id), t)}</span>}
                  {can(roleIn(user, p.id), "manage") && (
                    <div className="home-actions">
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
                  p.description && <p className="home-meta">{p.description}</p>
                )}
                {numbers && (
                  <>
                    <div className="home-bar" role="progressbar" aria-label={p.name} aria-valuenow={share} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${share}%` }} /></div>
                    <div className="home-row home-meta">
                      <span>{numbers.modules} {t("home.modules")} • {numbers.requirements} {t("home.requirements")} • %{share}</span>
                      {numbers.updated_at && <span>{t("home.updated")}: {new Date(numbers.updated_at).toLocaleDateString(lang)}</span>}
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
        </>
      )}
      {people && <ProjectPeople project={people} onClose={() => setPeople(null)} />}
      {confirmDialog}
    </>
  );
}
