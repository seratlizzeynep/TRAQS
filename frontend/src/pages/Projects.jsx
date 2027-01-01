import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { del, get, patch, post } from "../api.js";
import ribbon from "../assets/home-ribbon.webp";
import { useAuth } from "../auth.jsx";
import SharedIcon from "../components/Icon.jsx";
import { ProjectMembers, ProjectPeople } from "../components/PeopleDialogs.jsx";
import ProjectDialog from "../components/ProjectDialog.jsx";
import { ProjectMark } from "../components/projectLook.jsx";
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
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState(null); // the project being changed, or {} for a new one
  const [confirm, confirmDialog] = useConfirm();
  const [people, setPeople] = useState(null); // the project people are being added to

  const [viewing, setViewing] = useState(null); // the project whose people are being looked at

  const [find, setFind] = useState("");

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

  const save = async (form) => {
    if (!editing.id) return run(() => post("/projects", form));
    if (await confirm(form.name, t("projects.confirmSave"), t("common.save"))) run(() => patch(`/projects/${editing.id}`, form));
  };

  const remove = async (p) => {
    if (await confirm(p.name, t("projects.confirmDelete"))) run(() => del(`/projects/${p.id}`));
  };

  const needle = find.trim().toLocaleLowerCase();
  const shown = (projects ?? []).filter((p) => `${p.name} ${p.description ?? ""}`.toLocaleLowerCase().includes(needle));

  return (
    <section className="plain projects-page">
      <div className="ws-head">
        <img className="ws-ribbon" src={ribbon} alt="" draggable="false" />
        <h1>{t("projects.title")}</h1>
        <i className="ws-rule" aria-hidden="true" />
        <div className="toolbar modules-toolbar projects-tools">
          <label className="module-search">
            <SharedIcon name="search" />
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("projects.search")} aria-label={t("projects.search")} />
          </label>
          {can(roleIn(user, null), "manage") && (
            <button type="button" className="primary framed add-button" aria-haspopup="dialog" onClick={() => setEditing({})}>
              <SharedIcon name="plus" />{t("projects.create")}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {projects === null ? (
        <p>{t("common.loading")}</p>
      ) : projects.length === 0 ? (
        <p>{t("projects.empty")}</p>
      ) : shown.length === 0 ? (
        <p className="muted">{t("projects.noMatch")}</p>
      ) : (
        <ul className="project-tiles">
          {shown.map((p) => (
            <li key={p.id} className="project-tile">
              <span className="tile-block">{p.icon ? <ProjectMark icon={p.icon} color={p.color} /> : <SharedIcon name="folder" size={34} />}</span>
              <div className="project-body">
                {!user?.is_admin && <span className="project-role">{roleLabel(roleIn(user, p.id), t)}</span>}
                <span className="tile-kicker">{t("topbar.project")}</span>
                <span className="project-name">{p.name}</span>
                {p.description && <p>{p.description}</p>}
              <div className="project-foot">
                {can(roleIn(user, p.id), "manage") && (
                  <div className="project-actions">
                    {user?.is_admin && (
                      <button type="button" title={t("people.add")} aria-label={`${t("people.add")}: ${p.name}`} onClick={() => setPeople(p)}>
                        <Icon d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 7v6M16 10h6" />
                      </button>
                    )}
                    <button type="button" aria-haspopup="dialog" title={t("people.members")} aria-label={`${t("people.members")}: ${p.name}`} onClick={() => setViewing(p)}>
                      <SharedIcon name="users" size={18} />
                    </button>
                    <button type="button" title={t("common.edit")} aria-label={`${t("common.edit")}: ${p.name}`}
                      onClick={() => setEditing(p)}>
                      <SharedIcon name="edit" size={18} />
                    </button>
                    <button type="button" className="danger" title={t("common.delete")} aria-label={`${t("common.delete")}: ${p.name}`}
                      onClick={() => remove(p)}>
                      <Icon d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
                    </button>
                  </div>
                )}
                <Link className="project-open" to={`/projects/${p.id}/modules`} aria-label={`${t("modules.open")}: ${p.name}`}><SharedIcon name="chevronRight" size={22} /></Link>
              </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && <ProjectDialog project={editing.id ? editing : null} onSave={save} onClose={() => setEditing(null)} />}
      {viewing && <ProjectMembers project={viewing} onClose={() => setViewing(null)} />}
      {people && <ProjectPeople project={people} onClose={() => setPeople(null)} />}
      {confirmDialog}
    </section>
  );
}
