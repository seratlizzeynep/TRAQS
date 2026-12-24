import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { del, get, patch, post, put } from "../api.js";
import { inputFor, ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import { dropTarget } from "../dnd.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import Panel from "../components/Panel.jsx";
import Modal from "../components/Modal.jsx";
import { useColumnResize } from "../components/useColumnResize.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";
import { can, roleIn } from "../permissions.js";
import { StatusBadge } from "../validation.jsx";

// Keeps a node if it or any descendant matches the search text.
export function filterTree(nodes, q) {
  if (!q) return nodes;
  const needle = q.toLowerCase();
  return nodes.flatMap((n) => {
    const kids = filterTree(n.children, q);
    const hit = `${n.display_id} ${n.heading} ${n.text}`.toLowerCase().includes(needle);
    return hit || kids.length ? [{ ...n, children: hit ? n.children : kids }] : [];
  });
}

// Outline numbers (1, 1.1, 1.2, 2, ...) computed on the full tree so they stay stable while filtering.
export function outlineNumbers(nodes, prefix = "", map = new Map()) {
  nodes.forEach((n, i) => {
    const num = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
    map.set(n.id, num);
    outlineNumbers(n.children, num, map);
  });
  return map;
}

// Colour slot of a choice value: its position in the attribute's list of allowed values.
const chipOf = (def, value) => {
  const i = def.options?.values?.indexOf(value) ?? -1;
  return i < 0 ? "" : `chip c${i % 5}`;
};
const countAll = (nodes) => nodes.reduce((n, x) => n + 1 + countAll(x.children), 0);

// Visible rows in display order; children of collapsed nodes are skipped.
export function visibleRows(nodes, collapsed, depth = 0, out = []) {
  for (const node of nodes) {
    out.push({ node, depth });
    if (node.children.length && !collapsed.has(node.id)) visibleRows(node.children, collapsed, depth + 1, out);
  }
  return out;
}

// Where on a row the pointer is: top quarter = before, bottom quarter = after, middle = as child.
export function zoneOf(clientY, rect) {
  if (!rect || !rect.height) return "child";
  const r = (clientY - rect.top) / rect.height;
  return r < 0.25 ? "before" : r > 0.75 ? "after" : "child";
}

function ModuleTable({ module, tree, q, writable, definitions, types, onChanged, onError }) {
  const [confirm, confirmDialog] = useConfirm();
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(new Set());
  const [adding, setAdding] = useState(false);
  const [heading, setHeading] = useState("");
  const [text, setText] = useState("");
  const [kind, setKind] = useState("requirement");
  const [reqLevel, setReqLevel] = useState("");
  // what a new object is, stored in the project's Level attribute (the link rules use it)
  const levelDef = definitions.find((d) => d.key === "level" && d.options?.values);
  const levels = levelDef?.options.values ?? [];
  const reqLevels = levels.filter((v) => v !== "DI" && v !== "TC");
  const kinds = [["requirement", reqLevels.length > 0], ["design", levels.includes("DI")], ["test", levels.includes("TC")]]
    .filter(([, offered]) => offered).map(([k]) => k);
  const chosenKind = kinds.includes(kind) ? kind : kinds[0];
  const newLevel = { requirement: reqLevel, design: "DI", test: "TC" }[chosenKind];
  const [editing, setEditing] = useState(null); // { id, heading, text }
  const [dragId, setDragId] = useState(null);
  const [hover, setHover] = useState(null); // { id, zone }
  const numbers = useMemo(() => outlineNumbers(tree), [tree]);
  const rows = visibleRows(filterTree(tree, q), collapsed);
  const attrCols = definitions.map((d) => `attr-${d.id}`);
  const cols = useColumnResize("objects", ["col.tree", "col.id", "col.text", ...attrCols, "col.status", "col.flags", ...(writable ? ["actions"] : [])]);
  const head = (id, label) => <th key={id} {...cols.th(id, label)}>{label}{cols.handle(id, label)}</th>;

  const toggle = (id) => {
    const next = new Set(collapsed);
    next.has(id) ? next.delete(id) : next.add(id);
    setCollapsed(next);
  };
  const add = async (e) => {
    e.preventDefault();
    const created = await post(`/modules/${module.id}/objects`, { heading, text }).catch(onError);
    if (created && newLevel) await put(`/objects/${created.id}/attributes`, { [levelDef.key]: newLevel }).catch(onError);
    setReqLevel("");
    setHeading("");
    setText("");
    setAdding(false);
    onChanged();
  };
  const endDrag = () => { setDragId(null); setHover(null); };
  const onDrop = async (e, targetId) => {
    e.preventDefault();
    const zone = zoneOf(e.clientY, e.currentTarget.getBoundingClientRect());
    const move = dragId === null ? null : dropTarget(tree, dragId, targetId, zone);
    const id = dragId;
    endDrag();
    if (!move) return;
    await post(`/objects/${id}/move`, move).catch(onError);
    onChanged();
  };
  const save = async (e) => {
    e.preventDefault();
    const { id, heading: h, text: tx, attrs, original } = editing;
    await patch(`/objects/${id}`, { heading: h, text: tx }).catch(onError);
    // only attributes that were changed are sent; "" clears a value
    const changed = {};
    for (const d of definitions) {
      if (attrs[d.key] !== original[d.key]) changed[d.key] = inputFor(d, types).parse(attrs[d.key]);
    }
    if (Object.keys(changed).length) await put(`/objects/${id}/attributes`, changed).catch(onError);
    setEditing(null);
    onChanged();
  };
  const startEdit = (node) => {
    const raw = Object.fromEntries(definitions.map((d) => [d.key, inputFor(d, types).initial(node.attributes?.[d.key])]));
    setEditing({ id: node.id, heading: node.heading, text: node.text, attrs: raw, original: raw });
  };
  const remove = async (node) => {
    if (!(await confirm(`${node.display_id} ${node.heading}`, t("modules.confirmDelete")))) return;
    await del(`/objects/${node.id}`).catch(onError);
    onChanged();
  };
  const unavailable = { "aria-disabled": true, title: t("common.unavailable"), onClick: (e) => e.preventDefault() };

  return (
    <Panel id={`module-${module.id}`} className="module"
      title={<span className="module-title"><Icon name="module" size={20} />{module.name}</span>}
      badge={<span className="badge">{countAll(tree)} {t("modules.objects")}</span>}>
      <div className="toolbar">
        {writable && (
          <button type="button" className="primary" aria-haspopup="dialog" aria-label={t("modules.addObjectBtn")} onClick={() => setAdding(true)}><Icon name="plus" />{t("modules.addObjectBtn").replace("+ ", "")}</button>
        )}
        <button type="button" {...unavailable}><Icon name="filter" />{t("modules.filter")} ▾</button>
        <button type="button" {...unavailable}><Icon name="columns" />{t("modules.columns")} ▾</button>
        <button type="button" {...unavailable}><Icon name="import" />{t("modules.import")}</button>
        <button type="button" {...unavailable}><Icon name="export" />{t("modules.export")}</button>
      </div>
      <div className="table-wrap">
        <table className="grid module-table" {...cols.table}>
          {cols.colgroup}
          <thead>
            <tr>
              {["col.tree", "col.id", "col.text"].map((k) => head(k, t(k)))}
              {definitions.map((d) => head(`attr-${d.id}`, attrName(d, t)))}
              {["col.status", "col.flags"].map((k) => head(k, t(k)))}
              {writable && <th {...cols.th("actions", t("admin.actions"))}><span className="sr-only">{t("admin.actions")}</span></th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr className="empty-row"><td colSpan={(writable ? 6 : 5) + definitions.length}>{t("modules.noObjects")}</td></tr>
            )}
            {rows.map(({ node, depth }) => {
              const has = node.children.length > 0;
              const open = !collapsed.has(node.id);
              return (
                <tr
                  key={node.id}
                  draggable={writable}
                  className={hover?.id === node.id ? `drop-${hover.zone}` : undefined}
                  onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(node.id)); setDragId(node.id); }}
                  onDragOver={(e) => {
                    if (dragId === null || dragId === node.id) return;
                    e.preventDefault();
                    const zone = zoneOf(e.clientY, e.currentTarget.getBoundingClientRect());
                    if (hover?.id !== node.id || hover.zone !== zone) setHover({ id: node.id, zone });
                  }}
                  onDragEnd={endDrag}
                  onDrop={(e) => onDrop(e, node.id)}
                >
                  <td className="tree" style={{ paddingLeft: `${0.6 + depth * 1.4}rem` }}>
                    {has ? (
                      <button type="button" className="twisty" aria-expanded={open}
                        aria-label={`${open ? t("modules.collapse") : t("modules.expand")} ${node.display_id}`}
                        onClick={() => toggle(node.id)}>{open ? "▾" : "▸"}</button>
                    ) : (
                      <span className="twisty" />
                    )}
                    <span className="node-icon"><Icon name={has ? "folder" : "doc"} /></span>
                    <span className="num">{numbers.get(node.id)}</span>
                    <span>{node.heading}</span>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}><Link to={`../objects/${node.id}`}>{node.display_id}</Link></td>
                  <td>{node.text}</td>
                  {definitions.map((d) => <td key={d.id}><span className={chipOf(d, node.attributes?.[d.key])}><ValueDisplay def={d} types={types} value={node.attributes?.[d.key]} /></span></td>)}
                  <td><StatusBadge obj={node} /></td>
                  <td className="muted">—</td>
                  {writable && (
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button type="button" aria-label={`${t("common.edit")} ${node.display_id}`} title={t("common.edit")} onClick={() => startEdit(node)}><Icon name="edit" /></button>{" "}
                      <button type="button" className="danger" aria-label={`${t("modules.delete")} ${node.display_id}`} title={t("modules.delete")} onClick={() => remove(node)}><Icon name="trash" /></button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {writable && adding && (
        <Modal title={t("modules.newObject")} onClose={() => setAdding(false)}>
          <form onSubmit={add} className="form-grid">
            {kinds.length > 0 && (
              <label>
                <span>{t("modules.kind")}</span>
                <select value={chosenKind} onChange={(e) => setKind(e.target.value)}>
                  {kinds.map((k) => <option key={k} value={k}>{t(`modules.kind.${k}`)}</option>)}
                </select>
              </label>
            )}
            {chosenKind === "requirement" && (
              <label>
                <span>{t("modules.reqLevel")}</span>
                <select value={reqLevel} required onChange={(e) => setReqLevel(e.target.value)}>
                  <option value="">{t("modules.choose")}</option>
                  {reqLevels.map((v) => <option key={v} value={v}>{t(`modules.level.${v}`, v)}</option>)}
                </select>
              </label>
            )}
            <label><span>{t("modules.objectHeading")}</span><input value={heading} onChange={(e) => setHeading(e.target.value)} /></label>
            <label><span>{t("modules.objectText")}</span><textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} /></label>
            <div className="modal-actions">
              <button type="button" onClick={() => setAdding(false)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("modules.addObject")}</button>
            </div>
          </form>
        </Modal>
      )}
      {editing && (
        <Modal title={t("modules.editObject")} wide onClose={() => setEditing(null)}>
          <form onSubmit={save} className="form-grid two-col">
            <div className="form-col">
            <label><span>{t("modules.objectHeading")}</span><input value={editing.heading} onChange={(e) => setEditing({ ...editing, heading: e.target.value })} /></label>
            <label><span>{t("modules.objectText")}</span><textarea rows={7} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} /></label>
            </div>
            <div className="form-col">
            {definitions.map((d) => {
              const { Editor } = inputFor(d, types);
              return (
                <label key={d.id}>
                  <span>{attrName(d, t)}</span>
                  <Editor def={d} label={attrName(d, t)} value={editing.attrs[d.key]} onChange={(raw) => setEditing({ ...editing, attrs: { ...editing.attrs, [d.key]: raw } })} />
                </label>
              );
            })}
            </div>
            <div className="modal-actions">
              <button type="button" onClick={() => setEditing(null)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
    </Panel>
  );
}

// S3: modules and their ordered object tree.
export default function ModuleTree() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { projectId } = useParams();
  const [params] = useSearchParams();
  const q = params.get("q") ?? "";
  const writable = can(roleIn(user, projectId), "write");

  const { types, definitions } = useAttributes(projectId);
  const [modules, setModules] = useState(null);
  const [trees, setTrees] = useState({});
  const [moduleName, setModuleName] = useState("");
  const [error, setError] = useState(false);
  const fail = useCallback(() => setError(true), []);

  const load = useCallback(async () => {
    try {
      const mods = await get(`/projects/${projectId}/modules`);
      setModules(mods);
      const entries = await Promise.all(mods.map(async (m) => [m.id, await get(`/modules/${m.id}/objects`)]));
      setTrees(Object.fromEntries(entries));
    } catch {
      setError(true);
    }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const addModule = async (e) => {
    e.preventDefault();
    await post(`/projects/${projectId}/modules`, { name: moduleName }).catch(fail);
    setModuleName("");
    load();
  };

  return (
    <section>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      <div className="page-head">
        <h1 className="screen-title">{t("modules.title")}</h1>
        {writable && (
          <form onSubmit={addModule} className="inline-form">
            <input aria-label={t("modules.name")} placeholder={t("modules.name")} value={moduleName} onChange={(e) => setModuleName(e.target.value)} required />
            <button className="primary" type="submit"><Icon name="plus" />{t("modules.add")}</button>
          </form>
        )}
      </div>
      {modules === null ? (
        error ? null : <p>{t("common.loading")}</p>
      ) : modules.length === 0 ? (
        <p>{t("modules.empty")}</p>
      ) : (
        modules.map((m) => (
          <ModuleTable key={m.id} module={m} tree={trees[m.id] ?? []} q={q} writable={writable} definitions={definitions} types={types} onChanged={load} onError={fail} />
        ))
      )}
    </section>
  );
}
