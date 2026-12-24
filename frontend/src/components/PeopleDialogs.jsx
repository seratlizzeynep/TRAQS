import { useEffect, useState } from "react";
import { get, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";

const BUILT_IN = ["admin", "author", "reviewer", "viewer"];

// The searchable, multi-select list of people: initials, name and job title.
export function PickUsers({ users, chosen, onToggle }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const name = (u) => u.full_name || u.username;
  const needle = q.trim().toLocaleLowerCase();
  return (
    <>
      <input type="search" aria-label={t("admin.search")} placeholder={t("admin.search")} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="pick-list" role="group" aria-label={t("admin.users")}>
        {users.length === 0 && <span className="muted">{t("admin.noCandidates")}</span>}
        {users.filter((u) => `${name(u)} ${u.username} ${u.title ?? ""}`.toLocaleLowerCase().includes(needle)).map((u) => (
          <label key={u.id} className="check person">
            <input type="checkbox" checked={chosen.includes(u.id)} onChange={() => onToggle(u.id)} />
            <span className="avatar" aria-hidden="true">{name(u).slice(0, 2).toLocaleUpperCase()}</span>
            <span><strong>{name(u)}</strong>{u.title && <span className="muted"> — {u.title}</span>}</span>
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
  const [role, setRole] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    Promise.all([get("/users"), get(`/projects/${project.id}/members`), get(`/projects/${project.id}/roles`).catch(() => null)])
      .then(([users, members, roles]) => {
        const active = (roles ?? BUILT_IN.map((key) => ({ key, active: true }))).filter((r) => r.active)
          .map((r) => ({ value: r.key ?? `c:${r.id}`, label: r.name || t(`role.${r.key}`) }));
        setData({ users, members, roles: active });
        setRole((active.find((r) => r.value === "viewer") ?? active[0])?.value ?? "");
      })
      .catch(() => setFailed(true));
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const inProject = new Set((data?.members ?? []).map((m) => m.user_id));
  const save = async () => {
    try {
      const body = role.startsWith("c:") ? { role_id: Number(role.slice(2)) } : { role };
      for (const uid of chosen) await put(`/projects/${project.id}/members/${uid}`, body);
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
          <label>
            <span>{t("admin.role")}</span>
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {data.roles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          </label>
          <PickUsers users={data.users.filter((u) => !inProject.has(u.id))} chosen={chosen} onToggle={(x) => setChosen(toggle(chosen, x))} />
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
        : <PickUsers users={users} chosen={chosen} onToggle={(x) => setChosen(toggle(chosen, x))} />}
    </PeopleDialog>
  );
}
