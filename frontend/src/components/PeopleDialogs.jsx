import { useEffect, useState } from "react";
import { get, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { roleLabel } from "../permissions.js";
import Modal from "./Modal.jsx";
import PersonName from "./PersonName.jsx";

// The searchable, multi-select list of people. It can be narrowed to one job title, and everyone
// shown can be ticked at once.
export function PickUsers({ users, chosen, onToggle }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const [job, setJob] = useState("");
  const name = (u) => u.full_name || u.username;
  const needle = q.trim().toLocaleLowerCase();
  const jobs = [...new Set(users.map((u) => u.title).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const shown = users.filter((u) =>
    (!job || u.title === job) && `${name(u)} ${u.username} ${u.title ?? ""} ${u.email ?? ""}`.toLocaleLowerCase().includes(needle));
  const all = shown.length > 0 && shown.every((u) => chosen.includes(u.id));
  // only those whose state differs are toggled
  const toggleAll = () => shown.filter((u) => chosen.includes(u.id) === all).forEach((u) => onToggle(u.id));
  return (
    <>
      <div className="pick-filters">
        <input type="search" aria-label={t("admin.search")} placeholder={t("admin.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        {jobs.length > 0 && (
          <select aria-label={t("admin.job")} value={job} onChange={(e) => setJob(e.target.value)}>
            <option value="">{t("admin.allJobs")}</option>
            {jobs.map((j) => <option key={j} value={j}>{j}</option>)}
          </select>
        )}
      </div>
      {shown.length > 0 && (
        <label className="check pick-all"><input type="checkbox" checked={all} onChange={toggleAll} /> {t("admin.pickShown")} ({shown.length})</label>
      )}
      <div className="pick-list" role="group" aria-label={t("admin.users")}>
        {shown.length === 0 && <span className="muted">{t("admin.noCandidates")}</span>}
        {shown.map((u) => (
          <label key={u.id} className="check person">
            <input type="checkbox" checked={chosen.includes(u.id)} onChange={() => onToggle(u.id)} />
            <span className="avatar" aria-hidden="true">{name(u).slice(0, 2).toLocaleUpperCase()}</span>
            <PersonName person={u} fallback={u.username} />
          </label>
        ))}
      </div>
    </>
  );
}

function PeopleDialog({ title, onClose, onSave, canSave, failed, children }) {
  const { t } = useI18n();
  return (
    <Modal title={title} onClose={onClose}>
      <form className="form-grid" aria-label={title} onSubmit={(e) => { e.preventDefault(); onSave(); }}>
        {failed && <p role="alert" className="error">{t("common.error")}</p>}
        {children}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="submit" className="primary" disabled={!canSave}>{t("common.save")}</button>
        </div>
      </form>
    </Modal>
  );
}

const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

// Adds users to a project with one role (system administrators only: they may see all users).
export function ProjectPeople({ project, onClose }) {
  const { t } = useI18n();
  const [data, setData] = useState(null); // { users, members, roles }
  const [chosen, setChosen] = useState([]);
  const [role, setRole] = useState(null); // new members start as viewers; changed in the management panel
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all([get("/users"), get(`/projects/${project.id}/members`), get(`/projects/${project.id}/roles`).catch(() => null)])
      .then(([users, members, roles]) => {
        const active = (roles ?? [{ key: "viewer", active: true }]).filter((r) => r.active);
        const start = active.find((r) => r.key === "viewer") ?? active[0];
        setRole(start ? (start.key ? { role: start.key } : { role_id: start.id }) : null);
        setData({ users, members });
      })
      .catch(() => setFailed(true));
  }, [project.id]);
  const inProject = new Set((data?.members ?? []).map((m) => m.user_id));
  const save = async () => {
    try {
      for (const uid of chosen) await put(`/projects/${project.id}/members/${uid}`, role);
      onClose(true);
    } catch {
      setFailed(true);
    }
  };
  return (
    <PeopleDialog title={`${t("people.add")} · ${project.name}`} onClose={() => onClose(false)} onSave={save} canSave={!!chosen.length && !!role} failed={failed}>
      {data === null ? <p className="muted">{t("common.loading")}</p> : (
        <>
          {data.members.length > 0 && <p className="muted">{t("people.inProject")}: {data.members.map((m) => m.username).join(", ")}</p>}
          <PickUsers users={data.users.filter((u) => !inProject.has(u.id))} chosen={chosen} onToggle={(x) => setChosen((list) => toggle(list, x))} />
        </>
      )}
    </PeopleDialog>
  );
}

// Chooses who is responsible for a module, among the members of its project.
export function ModulePeople({ projectId, module, onClose }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [users, setUsers] = useState(null);
  const [chosen, setChosen] = useState((module.assignees ?? []).map((a) => a.id));
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all([get(`/projects/${projectId}/members`), user?.is_admin ? get("/users") : []])
      .then(([members, all]) => {
        const list = members.map((m) => ({ id: m.user_id, username: m.username, full_name: m.full_name, title: m.title }));
        const ids = new Set(list.map((u) => u.id));
        setUsers([...list, ...all.filter((u) => u.is_admin && !ids.has(u.id))]);
      })
      .catch(() => setFailed(true));
  }, [projectId, user]);
  const save = async () => {
    try {
      await put(`/modules/${module.id}/assignees`, { user_ids: chosen });
      onClose(true);
    } catch {
      setFailed(true);
    }
  };
  return (
    <PeopleDialog title={`${t("people.add")} · ${module.name}`} onClose={() => onClose(false)} onSave={save} canSave={users !== null} failed={failed}>
      <p className="muted">{t("people.moduleHint")}</p>
      {users === null ? <p className="muted">{t("common.loading")}</p>
        : <PickUsers users={users} chosen={chosen} onToggle={(x) => setChosen((list) => toggle(list, x))} />}
    </PeopleDialog>
  );
}

