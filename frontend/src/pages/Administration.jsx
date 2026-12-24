import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { del, get, patch, post, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Icon from "../components/Icon.jsx";
import Modal from "../components/Modal.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { can, roleIn } from "../permissions.js";

const ROLES = ["admin", "author", "reviewer", "viewer"];
const ACTIONS = ["read", "write", "review", "manage"];
// A role as one value in the screen: a built-in name, or "c:<id>" for a role of the project.
const valueOf = (m) => (m.role_id ? `c:${m.role_id}` : m.role);
const roleBody = (value) => (value.startsWith("c:") ? { role_id: Number(value.slice(2)) } : { role: value });

// S13: users, passwords and roles per project.
// Project administrators manage the members of their project; creating users, resetting passwords
// and adding people to a project needs a global administrator (users of other projects stay hidden).
export default function Administration({ projectId: given, embedded = false, section }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const projectId = useParams().projectId ?? given; // no project: users only
  const isGlobal = !!user?.is_admin;

  const [members, setMembers] = useState(null);
  const [users, setUsers] = useState([]);
  const [message, setMessage] = useState(null); // { kind: "ok" | "error", key }
  const [dialog, setDialog] = useState(null); // { type: "create" | "member" | "edit", ...form values }
  const [confirm, confirmDialog] = useConfirm();
  const [customRoles, setCustomRoles] = useState([]);
  const [modules, setModules] = useState([]);
  const [roleFilter, setRoleFilter] = useState(""); // "" = every member
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    try {
      if (projectId) setMembers(await get(`/projects/${projectId}/members`));
      if (projectId) setModules((await get(`/projects/${projectId}/modules`).catch(() => [])) ?? []);
      if (projectId) setCustomRoles((await get(`/projects/${projectId}/roles`).catch(() => [])) ?? []);
      if (isGlobal) setUsers(await get("/users"));
    } catch {
      setMessage({ kind: "error", key: "common.error" });
    }
  }, [projectId, isGlobal]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn, errors = {}) => {
    setMessage(null);
    try {
      await fn();
      setMessage({ kind: "ok", key: "admin.done" });
      await load();
      return true;
    } catch (e) {
      setMessage({ kind: "error", key: errors[e.status] ?? "common.error" });
      return false;
    }
  };

  if (!can(roleIn(user, projectId), "manage")) return <p role="alert" className="error">{t("common.notFound")}</p>;

  const allRoles = [...ROLES, ...customRoles.map((r) => `c:${r.id}`)];
  const customOf = (value) => customRoles.find((r) => `c:${r.id}` === value);
  const labelOf = (value) => (value.startsWith("c:") ? customOf(value)?.name ?? "" : t(`role.${value}`));
  const permissionsOf = (value) => customOf(value)?.permissions ?? ACTIONS.filter((a) => can(value, a));
  const memberOf = (uid) => (members ?? []).find((m) => m.user_id === uid);
  const account = (id) => users.find((u) => u.id === id); // only known to a global administrator
  const set = (patch) => setDialog((d) => ({ ...d, ...patch }));
  const open = (next) => { setMessage(null); setDialog(next); };
  const passwordErrors = { 422: "admin.passwordShort", 409: "admin.exists" };

  const edit = (uid, username, role) => {
    const assigned = memberOf(uid)?.module_ids ?? [];
    open({ type: "edit", uid, username, role, was: role, moduleIds: assigned, hadModules: assigned, password: "", unlock: false, locked: !!account(uid)?.locked });
  };

  const submit = async (e) => {
    e.preventDefault();
    const d = dialog;
    const done = await run(async () => {
      if (d.type === "create") {
        const created = await post("/users", { username: d.username, password: d.password, is_admin: d.is_admin });
        if (d.role && !d.is_admin) await put(`/projects/${projectId}/members/${created.id}`, roleBody(d.role));
      } else if (d.type === "member") {
        for (const uid of d.ids) await put(`/projects/${projectId}/members/${uid}`, roleBody(d.role));
      } else if (d.type === "role") {
        const body = { name: d.name, permissions: d.permissions };
        if (d.id) await patch(`/roles/${d.id}`, body);
        else await post(`/projects/${projectId}/roles`, body);
      } else { // only what was changed is sent
        if (d.role !== d.was) await put(`/projects/${projectId}/members/${d.uid}`, roleBody(d.role));
        if (d.was && String([...d.moduleIds].sort()) !== String([...d.hadModules].sort())) {
          await put(`/projects/${projectId}/members/${d.uid}/modules`, { module_ids: d.moduleIds });
          window.dispatchEvent(new Event("traqs:modules-changed"));
        }
        if (d.password) await put(`/users/${d.uid}/password`, { password: d.password });
        else if (d.unlock) await post(`/users/${d.uid}/unlock`); // a new password unlocks too
      }
    }, dialog.type === "role" ? { 409: "admin.roleExists" } : passwordErrors);
    if (done) setDialog(null);
  };

  const removeMember = async (m) => {
    if (await confirm(m.username, t("admin.confirmRemove"))) await run(() => del(`/projects/${projectId}/members/${m.user_id}`));
  };
  const removeRole = async (r) => {
    if (await confirm(r.name, t("admin.confirmDeleteRole"))) {
      setRoleFilter("");
      await run(() => del(`/roles/${r.id}`));
    }
  };
  const deleteUser = async (u) => {
    if (await confirm(u.username, t("admin.confirmDelete"))) await run(() => del(`/users/${u.id}`), { 409: "admin.hasVotes" });
  };

  const rowButtons = (name, onEdit, onDelete) => (
    <div className="row-actions">
      <button type="button" aria-label={`${t("admin.actions")} ${name}`} onClick={onEdit}><Icon name="edit" />{t("admin.actions")}</button>
      {onDelete && <button type="button" className="danger" aria-label={`${t("modules.delete")} ${name}`} onClick={onDelete}><Icon name="trash" />{t("modules.delete")}</button>}
    </div>
  );
  const notice = message && (
    <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "error" : "muted"}>{t(message.key)}</p>
  );
  const roleSelect = (label, none) => (
    <label>
      <span>{label}</span>
      <select value={dialog.role} onChange={(e) => set({ role: e.target.value })}>
        {none && <option value="">{none}</option>}
        {allRoles.map((r) => <option key={r} value={r}>{labelOf(r)}</option>)}
      </select>
    </label>
  );
  const dialogTitle = dialog && (dialog.type === "create" ? t("admin.createUser") : dialog.type === "member" ? t("admin.addMember")
    : dialog.type === "role" ? t(dialog.id ? "admin.editRole" : "admin.addRole") : `${t("admin.actions")} · ${dialog.username}`);
  // everyone who does not have the chosen role yet (administrators of the whole system need none)
  const candidates = dialog?.type === "member"
    ? users.filter((u) => !u.is_admin && (!memberOf(u.id) || valueOf(memberOf(u.id)) !== dialog.role))
    : [];

  const matches = (name) => name.toLowerCase().includes(q.trim().toLowerCase());
  const count = (role) => (members ?? []).filter((m) => !role || valueOf(m) === role).length;
  const shownMembers = (members ?? []).filter((m) => (!roleFilter || valueOf(m) === roleFilter) && matches(m.username));
  const avatar = (name) => <span className="avatar" aria-hidden="true">{name.slice(0, 2).toLocaleUpperCase()}</span>;
  const search = <input type="search" className="people-search" aria-label={t("admin.search")} placeholder={t("admin.search")} value={q} onChange={(e) => setQ(e.target.value)} />;
  const add = (label, next) => (
    <button type="button" className="primary" aria-label={label} title={label} aria-haspopup="dialog" onClick={() => open(next)}><Icon name="plus" /></button>
  );

  return (
    <section>
      {!embedded && <h1 className="screen-title">{t("admin.title")}</h1>}
      {!dialog && notice}

      {projectId && section !== "users" && (
        <div className="access">
          <div className="access-col">
            <div className="admin-head">
              <h2>{t("admin.roles")}</h2>
              {add(t("admin.addRole"), { type: "role", name: "", permissions: ["read"] })}
            </div>
            <ul className="role-list" aria-label={t("admin.roles")}>
              {["", ...allRoles].map((r) => {
                const custom = r ? customOf(r) : null;
                return (
                  <li key={r}>
                    <button type="button" className="role-pick" aria-pressed={roleFilter === r} onClick={() => setRoleFilter(r)}>
                      <strong>{r ? labelOf(r) : t("admin.everyone")}</strong>
                      <span>{count(r)} {t("admin.people")}{r && ` · ${permissionsOf(r).map((a) => t(`perm.${a}`)).join(", ")}`}</span>
                    </button>
                    {custom && rowButtons(custom.name,
                      () => open({ type: "role", id: custom.id, name: custom.name, permissions: custom.permissions }),
                      () => removeRole(custom))}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="access-col">
            <div className="admin-head">
              <h2>{t("admin.members")}</h2>
              {isGlobal && add(t("admin.addMember"), { type: "member", ids: [], q: "", role: roleFilter || "viewer" })}
            </div>
            {search}
            {members === null ? <p className="muted">{t("common.loading")}</p> : shownMembers.length === 0 ? <p className="muted">{t("admin.noMembers")}</p> : null}
            <ul className="person-list" aria-label={t("admin.members")}>
              {shownMembers.map((m) => (
                <li key={m.user_id}>
                  {avatar(m.username)}
                  <span className="person-name"><strong>{m.username}{m.module_ids?.length > 0 && (
                    <small className="person-modules">{modules.filter((x) => m.module_ids.includes(x.id)).map((x) => x.name).join(", ")}</small>
                  )}</strong></span>
                  <span className="person-role"><small>{t("admin.role")}</small>{labelOf(valueOf(m))}</span>
                  {rowButtons(m.username, () => edit(m.user_id, m.username, valueOf(m)), () => removeMember(m))}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {isGlobal && section !== "members" && (
        <div className="access-col">
          <div className="admin-head">
            <h2>{t("admin.users")}</h2>
            {add(t("admin.newUser"), { type: "create", username: "", password: "", is_admin: false, role: "" })}
          </div>
          {search}
          <ul className="person-list" aria-label={t("admin.users")}>
            {users.filter((u) => matches(u.username)).map((u) => (
              <li key={u.id}>
                {avatar(u.username)}
                <span className="person-name"><strong>{u.username}</strong> {u.locked && <span className="badge red">{t("admin.locked")}</span>}</span>
                <span className="person-role"><small>{t("admin.accountType")}</small>{u.is_admin ? t("admin.globalAdmin") : t("admin.normalUser")}</span>
                {rowButtons(u.username, () => edit(u.id, u.username, undefined), u.id === user.id ? null : () => deleteUser(u))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dialog && (
        <Modal title={dialogTitle} onClose={() => setDialog(null)}>
          <form onSubmit={submit} className="form-grid" aria-label={dialogTitle}>
            {notice}
            {dialog.type === "create" && (
              <>
                <label><span>{t("admin.username")}</span><input value={dialog.username} required autoComplete="off" onChange={(e) => set({ username: e.target.value })} /></label>
                <label><span>{t("admin.password")}</span><input type="password" value={dialog.password} required autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} /></label>
                <label className="check"><input type="checkbox" checked={dialog.is_admin} onChange={(e) => set({ is_admin: e.target.checked })} /> {t("admin.isAdmin")}</label>
                {projectId && !dialog.is_admin && roleSelect(t("admin.projectRole"), t("admin.notMember"))}
              </>
            )}
            {dialog.type === "member" && (
              <>
                <label>
                  <span>{t("admin.role")}</span>
                  <select value={dialog.role} onChange={(e) => set({ role: e.target.value, ids: [] })}>
                    {allRoles.map((r) => <option key={r} value={r}>{labelOf(r)}</option>)}
                  </select>
                </label>
                <input type="search" aria-label={t("admin.search")} placeholder={t("admin.search")} value={dialog.q} onChange={(e) => set({ q: e.target.value })} />
                <div className="pick-list" role="group" aria-label={t("admin.users")}>
                  {candidates.length === 0 && <span className="muted">{t("admin.noCandidates")}</span>}
                  {candidates.filter((u) => u.username.toLowerCase().includes(dialog.q.trim().toLowerCase())).map((u) => (
                    <label key={u.id} className="check">
                      <input type="checkbox" checked={dialog.ids.includes(u.id)}
                        onChange={() => set({ ids: dialog.ids.includes(u.id) ? dialog.ids.filter((x) => x !== u.id) : [...dialog.ids, u.id] })} />
                      <span>{u.username}</span>
                      {memberOf(u.id) && <span className="badge">{labelOf(valueOf(memberOf(u.id)))}</span>}
                    </label>
                  ))}
                </div>
              </>
            )}
            {dialog.type === "role" && (
              <>
                <label><span>{t("admin.roleName")}</span><input value={dialog.name} required maxLength={50} onChange={(e) => set({ name: e.target.value })} /></label>
                <fieldset className="perm-list">
                  <legend>{t("admin.access")}</legend>
                  {ACTIONS.map((a) => (
                    <label key={a} className="check">
                      <input type="checkbox" checked={dialog.permissions.includes(a)} disabled={a === "read"}
                        onChange={() => set({ permissions: dialog.permissions.includes(a) ? dialog.permissions.filter((x) => x !== a) : [...dialog.permissions, a] })} />
                      <span>{t(`perm.${a}.long`)}</span>
                    </label>
                  ))}
                </fieldset>
              </>
            )}
            {dialog.type === "edit" && (
              <>
                {dialog.was && roleSelect(t("admin.role"))}
                {dialog.was && (
                  <fieldset className="perm-list">
                    <legend>{t("admin.modules")}</legend>
                    {modules.length === 0 && <span className="muted">{t("modules.empty")}</span>}
                    {modules.map((mo) => (
                      <label key={mo.id} className="check">
                        <input type="checkbox" checked={dialog.moduleIds.includes(mo.id)}
                          onChange={() => set({ moduleIds: dialog.moduleIds.includes(mo.id) ? dialog.moduleIds.filter((x) => x !== mo.id) : [...dialog.moduleIds, mo.id] })} />
                        <span>{mo.name}</span>
                      </label>
                    ))}
                  </fieldset>
                )}
                {isGlobal && <label><span>{t("admin.newPassword")}</span><input type="password" value={dialog.password} autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} /></label>}
                {isGlobal && dialog.locked && <label className="check"><input type="checkbox" checked={dialog.unlock} onChange={(e) => set({ unlock: e.target.checked })} /> {t("admin.unlock")}</label>}
              </>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setDialog(null)}>{t("common.cancel")}</button>
              <button className="primary" type="submit" disabled={dialog.type === "member" && !dialog.ids.length}>{t("common.save")}{dialog.type === "member" && dialog.ids.length ? ` (${dialog.ids.length})` : ""}</button>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
    </section>
  );
}
