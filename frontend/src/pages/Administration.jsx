import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { del, get, post, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Icon from "../components/Icon.jsx";
import Modal from "../components/Modal.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { can, roleIn } from "../permissions.js";

const ROLES = ["admin", "author", "reviewer", "viewer"];

// S13: users, passwords and roles per project.
// Project administrators manage the members of their project; creating users, resetting passwords
// and adding people to a project needs a global administrator (users of other projects stay hidden).
export default function Administration({ projectId: given, embedded = false }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const projectId = useParams().projectId ?? given; // no project: users only
  const isGlobal = !!user?.is_admin;

  const [members, setMembers] = useState(null);
  const [users, setUsers] = useState([]);
  const [message, setMessage] = useState(null); // { kind: "ok" | "error", key }
  const [dialog, setDialog] = useState(null); // { type: "create" | "member" | "edit", ...form values }
  const [confirm, confirmDialog] = useConfirm();

  const load = useCallback(async () => {
    try {
      if (projectId) setMembers(await get(`/projects/${projectId}/members`));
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

  const memberIds = new Set((members ?? []).map((m) => m.user_id));
  const candidates = users.filter((u) => !memberIds.has(u.id) && !u.is_admin);
  const account = (id) => users.find((u) => u.id === id); // only known to a global administrator
  const set = (patch) => setDialog((d) => ({ ...d, ...patch }));
  const open = (next) => { setMessage(null); setDialog(next); };
  const passwordErrors = { 422: "admin.passwordShort", 409: "admin.exists" };

  const edit = (uid, username, role) => open({ type: "edit", uid, username, role, was: role, password: "", unlock: false, locked: !!account(uid)?.locked });

  const submit = async (e) => {
    e.preventDefault();
    const d = dialog;
    const done = await run(async () => {
      if (d.type === "create") {
        const created = await post("/users", { username: d.username, password: d.password, is_admin: d.is_admin });
        if (d.role && !d.is_admin) await put(`/projects/${projectId}/members/${created.id}`, { role: d.role });
      } else if (d.type === "member") {
        await put(`/projects/${projectId}/members/${d.uid}`, { role: d.role });
      } else { // only what was changed is sent
        if (d.role !== d.was) await put(`/projects/${projectId}/members/${d.uid}`, { role: d.role });
        if (d.password) await put(`/users/${d.uid}/password`, { password: d.password });
        else if (d.unlock) await post(`/users/${d.uid}/unlock`); // a new password unlocks too
      }
    }, passwordErrors);
    if (done) setDialog(null);
  };

  const removeMember = async (m) => {
    if (await confirm(m.username, t("admin.confirmRemove"))) await run(() => del(`/projects/${projectId}/members/${m.user_id}`));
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
        {ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}`)}</option>)}
      </select>
    </label>
  );
  const dialogTitle = dialog && (dialog.type === "create" ? t("admin.createUser") : dialog.type === "member" ? t("admin.addMember") : `${t("admin.actions")} · ${dialog.username}`);

  return (
    <section>
      {!embedded && <h1 className="screen-title">{t("admin.title")}</h1>}
      {!dialog && notice}

      {projectId && (
        <>
          <div className="admin-head">
            <h2>{t("admin.members")}</h2>
            {isGlobal && <button type="button" className="primary" onClick={() => open({ type: "member", uid: "", role: "viewer" })}><Icon name="plus" />{t("admin.addMember")}</button>}
          </div>
          <div className="table-wrap">
            <table className="grid" aria-label={t("admin.members")}>
              <thead><tr><th scope="col">{t("admin.username")}</th><th scope="col">{t("admin.role")}</th><th scope="col">{t("admin.actions")}</th></tr></thead>
              <tbody>
                {members === null ? (
                  <tr className="empty-row"><td colSpan={3}>{t("common.loading")}</td></tr>
                ) : members.length === 0 ? (
                  <tr className="empty-row"><td colSpan={3}>{t("admin.noMembers")}</td></tr>
                ) : members.map((m) => (
                  <tr key={m.user_id}>
                    <td>{m.username}</td>
                    <td>{t(`role.${m.role}`)}</td>
                    <td>{rowButtons(m.username, () => edit(m.user_id, m.username, m.role), () => removeMember(m))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {isGlobal && (
        <>
          <div className="admin-head">
            <h2>{t("admin.users")}</h2>
            <button type="button" className="primary" onClick={() => open({ type: "create", username: "", password: "", is_admin: false, role: "" })}><Icon name="plus" />{t("admin.newUser")}</button>
          </div>
          <div className="table-wrap">
            <table className="grid" aria-label={t("admin.users")}>
              <thead><tr><th scope="col">{t("admin.username")}</th><th scope="col">{t("admin.isAdmin")}</th><th scope="col">{t("admin.actions")}</th></tr></thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>{u.username} {u.locked && <span className="badge red">{t("admin.locked")}</span>}</td>
                    <td>{u.is_admin ? <span className="badge purple">{t("admin.globalAdmin")}</span> : <span className="muted">—</span>}</td>
                    <td>{rowButtons(u.username, () => edit(u.id, u.username, undefined), u.id === user.id ? null : () => deleteUser(u))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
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
                  <span>{t("admin.username")}</span>
                  <select value={dialog.uid} required onChange={(e) => set({ uid: e.target.value })}>
                    <option value="">{t("admin.selectUser")}</option>
                    {candidates.map((u) => <option key={u.id} value={u.id}>{u.username}</option>)}
                  </select>
                </label>
                {roleSelect(t("admin.role"))}
              </>
            )}
            {dialog.type === "edit" && (
              <>
                {dialog.was && roleSelect(t("admin.role"))}
                {isGlobal && <label><span>{t("admin.newPassword")}</span><input type="password" value={dialog.password} autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} /></label>}
                {isGlobal && dialog.locked && <label className="check"><input type="checkbox" checked={dialog.unlock} onChange={(e) => set({ unlock: e.target.checked })} /> {t("admin.unlock")}</label>}
              </>
            )}
            <div className="modal-actions">
              <button type="button" onClick={() => setDialog(null)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
    </section>
  );
}
