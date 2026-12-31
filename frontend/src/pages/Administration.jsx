import { useCallback, useEffect, useState } from "react";
import { del, get, patch, post, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Icon from "../components/Icon.jsx";
import Modal from "../components/Modal.jsx";
import More from "../components/More.jsx";
import PermissionList from "../components/PermissionList.jsx";
import PersonName from "../components/PersonName.jsx";
import { PickUsers } from "../components/PeopleDialogs.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { ACTIONS, can, ROLES, roleIn } from "../permissions.js";

// A role as one value in the screen: a built-in name, or "c:<id>" for a role of the project.
const valueOf = (m) => (m.role_id ? `c:${m.role_id}` : m.role);
const roleValue = (r) => r.key ?? `c:${r.id}`;
const DEFAULT_ROLES = ROLES.map((key) => ({ key, name: null, permissions: ACTIONS.filter((a) => can(key, a)), active: true }));
const PROFILE = ["full_name", "email", "title"];
const profileFields = (u) => Object.fromEntries(PROFILE.map((f) => [f, u?.[f] ?? ""]));
const roleBody = (value) => (value.startsWith("c:") ? { role_id: Number(value.slice(2)) } : { role: value });

// S13: users, passwords and roles per project; one section of the admin panel.
// Project administrators manage the members of their project; creating users, resetting passwords
// and adding people to a project needs a global administrator (users of other projects stay hidden).
export default function Administration({ projectId, section }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const isGlobal = !!user?.is_admin;

  const [members, setMembers] = useState(null);
  const [users, setUsers] = useState([]);
  const [message, setMessage] = useState(null); // { kind: "ok" | "error", key }
  const [dialog, setDialog] = useState(null); // { type: "create" | "member" | "edit", ...form values }
  const [confirm, confirmDialog] = useConfirm();
  const [roles, setRoles] = useState(DEFAULT_ROLES);
  const [roleFilter, setRoleFilter] = useState(""); // "" = every member
  const [q, setQ] = useState("");
  const [roleQ, setRoleQ] = useState("");
  const [picked, setPicked] = useState(null); // the member whose access is shown at the right
  const [draft, setDraft] = useState(null); // { uid, role, extra } while it differs from what is saved

  const load = useCallback(async () => {
    try {
      if (projectId) setMembers(await get(`/projects/${projectId}/members`));
      if (projectId) setRoles((await get(`/projects/${projectId}/roles`).catch(() => null)) ?? DEFAULT_ROLES);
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

  if (section !== "users" && !can(roleIn(user, projectId), "manage")) return <p role="alert" className="error">{t("common.notFound")}</p>;

  const roleOf = (value) => roles.find((r) => roleValue(r) === value);
  const labelOf = (value) => roleOf(value)?.name || (value.startsWith("c:") ? "" : t(`role.${value}`));
  const assignable = roles.filter((r) => r.active).map(roleValue);
  const memberOf = (uid) => (members ?? []).find((m) => m.user_id === uid);
  const account = (id) => users.find((u) => u.id === id); // only known to a global administrator
  const set = (patch) => setDialog((d) => ({ ...d, ...patch }));
  const open = (next) => { setMessage(null); setDialog(next); };
  const passwordErrors = { 422: "admin.passwordShort", 409: "admin.exists" };

  const edit = (uid, username) => {
    const had = { username, ...profileFields(account(uid)) };
    open({ type: "edit", uid, ...had, had, title_: username, password: "", unlock: false, locked: !!account(uid)?.locked });
  };
  const sameSet = (a, b) => [...a].sort().join() === [...b].sort().join();
  const saveAccess = async (m, next) => {
    const done = await run(async () => {
      if (next.role !== valueOf(m)) await put(`/projects/${projectId}/members/${m.user_id}`, roleBody(next.role));
      if (!sameSet(next.extra, m.extra_permissions ?? [])) {
        await put(`/projects/${projectId}/members/${m.user_id}/permissions`, { permissions: next.extra });
      }
    });
    if (done) setDraft(null);
  };

  const submit = async (e) => {
    e.preventDefault();
    const d = dialog;
    if (d.type === "edit" && d.changing && d.password !== d.repeat) return set({ mismatch: true });
    const done = await run(async () => {
      if (d.type === "create") {
        const profile = Object.fromEntries(PROFILE.filter((f) => d[f]).map((f) => [f, d[f]]));
        await post("/users", { username: d.username, password: d.password, is_admin: d.is_admin, ...profile });
      } else if (d.type === "member") {
        for (const uid of d.ids) await put(`/projects/${projectId}/members/${uid}`, roleBody(d.role));
      } else if (d.type === "role") {
        if (!d.ref) await post(`/projects/${projectId}/roles`, { name: d.name, active: d.active });
        else {
          // a built-in role keeps its translated name unless it was really renamed
          const body = { active: d.active, permissions: d.permissions, ...(d.name !== d.had && { name: d.name }) };
          await patch(`/projects/${projectId}/roles/${d.ref}`, body);
        }
      } else { // only what was changed is sent
        const changed = Object.fromEntries(Object.entries(d.had).filter(([f, v]) => d[f] !== v).map(([f]) => [f, d[f]]));
        if (Object.keys(changed).length) await patch(`/users/${d.uid}`, changed);
        if (d.password) await put(`/users/${d.uid}/password`, { password: d.password });
        else if (d.unlock) await post(`/users/${d.uid}/unlock`); // a new password unlocks too
      }
    }, dialog.type === "role" ? { 409: "admin.roleExists" } : dialog.type === "edit" && !dialog.password ? { 409: "admin.exists", 422: "admin.invalid" } : passwordErrors);
    if (done) setDialog(null);
  };

  const removeMember = async (m) => {
    if (await confirm(m.username, t("admin.confirmRemove"))) await run(() => del(`/projects/${projectId}/members/${m.user_id}`));
    window.dispatchEvent(new Event("traqs:modules-changed"));
  };
  const removeRole = async (r) => {
    if (await confirm(labelOf(roleValue(r)), t("admin.confirmDeleteRole"))) {
      setRoleFilter("");
      await run(() => del(`/projects/${projectId}/roles/${r.key ?? r.id}`));
    }
  };
  const deleteUser = async (u) => {
    if (await confirm(u.username, t("admin.confirmDelete"))) await run(() => del(`/users/${u.id}`), { 409: "admin.hasVotes" });
  };

  const rowButtons = (name, onEdit, onDelete) => (
    <div className="row-actions">
      <button type="button" aria-label={`${t("admin.actions")} ${name}`} onClick={onEdit}><Icon name="gear" />{t("admin.actions")}</button>
      {onDelete && <button type="button" className="danger" aria-label={`${t("modules.delete")} ${name}`} onClick={onDelete}><Icon name="trash" />{t("modules.delete")}</button>}
    </div>
  );
  const notice = message && (
    <p role={message.kind === "error" ? "alert" : "status"} className={message.kind === "error" ? "error" : "muted"}>{t(message.key)}</p>
  );
  const dialogTitle = dialog && (dialog.type === "create" ? t("admin.createUser") : dialog.type === "member" ? t("admin.addMember")
    : dialog.type === "role" ? t(dialog.ref ? "admin.editRole" : "admin.addRole") : <span className="actions-title"><Icon name="gear" size={22} /><span className="sr-only">{t("admin.actions")} </span>{dialog.title_}</span>);
  // everyone who does not have the chosen role yet
  const candidates = dialog?.type === "member"
    ? users.filter((u) => !memberOf(u.id) || valueOf(memberOf(u.id)) !== dialog.role)
    : [];
  const canAdd = assignable.includes(roleFilter);
  // a name and an e-mail are required, except for a system administrator
  const adminAccount = dialog?.type === "create" ? dialog.is_admin : !!account(dialog?.uid)?.is_admin;
  // "admin2", "admin3", ...: counted from the administrators there are, skipping names already taken
  const nextAdminName = () => {
    const taken = new Set(users.map((u) => u.username.toLowerCase()));
    let n = users.filter((u) => u.is_admin).length + 1;
    while (taken.has(`admin${n}`)) n++;
    return `admin${n}`;
  };
  // ticking "Admin" fills in the user name, unless one was typed by hand
  const toggleAdmin = (checked) => {
    const free = !dialog.username || dialog.username === dialog.suggested;
    const suggested = checked ? nextAdminName() : "";
    set({ is_admin: checked, ...(free && { username: suggested, suggested }) });
  };
  const profileInputs = [["full_name", "text"], ["email", "email"], ["title", "text"]].map(([f, type]) => (
    <label key={f}><span>{t(f === "title" ? "admin.job" : `admin.${f}`)}</span><input type={type} value={dialog?.[f] ?? ""} maxLength={200} required={f !== "title" && !adminAccount} onChange={(e) => set({ [f]: e.target.value })} /></label>
  ));

  const accountFields = dialog?.type === "edit" && (
    <>
      {isGlobal && (
        <>
          <label><span>{t("admin.username")}</span><input value={dialog.username} required autoComplete="off" onChange={(e) => set({ username: e.target.value })} /></label>
          {profileInputs}
        </>
      )}
      {isGlobal && (
        <section className="password-box" aria-label={t("admin.password")}>
          <div className="password-head">
            <span className="password-title"><Icon name="key" />{t("admin.password")}</span>
            <button type="button" onClick={() => set({ changing: !dialog.changing, password: "", repeat: "", mismatch: false })}>
              {dialog.changing ? t("admin.keepPassword") : t("admin.changePassword")}
            </button>
          </div>
          {dialog.changing && (
            <>
              <div className="password-fields">
                {[["password", "admin.newPassword"], ["repeat", "admin.repeatPassword"]].map(([f, label]) => (
                  <label key={f}><span>{t(label)}</span><input type={dialog.visible ? "text" : "password"} value={dialog[f] ?? ""} required minLength={8} autoComplete="new-password" onChange={(e) => set({ [f]: e.target.value, mismatch: false })} /></label>
                ))}
              </div>
              <label className="check"><input type="checkbox" checked={!!dialog.visible} onChange={(e) => set({ visible: e.target.checked })} /> {t("admin.showPassword")}</label>
              {dialog.mismatch ? <p role="alert" className="error">{t("admin.passwordMismatch")}</p> : <p className="muted">{t("admin.passwordHint")}</p>}
            </>
          )}
        </section>
      )}
      {isGlobal && dialog.locked && <label className="check"><input type="checkbox" checked={dialog.unlock} onChange={(e) => set({ unlock: e.target.checked })} /> {t("admin.unlock")}</label>}
    </>
  );

  const roleEdit = dialog?.type === "role" && !!dialog.ref;

  const matches = (...names) => names.some((n) => (n ?? "").toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  const count = (role) => (members ?? []).filter((m) => !role || valueOf(m) === role).length;
  const shownMembers = (members ?? []).filter((m) => (!roleFilter || valueOf(m) === roleFilter) && matches(m.username, m.full_name, m.title, account(m.user_id)?.full_name));
  const person = shownMembers.find((m) => m.user_id === picked) ?? shownMembers[0];
  const shown = person && (draft?.uid === person.user_id ? draft
    : { uid: person.user_id, role: valueOf(person), extra: person.extra_permissions ?? [] });
  const changed = !!person && (shown.role !== valueOf(person) || !sameSet(shown.extra, person.extra_permissions ?? []));
  const avatar = (name) => <span className="avatar" aria-hidden="true">{name.slice(0, 2).toLocaleUpperCase()}</span>;
  const search = <input type="search" className="people-search" aria-label={t("admin.search")} placeholder={t("admin.search")} value={q} onChange={(e) => setQ(e.target.value)} />;
  const add = (label, next) => (
    <button type="button" className="primary" aria-label={label} title={label} aria-haspopup="dialog" onClick={() => open(next)}><Icon name="plus" /></button>
  );

  return (
    <section>
      {!dialog && notice}

      {section === "members" && (
        <div className="access">
          <div className="access-col">
            <div className="admin-head">
              <h2>{t("admin.roles")}</h2>
              {add(t("admin.addRole"), { type: "role", name: "", active: true })}
            </div>
            <input type="search" className="people-search" aria-label={t("admin.searchRole")} placeholder={t("admin.searchRole")} value={roleQ} onChange={(e) => setRoleQ(e.target.value)} />
            <ul className="role-list" aria-label={t("admin.roles")}>
              {["", ...roles.map(roleValue).filter((r) => labelOf(r).toLocaleLowerCase().includes(roleQ.trim().toLocaleLowerCase()))].map((r) => {
                const role = r ? roleOf(r) : null;
                return (
                  <li key={r} className={roleFilter === r ? "on" : undefined}>
                    <button type="button" className="role-pick" aria-pressed={roleFilter === r} onClick={() => { setRoleFilter(r); setPicked(null); setDraft(null); }}>
                      <strong>{r ? labelOf(r) : t("admin.everyone")} {role && !role.active && <span className="badge">{t("admin.inactive")}</span>}</strong>
                      <span>{count(r)} {t("admin.people")}{role && ` · ${role.permissions.length} ${t("admin.permCount")}`}</span>
                    </button>
                    {role && (
                      <More label={`${t("admin.actions")} ${labelOf(r)}`}>
                        <button type="button" onClick={() => open({ type: "role", ref: role.key ?? role.id, name: labelOf(r), had: labelOf(r), active: role.active, permissions: role.permissions })}><Icon name="edit" size={14} /> {t("admin.editRole")}</button>
                        <button type="button" className="intake-danger" aria-label={`${t("modules.delete")} ${labelOf(r)}`} onClick={() => removeRole(role)}><Icon name="trash" size={14} /> {t("modules.delete")}</button>
                      </More>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="access-col">
            <div className="admin-head">
              <h2>{t("admin.members")}</h2>
              {isGlobal && (
                <button type="button" className="primary" aria-label={t("admin.addMember")} title={t("admin.addMember")} aria-haspopup="dialog" disabled={!canAdd}
                  onClick={() => open({ type: "member", ids: [], role: roleFilter })}><Icon name="plus" /></button>
              )}
            </div>
            {search}
            {isGlobal && !canAdd && <p className="muted">{t("admin.pickRole")}</p>}
            {members === null ? <p className="muted">{t("common.loading")}</p> : shownMembers.length === 0 ? <p className="muted">{t("admin.noMembers")}</p> : null}
            <ul className="person-list pickable" aria-label={t("admin.members")}>
              {shownMembers.map((m) => (
                <li key={m.user_id}>
                  <button type="button" className="person-pick" aria-pressed={person?.user_id === m.user_id} onClick={() => { setPicked(m.user_id); setDraft(null); }}>
                    {avatar(m.full_name || m.username)}
                    <span>
                      <PersonName person={account(m.user_id) ?? m} fallback={m.username} />
                      <small>{labelOf(valueOf(m))}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="access-col access-detail" role="region" aria-label={t("admin.detail")}>
            {!person ? <p className="muted">{t("admin.pickPerson")}</p> : (
              <form onSubmit={(e) => { e.preventDefault(); saveAccess(person, shown); }} aria-label={t("admin.detail")}>
                <div className="admin-head">
                  <h2>{person.full_name || person.username}</h2>
                  <button type="submit" className="primary" disabled={!changed}>{t("common.save")}</button>
                </div>
                <label className="access-role">
                  <span>{t("admin.role")}</span>
                  <select value={shown.role} onChange={(e) => setDraft({ ...shown, role: e.target.value })}>
                    {/* the current role stays in the list even when it was made inactive */}
                    {[...new Set([valueOf(person), ...assignable])].map((r) => <option key={r} value={r}>{labelOf(r)}</option>)}
                  </select>
                </label>
                <PermissionList legend={t("admin.ownPermissions")} hint={t("admin.ownPermissionsHint")} checked={shown.extra}
                  locked={(a) => !!roleOf(shown.role)?.active && roleOf(shown.role).permissions.includes(a)}
                  onToggle={(a) => setDraft({ ...shown, extra: shown.extra.includes(a) ? shown.extra.filter((x) => x !== a) : [...shown.extra, a] })} />
                <button type="button" className="danger access-remove" aria-label={`${t("modules.delete")} ${person.username}`} onClick={() => removeMember(person)}><Icon name="trash" size={14} /> {t("admin.remove")}</button>
              </form>
            )}
          </div>
        </div>
      )}

      {isGlobal && section === "users" && (
        <div className="access-col">
          <div className="admin-head">
            <h2>{t("admin.users")}</h2>
            {add(t("admin.newUser"), { type: "create", username: "", password: "", ...profileFields(), is_admin: false })}
          </div>
          {search}
          <ul className="person-list" aria-label={t("admin.users")}>
            {users.filter((u) => matches(u.username, u.full_name, u.email, u.title)).map((u) => (
              <li key={u.id}>
                {avatar(u.full_name || u.username)}
                <PersonName person={u} fallback={u.username}>{u.locked && <> <span className="badge red">{t("admin.locked")}</span></>}</PersonName>
                <span className="person-role"><small>{t("admin.accountType")}</small>{u.is_admin ? t("admin.globalAdmin") : t("admin.normalUser")}</span>
                {rowButtons(u.username, () => edit(u.id, u.username), u.id === user.id ? null : () => deleteUser(u))}
              </li>
            ))}
          </ul>
        </div>
      )}

      {dialog && (
        <Modal title={dialogTitle} wide={roleEdit} onClose={() => setDialog(null)}>
          <form onSubmit={submit} className={roleEdit ? "form-grid two-col large-pop" : "form-grid"} aria-label={dialogTitle}>
            {notice}
            {dialog.type === "create" && (
              <>
                <label><span>{t("admin.username")}</span><input value={dialog.username} required autoComplete="off" onChange={(e) => set({ username: e.target.value })} /></label>
                <label><span>{t("admin.password")}</span><input type="password" value={dialog.password} required autoComplete="new-password" onChange={(e) => set({ password: e.target.value })} /></label>
                {profileInputs}
                <label className="check"><input type="checkbox" checked={dialog.is_admin} onChange={(e) => toggleAdmin(e.target.checked)} /> {t("admin.isAdmin")}</label>
                {!dialog.is_admin && <p className="muted">{t("admin.profileRequired")}</p>}
              </>
            )}
            {dialog.type === "member" && (
              <>
                <PickUsers users={candidates} chosen={dialog.ids}
                  onToggle={(x) => setDialog((d) => ({ ...d, ids: d.ids.includes(x) ? d.ids.filter((y) => y !== x) : [...d.ids, x] }))} />
              </>
            )}
            {dialog.type === "role" && (
              <>
                <div className={roleEdit ? "form-col" : "form-grid-flat"}>
                <label><span>{t("admin.roleName")}</span><input value={dialog.name} required maxLength={50} onChange={(e) => set({ name: e.target.value })} /></label>
                <label className="check"><input type="checkbox" role="switch" checked={dialog.active} onChange={(e) => set({ active: e.target.checked })} /><span>{t("admin.roleActive")}</span></label>
                </div>
                {dialog.ref && (
                  <PermissionList legend={t("admin.access")} checked={dialog.permissions} locked={(a) => a === "read"}
                    onToggle={(a) => set({ permissions: dialog.permissions.includes(a) ? dialog.permissions.filter((x) => x !== a) : [...dialog.permissions, a] })} />
                )}
              </>
            )}
            {dialog.type === "edit" && accountFields}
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
