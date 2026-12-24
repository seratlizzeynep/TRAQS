import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { del, get, post, put } from "../api.js";
import { inputFor, ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import { dropTarget } from "../dnd.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import Panel from "../components/Panel.jsx";
import EditObjectModal from "../components/EditObjectModal.jsx";
import Modal from "../components/Modal.jsx";
import { useColumnResize } from "../components/useColumnResize.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";
import { isPart, REQUIREMENT_LEVELS } from "../nav.js";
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
const flatten = (nodes) => nodes.flatMap((n) => [n, ...flatten(n.children)]);
const isRequirement = (o) => REQUIREMENT_LEVELS.includes(o.attributes?.level);
// The module screen shows the objects (parts); requirements and test cases have their own screens.
const partsOnly = (nodes) => nodes.flatMap((n) => (isPart(n) ? [{ ...n, children: partsOnly(n.children) }] : partsOnly(n.children)));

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

function ModuleTable({ module, tree, q, writable, definitions, types, requirements, relations, onChanged, onError }) {
  const [confirm, confirmDialog] = useConfirm();
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(new Set());
  const [form, setForm] = useState({ heading: "", text: "" });
  const hasDesignLevel = !!definitions.find((d) => d.key === "level")?.options?.values?.includes("DI");
  const shownDefs = definitions.filter((d) => d.key !== "level"); // every object here is a part
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(null); // id of the object whose requirements are being linked
  const [target, setTarget] = useState("");
  const [editing, setEditing] = useState(null); // the object being edited
  const [dragId, setDragId] = useState(null);
  const [hover, setHover] = useState(null); // { id, zone }
  const parts = useMemo(() => partsOnly(tree), [tree]);
  const numbers = useMemo(() => outlineNumbers(parts), [parts]);
  const rows = visibleRows(filterTree(parts, q), collapsed);
  // a requirement belongs to an object when the object is linked as satisfying it (or it sits under it)
  const requirementsOf = (part) => requirements.filter((r) => r.parent_id === part.id || relations[part.id]?.parents.some((p) => p.id === r.id));
  const linkedPart = flatten(tree).find((n) => n.id === linking);
  const attrCols = shownDefs.map((d) => `attr-${d.id}`);
  const cols = useColumnResize("objects", ["col.tree", "col.id", "col.text", ...attrCols, "col.reqs", "col.status", "col.flags", ...(writable ? ["actions"] : [])]);
  const head = (id, label) => <th key={id} {...cols.th(id, label)}>{label}{cols.handle(id, label)}</th>;

  const toggle = (id) => {
    const next = new Set(collapsed);
    next.has(id) ? next.delete(id) : next.add(id);
    setCollapsed(next);
  };
  const openAdd = () => {
    setForm({ heading: "", text: "" });
    setAdding(true);
  };
  const add = async (e) => {
    e.preventDefault();
    const body = { ...form, ...(hasDesignLevel && { attributes: { level: "DI" } }) };
    setAdding(false);
    await post(`/modules/${module.id}/objects`, body).catch(onError);
    onChanged();
  };
  const toRoot = (id) => post(`/objects/${id}/move`, { parent_id: null, position: null });
  const link = async (e) => {
    e.preventDefault();
    const part = linkedPart;
    try {
      // the link rules need to know that the source is a part
      if (!part.attributes?.level && hasDesignLevel) await put(`/objects/${part.id}/attributes`, { level: "DI" });
      await post(`/objects/${part.id}/links`, { target_id: Number(target), type: "Satisfies" });
    } catch (err) {
      onError(err);
    }
    setTarget("");
    onChanged();
  };
  const unlink = async (req) => {
    try {
      const links = (await get(`/objects/${linkedPart.id}/links`)) ?? [];
      const found = links.find((l) => l.type === "Satisfies" && l.source_id === linkedPart.id && l.target_id === req.id);
      if (found) await del(`/links/${found.id}`);
      if (req.parent_id === linkedPart.id) await toRoot(req.id);
    } catch (err) {
      onError(err);
    }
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
  const remove = async (node) => {
    if (!(await confirm(`${node.display_id} ${node.heading}`, t("modules.confirmDelete")))) return;
    try {
      // deleting an object deletes what is under it; requirements and test cases are moved out first
      for (const n of flatten([flatten(tree).find((x) => x.id === node.id)])) if (!isPart(n)) await toRoot(n.id);
      await del(`/objects/${node.id}`);
    } catch (err) {
      onError(err);
    }
    onChanged();
  };
  const unavailable = { "aria-disabled": true, title: t("common.unavailable"), onClick: (e) => e.preventDefault() };

  return (
    <Panel id={`module-${module.id}`} className="module"
      title={<span className="module-title"><Icon name="module" size={20} />{module.name}</span>}
      badge={<span className="badge">{countAll(parts)} {t("modules.objects")}</span>}>
      <div className="toolbar">
        {writable && (
          <button type="button" className="primary" aria-haspopup="dialog" aria-label={t("modules.addObjectBtn")} onClick={openAdd}><Icon name="plus" />{t("modules.addObjectBtn").replace("+ ", "")}</button>
        )}
        <button type="button" {...unavailable}><Icon name="filter" />{t("modules.filter")} ▾</button>
        <button type="button" {...unavailable}><Icon name="columns" />{t("modules.columns")} ▾</button>
      </div>
      <div className="table-wrap">
        <table className="grid module-table" {...cols.table}>
          {cols.colgroup}
          <thead>
            <tr>
              {["col.tree", "col.id", "col.text"].map((k) => head(k, t(k)))}
              {shownDefs.map((d) => head(`attr-${d.id}`, attrName(d, t)))}
              {head("col.reqs", t("col.reqs"))}
              {["col.status", "col.flags"].map((k) => head(k, t(k)))}
              {writable && <th {...cols.th("actions", t("admin.actions"))}><span className="sr-only">{t("admin.actions")}</span></th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr className="empty-row"><td colSpan={(writable ? 7 : 6) + shownDefs.length}>{t("modules.noObjects")}</td></tr>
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
                    <span className="node-icon"><Icon name="module" /></span>
                    <span className="num">{numbers.get(node.id)}</span>
                    <span>{node.heading}</span>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}><Link to={`/projects/${module.project_id}/objects/${node.id}`}>{node.display_id}</Link></td>
                  <td>{node.text}</td>
                  {shownDefs.map((d) => <td key={d.id}><span className={chipOf(d, node.attributes?.[d.key])}><ValueDisplay def={d} types={types} value={node.attributes?.[d.key]} /></span></td>)}
                  <td>
                    <span className="req-list">
                      {requirementsOf(node).map((r) => <Link key={r.id} className="badge purple" to={`/projects/${module.project_id}/objects/${r.id}`} title={r.heading}>{r.display_id}</Link>)}
                      {writable && (
                        <button type="button" className="add-req" aria-haspopup="dialog" aria-label={`${t("modules.linkReq")}: ${node.display_id}`} onClick={() => { setTarget(""); setLinking(node.id); }}><Icon name="plus" size={12} />{t("modules.link")}</button>
                      )}
                    </span>
                  </td>
                  <td><StatusBadge obj={node} /></td>
                  <td className="muted">—</td>
                  {writable && (
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button type="button" aria-label={`${t("common.edit")} ${node.display_id}`} title={t("common.edit")} onClick={() => setEditing(node)}><Icon name="edit" /></button>{" "}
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
            <label><span>{t("modules.objectHeading")}</span><input value={form.heading} required onChange={(e) => setForm({ ...form, heading: e.target.value })} /></label>
            <label><span>{t("modules.objectText")}</span><textarea rows={4} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></label>
            <div className="modal-actions">
              <button type="button" onClick={() => setAdding(false)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("modules.addObject")}</button>
            </div>
          </form>
        </Modal>
      )}
      {linkedPart && (
        <Modal title={`${t("items.requirements")} · ${linkedPart.heading}`} onClose={() => setLinking(null)}>
          <form onSubmit={link} className="form-grid">
            {requirementsOf(linkedPart).map((r) => (
              <div key={r.id} className="linked-req">
                <span><code>{r.display_id}</code> {r.heading}</span>
                <button type="button" className="danger" aria-label={`${t("modules.unlink")} ${r.display_id}`} onClick={() => unlink(r)}>{t("modules.unlink")}</button>
              </div>
            ))}
            {requirements.length === 0 && <p className="muted">{t("modules.noReqs")}</p>}
            <label>
              <span>{t("modules.existingReq")}</span>
              <select value={target} required onChange={(e) => setTarget(e.target.value)}>
                <option value="">{t("modules.choose")}</option>
                {requirements.filter((r) => !requirementsOf(linkedPart).includes(r)).map((r) => <option key={r.id} value={r.id}>{r.display_id} {r.heading}</option>)}
              </select>
            </label>
            <div className="modal-actions">
              <button type="button" onClick={() => setLinking(null)}>{t("trace.close")}</button>
              <button className="primary" type="submit">{t("modules.link")}</button>
            </div>
          </form>
        </Modal>
      )}
      {editing && (
        <EditObjectModal node={editing} definitions={shownDefs} types={types} onError={onError}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
      )}
      {confirmDialog}
    </Panel>
  );
}

// S3: the modules of a project as cards; an opened module shows its ordered object tree.
export default function ModuleTree() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { projectId, moduleId } = useParams();
  const [params] = useSearchParams();
  const q = params.get("q") ?? "";
  const writable = can(roleIn(user, projectId), "write");

  const { types, definitions } = useAttributes(projectId);
  const [modules, setModules] = useState(null);
  const [trees, setTrees] = useState({});
  const [relations, setRelations] = useState({});
  const [moduleName, setModuleName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(false);
  const fail = useCallback(() => setError(true), []);

  const load = useCallback(async () => {
    try {
      const mods = await get(`/projects/${projectId}/modules`);
      setModules(mods);
      const [entries, rel] = await Promise.all([
        Promise.all(mods.map(async (m) => [m.id, await get(`/modules/${m.id}/objects`)])),
        get(`/projects/${projectId}/relations`).catch(() => ({})), // the tree is shown without them too
      ]);
      setTrees(Object.fromEntries(entries));
      setRelations(rel ?? {});
    } catch {
      setError(true);
    }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const addModule = async (e) => {
    e.preventDefault();
    setAdding(false);
    await post(`/projects/${projectId}/modules`, { name: moduleName }).catch(fail);
    setModuleName("");
    load();
  };

  const opened = modules?.find((m) => String(m.id) === moduleId);
  // a search from the top bar looks into every module
  const shown = moduleId ? (opened ? [opened] : []) : q ? modules ?? [] : null;
  const requirements = Object.values(trees).flatMap(flatten).filter(isRequirement);

  return (
    <section>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {moduleId && <Link to={`/projects/${projectId}/modules`} className="back-link">← {t("nav.modules")}</Link>}
      <h1 className="screen-title">{t("modules.title")}</h1>
      {writable && !moduleId && (
        <div className="toolbar">
          <button type="button" className="primary" aria-haspopup="dialog" onClick={() => setAdding(true)}><Icon name="plus" />{t("modules.add")}</button>
        </div>
      )}
      {modules === null ? (
        error ? null : <p>{t("common.loading")}</p>
      ) : moduleId && !opened ? (
        <p role="alert" className="error">{t("common.notFound")}</p>
      ) : modules.length === 0 ? (
        <p>{t("modules.empty")}</p>
      ) : shown ? (
        shown.map((m) => (
          <ModuleTable key={m.id} module={{ ...m, project_id: projectId }} tree={trees[m.id] ?? []} q={q} writable={writable}
            definitions={definitions} types={types} requirements={requirements} relations={relations} onChanged={load} onError={fail} />
        ))
      ) : (
        <ul className="cards project-cards module-cards">
          {modules.map((m) => (
            <li key={m.id} className="card">
              <div className="project-head">
                <span className="project-mark" aria-hidden="true"><Icon name="module" size={24} /></span>
                <Link className="project-name" to={`/projects/${projectId}/modules/${m.id}`}>{m.name}</Link>
              </div>
              <p>{countAll(partsOnly(trees[m.id] ?? []))} {t("modules.objects")}</p>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <Modal title={t("modules.add")} onClose={() => setAdding(false)}>
          <form onSubmit={addModule} className="form-grid">
            <label><span>{t("modules.name")}</span><input value={moduleName} onChange={(e) => setModuleName(e.target.value)} required /></label>
            <div className="modal-actions">
              <button type="button" onClick={() => setAdding(false)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
