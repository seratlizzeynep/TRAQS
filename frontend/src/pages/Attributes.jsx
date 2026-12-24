import { useState } from "react";
import { useParams } from "react-router-dom";
import { del, patch, post, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import Modal from "../components/Modal.jsx";
import { useColumnResize } from "../components/useColumnResize.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import OptionFields, { initialOptions, summarize, toOptions } from "../attributes/OptionFields.jsx";
import { attrDesc, attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import { useI18n } from "../i18n.jsx";
import { can, roleIn } from "../permissions.js";

// Attribute definition screen (SW-05 / UC2). The type list and the option form come from the server,
// so attribute types added on the server show up here without changes.
export default function Attributes({ projectId: given, embedded = false }) {
  const [confirm, confirmDialog] = useConfirm();
  const { t } = useI18n();
  const { user } = useAuth();
  const projectId = useParams().projectId ?? given;
  const { types, definitions, loading, reload } = useAttributes(projectId);
  const writable = can(roleIn(user, projectId), "write");

  const [message, setMessage] = useState(null); // { kind, text }
  const [form, setForm] = useState({ name: "", description: "", type: "", options: {} });
  const [editing, setEditing] = useState(null); // { id, name, description, options }
  const [adding, setAdding] = useState(false);

  // The reader picks which columns of the table to show; the choice is kept in this browser.
  const COLS = ["name", "key", "type", "options"];
  const [shown, setShown] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("traqs.attrCols"));
      if (Array.isArray(saved)) return COLS.filter((c) => saved.includes(c) || c === "name");
    } catch { /* storage unavailable */ }
    return COLS;
  });
  const toggleCol = (c) => {
    const next = COLS.filter((x) => x === "name" || (x === c ? !shown.includes(x) : shown.includes(x)));
    setShown(next);
    try { localStorage.setItem("traqs.attrCols", JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  const colCount = shown.length + (writable ? 1 : 0);
  const cols = useColumnResize("attributes", writable ? [...shown, "actions"] : shown);

  const type = types.find((x) => x.type === (form.type || types[0]?.type));
  const fieldsOf = (typeName) => types.find((x) => x.type === typeName)?.option_fields ?? [];
  const typeLabel = (x) => t(`attrtype.${x.type}`, x.label);

  const run = async (fn) => {
    setMessage(null);
    try {
      await fn();
      await reload();
      return true;
    } catch (e) {
      setMessage({ kind: "error", text: `${t("attr.invalid")} ${e.message}` });
      return false;
    }
  };

  const create = async (e) => {
    e.preventDefault();
    const ok = await run(() =>
      post(`/projects/${projectId}/attributes`, {
        name: form.name,
        description: form.description,
        type: type.type,
        options: toOptions(type.option_fields, form.options),
      })
    );
    if (ok) {
      setForm({ name: "", description: "", type: form.type, options: {} });
      setAdding(false);
    }
  };
  const save = async (e) => {
    e.preventDefault();
    const d = definitions.find((x) => x.id === editing.id);
    const ok = await run(() =>
      patch(`/attributes/${d.id}`, { name: editing.name, description: editing.description, options: toOptions(fieldsOf(d.type), editing.options) })
    );
    if (ok) setEditing(null);
  };
  const move = (index, delta) => {
    const ids = definitions.map((d) => d.id);
    [ids[index], ids[index + delta]] = [ids[index + delta], ids[index]];
    run(() => put(`/projects/${projectId}/attributes/order`, { ids }));
  };
  const remove = async (d) => {
    if (await confirm(d.name, t("attr.confirmDelete"))) run(() => del(`/attributes/${d.id}`));
  };

  const close = () => { setAdding(false); setEditing(null); setMessage(null); };
  const error = message && <p role="alert" className="error">{message.text}</p>;

  if (!can(roleIn(user, projectId), "read")) return null;
  return (
    <section>
      {!embedded && <h1 className="screen-title">{t("attr.title")}</h1>}
      {!adding && !editing && error}

      <div className="toolbar">
        {writable && type && <button type="button" className="primary" onClick={() => { setMessage(null); setAdding(true); }}>{t("attr.addNew")}</button>}
        {writable && <button type="button" onClick={() => run(() => post(`/projects/${projectId}/attributes/defaults`))}>{t("attr.addDefaults")}</button>}
      <details className="col-picker">
        <summary>{t("attr.columns")} ▾</summary>
        <div className="col-picker-menu" role="group" aria-label={t("attr.columns")}>
          {COLS.map((c) => (
            <label key={c}>
              <input type="checkbox" checked={shown.includes(c)} disabled={c === "name"} onChange={() => toggleCol(c)} />
              {t(`attr.${c}`)}
            </label>
          ))}
        </div>
      </details>
      </div>

      <div className="table-wrap">
        <table className="grid" {...cols.table}>
          {cols.colgroup}
          <thead>
            <tr>
              {shown.map((c) => <th key={c} {...cols.th(c, t(`attr.${c}`))}>{t(`attr.${c}`)}{cols.handle(c, t(`attr.${c}`))}</th>)}
              {writable && <th {...cols.th("actions", t("admin.actions"))}><span className="sr-only">{t("admin.actions")}</span></th>}
            </tr>
          </thead>
          <tbody>
            {definitions.length === 0 && <tr className="empty-row"><td colSpan={colCount}>{loading ? t("common.loading") : t("attr.empty")}</td></tr>}
            {definitions.map((d, i) => {
              const tp = types.find((x) => x.type === d.type);
              return (
                <tr key={d.id}>
                  {shown.includes("name") && <td><strong>{attrName(d, t)}</strong>{d.description && <div className="muted">{attrDesc(d, t)}</div>}</td>}
                  {shown.includes("key") && <td><code>{d.key}</code></td>}
                  {shown.includes("type") && <td>{tp ? typeLabel(tp) : d.type}</td>}
                  {shown.includes("options") && <td>{summarize(d, tp?.option_fields ?? [], t) || <span className="muted">—</span>}</td>}
                  {writable && (
                    <td className="actions">
                      <button key="up" type="button" disabled={i === 0} aria-label={`${t("attr.moveUp")} ${d.name}`} title={t("attr.moveUp")} onClick={() => move(i, -1)}>↑</button>
                      <button key="down" type="button" disabled={i === definitions.length - 1} aria-label={`${t("attr.moveDown")} ${d.name}`} title={t("attr.moveDown")} onClick={() => move(i, 1)}>↓</button>
                      <button key="edit" type="button" aria-label={`${t("common.edit")} ${d.name}`} title={t("common.edit")}
                        onClick={() => setEditing({ id: d.id, name: d.name, description: d.description, options: initialOptions(tp?.option_fields ?? [], d.options) })}>✎</button>
                      <button key="delete" type="button" className="danger" aria-label={`${t("modules.delete")} ${d.name}`} title={t("modules.delete")} onClick={() => remove(d)}>✕</button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {writable && editing && (
        <Modal title={t("attr.editing")} onClose={close}>
        <form onSubmit={save} className="form-grid" aria-label={t("attr.editing")}>
          {error}
          <label><span>{t("attr.name")}</span><input value={editing.name} required onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></label>
          <label><span>{t("attr.description")}</span><input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></label>
          <OptionFields fields={fieldsOf(definitions.find((d) => d.id === editing.id)?.type)} value={editing.options} onChange={(options) => setEditing({ ...editing, options })} />
          <p className="muted">{t("attr.typeFixed")}</p>
          <div className="modal-actions">
            <button type="button" onClick={close}>{t("common.cancel")}</button>
            <button className="primary" type="submit">{t("common.save")}</button>
          </div>
        </form>
        </Modal>
      )}

      {writable && adding && type && (
        <Modal title={t("attr.new")} onClose={close}>
        <form onSubmit={create} className="form-grid" aria-label={t("attr.new")}>
          {error}
          <label><span>{t("attr.name")}</span><input value={form.name} required onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label><span>{t("attr.description")}</span><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <label>
            <span>{t("attr.type")}</span>
            <select value={type.type} onChange={(e) => setForm({ ...form, type: e.target.value, options: {} })}>
              {types.map((x) => <option key={x.type} value={x.type}>{typeLabel(x)}</option>)}
            </select>
          </label>
          <OptionFields fields={type.option_fields} value={{ ...initialOptions(type.option_fields), ...form.options }} onChange={(options) => setForm({ ...form, options })} />
          <div className="modal-actions">
            <button type="button" onClick={close}>{t("common.cancel")}</button>
            <button className="primary" type="submit">{t("attr.create")}</button>
          </div>
        </form>
        </Modal>
      )}
      {confirmDialog}
    </section>
  );
}