// Who is responsible for a module; only to look at.
export function ModuleAssignees({ module, onClose }) {
  const { t } = useI18n();
  return (
    <Modal title={`${t("people.assigned")} · ${module.name}`} closeLabel={t("common.close")} onClose={onClose}>
      <div className="assignee-list">
        {!module.assignees?.length ? <p className="muted">{t("people.noneAssigned")}</p> : (
          <ul>
            {module.assignees.map((u) => (
              <li key={u.id} className="person">
                <span className="avatar" aria-hidden="true">{(u.full_name || u.username).slice(0, 2).toLocaleUpperCase()}</span>
                <span><strong>{u.full_name || u.username}</strong>{u.title && <span className="muted"> — {u.title}</span>}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

// Who is in a project, with the role of each; only to look at (project administrators).
export function ProjectMembers({ project, onClose }) {
  const { t } = useI18n();
  const [members, setMembers] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    get(`/projects/${project.id}/members`).then(setMembers).catch(() => setFailed(true));
  }, [project.id]);
  return (
    <Modal title={`${t("people.members")} · ${project.name}`} closeLabel={t("common.close")} onClose={onClose}>
      <div className="assignee-list">
        {failed ? <p role="alert" className="error">{t("common.error")}</p>
          : members === null ? <p className="muted">{t("common.loading")}</p>
          : !members.length ? <p className="muted">{t("people.noMembers")}</p> : (
            <ul>
              {members.map((u) => (
                <li key={u.user_id} className="person">
                  <span className="avatar" aria-hidden="true">{(u.full_name || u.username).slice(0, 2).toLocaleUpperCase()}</span>
                  <span>
                    <strong>{u.full_name || u.username}</strong>{u.title && <span className="muted"> — {u.title}</span>}
                  </span>
                  <span className="member-role">{u.role_name ?? roleLabel(u.role, t)}</span>
                </li>
              ))}
            </ul>
          )}
      </div>
    </Modal>
  );
}
