import { useCallback, useEffect, useMemo, useState } from "react";
import { useChanged } from "../changed.js";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { patch, del, get, post, put } from "../api.js";
import { useAttributes } from "../attributes/useAttributes.js";
import { dropTarget } from "../dnd.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import BannerCrumb from "../components/BannerCrumb.jsx";
import OpenDetail from "../components/OpenDetail.jsx";
import { AssignApprovers } from "../components/BulkAssign.jsx";
import BulkBar from "../components/BulkBar.jsx";
import { useBulk } from "../components/useBulk.js";
import { ClearFilters, ColumnFilter, SavedViews, useFilters, valuesOf } from "../components/FilterMenu.jsx";
import { ModuleAssignees, ModulePeople } from "../components/PeopleDialogs.jsx";
import Panel from "../components/Panel.jsx";
import ModuleSummary from "../details/ModuleSummary.jsx";
import SidePanel from "../details/SidePanel.jsx";
import EditObjectModal from "../components/EditObjectModal.jsx";
import Modal from "../components/Modal.jsx";
import { useColumnResize } from "../components/useColumnResize.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";
import { isPart, REQUIREMENT_LEVELS } from "../nav.js";
import { can, roleIn } from "../permissions.js";

// Keeps a node if it or any descendant matches the search text and the chosen filters.
export function filterTree(nodes, q, passes) {
  if (!q && !passes) return nodes;
  const needle = q.toLowerCase();
  return nodes.flatMap((n) => {
    const kids = filterTree(n.children, q, passes);
    const hit = `${n.display_id} ${n.heading} ${n.text}`.toLowerCase().includes(needle) && (!passes || passes(n));
    return hit || kids.length ? [{ ...n, children: hit && !passes ? n.children : kids }] : [];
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

function ModuleTable({ module, alone, tree, q, writable, deletes, definitions, types, requirements, attached, relations, onChanged, onError }) {
  const [confirm, confirmDialog] = useConfirm();
  const Frame = alone ? "div" : Panel; // an opened module needs no box that folds
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(new Set());
  const [find, setFind] = useState("");
  const wanted = find.trim() || q; // what is typed here, or what the address already asks for
  const [form, setForm] = useState({ heading: "", text: "" });
  const hasDesignLevel = !!definitions.find((d) => d.key === "level")?.options?.values?.includes("DI");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(null); // the object being edited
  const [beside, setBeside] = useState(null); // id of the object open next to the table
  const [dragId, setDragId] = useState(null);
  const [hover, setHover] = useState(null); // { id, zone }
  const parts = useMemo(() => partsOnly(tree), [tree]);
  const numbers = useMemo(() => outlineNumbers(parts), [parts]);
  const filters = useFilters("objects");
  // a requirement belongs to an object when the object is linked as satisfying it (or it sits under it)
  const requirementsOf = (part) => requirements.filter((r) => r.parent_id === part.id || relations[part.id]?.parents.some((p) => p.id === r.id));
  // what a row shows in a column, as text: the column filters choose among these
  const textOf = (node, column) => {
    if (column === "col.tree") return node.heading;
    if (column === "col.id") return node.display_id;
    if (column === "col.text") return node.text || "—";
    if (column === "col.reqs") { const ids = requirementsOf(node).map((r) => r.display_id); return ids.length ? ids : "—"; }
    return "—";
  };
  // requirements of this module that hang on no object would otherwise be seen nowhere on this screen
  const own = flatten(tree).filter(isRequirement);
  const needle = wanted.toLocaleLowerCase();
  const loose = own.filter((r) => !attached.has(r.id) && `${r.display_id} ${r.heading} ${r.text}`.toLocaleLowerCase().includes(needle));
  const rows = visibleRows(filterTree(parts, wanted, filters.active ? (n) => filters.passes((column) => textOf(n, column)) : null), collapsed);
  const columns = [
    ["col.tree", t("col.tree")], ["col.id", t("col.id")], ["col.text", t("col.text")],
    ["col.reqs", t("col.reqs")], ["col.flags", t("col.flags")],
  ];
  const visible = columns.filter(([id]) => filters.shows(id));
  const ids = [...visible.map(([id]) => id), "actions"];
  const cols = useColumnResize("objects", ids);
  const bulk = useBulk(rows.map((r) => r.node), onChanged);
  const [assigning, setAssigning] = useState(false);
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
  // deleting an object deletes what is under it; requirements and test cases are moved out first
  const deletePart = async (node) => {
    for (const n of flatten([flatten(tree).find((x) => x.id === node.id)])) if (!isPart(n)) await toRoot(n.id);
    await del(`/objects/${node.id}`);
  };
  const remove = async (node) => {
    if (!(await confirm(`${node.display_id} ${node.heading}`, t("modules.confirmDelete")))) return;
    await deletePart(node).catch(onError);
    onChanged();
  };
  const removeChosen = async () => {
    if (!(await confirm(`${bulk.chosen.length} ${t("bulk.selected")}`, t("bulk.confirmDelete")))) return;
    await bulk.run(deletePart);
  };
  return (
    <Frame id={`module-${module.id}`} className="module" {...(alone ? {} : {
      title: <span className="module-title"><Icon name="layers" size={20} />{module.name}</span>,
      badge: <span className="badge">{countAll(parts)} {t("modules.objects")}</span>,
    })}>
      {alone && <BannerCrumb to={`/projects/${module.project_id}/modules`} back={t("nav.modules")} name={module.name} />}
      {alone && <ModuleSummary module={module} objects={flatten(parts)} requirements={own} relations={relations} />}
      <div className="toolbar">
        {writable && (
          <button type="button" className="primary add-button" aria-haspopup="dialog" aria-label={t("modules.addObjectBtn")} onClick={openAdd}><Icon name="plus" />{t("modules.addObjectBtn").replace("+ ", "")}</button>
        )}
        <label className="list-search">
          <Icon name="search" />
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("modules.searchObjects")} aria-label={t("modules.searchObjects")} />
        </label>
        <SavedViews filters={filters} columns={columns.filter(([id]) => id !== "col.tree")} />
        {filters.active && <ClearFilters filters={filters} />}
      </div>
      {bulk.refused > 0 && <p role="alert" className="error">{bulk.refused} {t("bulk.failed")}</p>}
      {bulk.chosen.length > 0 && (
        <BulkBar count={bulk.chosen.length} canWrite={writable} canDelete={deletes} busy={bulk.busy} onAssign={() => setAssigning(true)} onDelete={removeChosen} onClear={bulk.clear} />
      )}
      <div className="table-wrap">
        <table className="grid module-table" {...cols.table}>
          {cols.colgroup}
          <thead>
            <tr>
              {visible.map(([id, label]) => <th key={id} {...cols.th(id, label)}>
                {id === "col.tree" && writable && <input type="checkbox" className="tick" aria-label={t("bulk.all")} checked={bulk.all} onChange={bulk.tickAll} />}
                {label}
                {id !== "col.flags" && <ColumnFilter filters={filters} id={id} label={label} values={valuesOf(flatten(parts), (n) => textOf(n, id))} />}
                {cols.handle(id, label)}
              </th>)}
              <th {...cols.th("actions", t("admin.actions"))}><span className="sr-only">{t("admin.actions")}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr className="empty-row"><td colSpan={ids.length}>{t("modules.noObjects")}</td></tr>
            )}
            {rows.map(({ node, depth }) => {
              const has = node.children.length > 0;
              const open = !collapsed.has(node.id);
              return (
                <tr
                  key={node.id}
                  draggable={writable}
                  onClick={(e) => { if (!e.target.closest("a, button, input, select, textarea, label") && !window.getSelection()?.toString()) setBeside(node.id); }}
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
                    {writable && <input type="checkbox" className="tick" aria-label={`${t("bulk.pick")} ${node.display_id}`} checked={bulk.has(node.id)} onChange={() => bulk.tick(node.id)} />}
                    {has ? (
                      <button type="button" className="twisty" aria-expanded={open}
                        aria-label={`${open ? t("modules.collapse") : t("modules.expand")} ${node.display_id}`}
                        onClick={() => toggle(node.id)}><Icon name="chevronRight" size={20} /></button>
                    ) : (
                      <span className="twisty" />
                    )}
                    <span className="num">{numbers.get(node.id)}</span>
                    <span>{node.heading}</span>
                  </td>
                  {filters.shows("col.id") && <td className="id"><Link to={`/projects/${module.project_id}/objects/${node.id}`}>{node.display_id}</Link></td>}
                  {filters.shows("col.text") && <td>{node.text}</td>}
                  {filters.shows("col.reqs") && (
                    <td>
                      <span className="req-list">
                        {requirementsOf(node).map((r) => <Link key={r.id} className="badge purple" to={`/projects/${module.project_id}/objects/${r.id}`} title={r.heading}>{r.display_id}</Link>)}
                        {requirementsOf(node).length === 0 && <span className="muted">—</span>}
                      </span>
                    </td>
                  )}
                  {filters.shows("col.flags") && <td className="muted">—</td>}
                  <td className="actions">
                    <OpenDetail to={`/projects/${module.project_id}/objects/${node.id}`} id={node.display_id} />
                    {writable && (
                      <>
                        <button type="button" aria-label={`${t("common.edit")} ${node.display_id}`} title={t("common.edit")} onClick={() => setEditing(node)}><Icon name="edit" /></button>
                        {deletes && <button type="button" className="danger" aria-label={`${t("modules.delete")} ${node.display_id}`} title={t("modules.delete")} onClick={() => remove(node)}><Icon name="trash" /></button>}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {loose.length > 0 && (
        <section className="loose-reqs" aria-label={t("modules.loose")}>
          <h2>{t("modules.loose")} <span className="badge">{loose.length}</span></h2>
          <p className="muted">{t("modules.looseHint")}</p>
          <ul>
            {loose.map((r) => (
              <li key={r.id}>
                <span className={`badge purple level lv-${r.attributes.level}`}>{r.attributes.level}</span>
                <Link to={`/projects/${module.project_id}/objects/${r.id}`}>{r.display_id}</Link>
                <span>{r.heading}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {flatten(parts).filter((n) => n.id === beside).map((n) => <SidePanel key={n.id} projectId={module.project_id} object={n} relations={relations[n.id]} onClose={() => setBeside(null)} />)}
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
      {editing && (
        <EditObjectModal node={editing} definitions={[]} types={types} onError={onError}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
      )}
      {assigning && <AssignApprovers projectId={module.project_id} count={bulk.chosen.length} onClose={() => setAssigning(false)}
        onSave={(ids) => { setAssigning(false); bulk.assign(ids); }} />}
      {confirmDialog}
    </Frame>
  );
}

// S3: the modules of a project as cards; an opened module shows its ordered object tree.
// A module on the overview: its number and name, what is in it and who is responsible.
function ModuleCard({ module: m, requirements, tested, suspects, parts, number, to, writable, deletes, manages, onView, onAdd, onEdit, onDelete }) {
  const { t } = useI18n();
  const people = m.assignees ?? [];
  return (
    <li className="module-card covered">
      <span className="module-cover" title={t("modules.coverHint")}>
        <b>{requirements ? `${Math.round((100 * tested) / requirements)} %` : "—"}</b>
        <small>{t("details.tested")}</small>
        {suspects > 0 && <em>{suspects} {t("details.suspect")}</em>}
      </span>
      <header>
        <span className="module-no" data-word={t("modules.module")} aria-hidden="true">{String(number).padStart(2, "0")}</span>
        <strong className="module-name">{m.name}</strong>
        <span className="card-pills" aria-hidden="true"><b>{requirements} {t("home.total.requirements")}</b><b>{parts} {t("modules.objects")}</b></span>
        <span className="module-tools">
          {manages && <button type="button" aria-haspopup="dialog" title={t("people.add")} aria-label={`${t("people.add")}: ${m.name}`} onClick={onAdd}><Icon name="userPlus" /></button>}
          <button type="button" aria-haspopup="dialog" title={t("people.assigned")} aria-label={`${t("people.assigned")}: ${m.name}`} onClick={onView}><Icon name="users" /></button>
        </span>
      </header>
      <footer>
        <span className="module-people">
          {people.length === 0 && <span className="module-nobody">{t("modules.nobody")}</span>}
          {people.slice(0, 4).map((u) => <b key={u.id} title={u.full_name || u.username}>{(u.full_name || u.username).slice(0, 2).toLocaleUpperCase()}</b>)}
          {people.length > 4 && <b>+{people.length - 4}</b>}
        </span>
        <span className="module-tools">
          <Link to={to} className="module-open" aria-label={`${t("modules.open")}: ${m.name}`}>{t("modules.open")}</Link>
          {writable && <button type="button" aria-haspopup="dialog" title={t("common.edit")} aria-label={`${t("common.edit")}: ${m.name}`} onClick={onEdit}><Icon name="edit" /></button>}
          {deletes && <button type="button" className="danger" aria-haspopup="dialog" title={t("modules.delete")} aria-label={`${t("modules.delete")}: ${m.name}`} onClick={onDelete}><Icon name="trash" /></button>}
        </span>
      </footer>
    </li>
  );
}

export default function ModuleTree() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { projectId, moduleId } = useParams();
  const [params] = useSearchParams();
  const q = params.get("q") ?? "";
  const writable = can(roleIn(user, projectId), "write");
  const deletes = writable && can(roleIn(user, projectId), "delete");

  const { types, definitions } = useAttributes(projectId);
  const [modules, setModules] = useState(null);
  const [trees, setTrees] = useState({});
  const [relations, setRelations] = useState({});
  const [moduleName, setModuleName] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(false);
  const [peopleFor, setPeopleFor] = useState(null); // a module
  const [viewing, setViewing] = useState(null); // the module whose people are looked at
  const [find, setFind] = useState(""); // narrows the module cards by name
  const [renaming, setRenaming] = useState(null); // { id, name } of the module being edited
  const [confirm, confirmDialog] = useConfirm();
  const manages = can(roleIn(user, projectId), "manage");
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
  useChanged(load);
  // the management panel is a pop-up over this page: show new assignments as soon as they are saved
  useEffect(() => {
    window.addEventListener("traqs:modules-changed", load);
    return () => window.removeEventListener("traqs:modules-changed", load);
  }, [load]);

  const addModule = async (e) => {
    e.preventDefault();
    setAdding(false);
    await post(`/projects/${projectId}/modules`, { name: moduleName }).catch(fail);
    setModuleName("");
    load();
  };

  const saveModule = async (e) => {
    e.preventDefault();
    const { id, name } = renaming;
    if (!(await confirm(name, t("modules.confirmSave"), t("common.save")))) return;
    setRenaming(null);
    await patch(`/modules/${id}`, { name }).catch(fail);
    load();
  };
  const removeModule = async (m) => {
    if (!(await confirm(m.name, t("modules.confirmDeleteModule")))) return;
    await del(`/modules/${m.id}`).catch(fail);
    load();
  };

  const opened = modules?.find((m) => String(m.id) === moduleId);
  // a search from the top bar looks into every module
  const shown = moduleId ? (opened ? [opened] : []) : q ? modules ?? [] : null;
  // the number on a card stays the module's place in the whole list
  const wanted = find.trim().toLocaleLowerCase();
  const cards = (modules ?? []).map((m, i) => [m, i + 1]).filter(([m]) => m.name.toLocaleLowerCase().includes(wanted));
  const entries = Object.values(trees).flatMap(flatten);
  const requirements = entries.filter(isRequirement);
  // requirements that sit under an object, or are linked as satisfied by one, in any module
  const attached = new Set(entries.filter(isPart).flatMap((p) => [
    ...(relations[p.id]?.parents ?? []).map((n) => n.id),
    ...requirements.filter((r) => r.parent_id === p.id).map((r) => r.id),
  ]));
  const factsOf = (m) => {
    const own = flatten(trees[m.id] ?? []).filter(isRequirement);
    const suspect = (o) => [...(relations[o.id]?.parents ?? []), ...(relations[o.id]?.children ?? [])].some((n) => n.suspect);
    return { requirements: own.length, tested: own.filter((r) => relations[r.id]?.tests > 0).length, suspects: own.filter(suspect).length };
  };

  return (
    <section>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {moduleId && !opened && <Link to={`/projects/${projectId}/modules`} className="back-link">← {t("nav.modules")}</Link>}
      {!opened && (
        <div className="page-head">
          <h1 className="screen-title on-banner">{t("modules.title")}</h1>
        </div>
      )}
      {!moduleId && (
        <div className="toolbar modules-toolbar">
          {writable && <button type="button" className="primary framed add-button" aria-haspopup="dialog" onClick={() => setAdding(true)}><Icon name="plus" />{t("modules.add")}</button>}
          <label className="module-search">
            <Icon name="search" />
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("modules.search")} aria-label={t("modules.search")} />
          </label>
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
          <ModuleTable key={m.id} alone={!!opened} module={{ ...m, project_id: projectId }} tree={trees[m.id] ?? []} q={q} writable={writable} deletes={deletes}
            definitions={definitions} types={types} requirements={requirements} attached={attached} relations={relations} onChanged={load} onError={fail} />
        ))
      ) : cards.length === 0 ? (
        <p>{t("modules.noMatch")}</p>
      ) : (
        <ul className="module-cards">
          {cards.map(([m, number]) => (
            <ModuleCard key={m.id} module={m} number={number} {...factsOf(m)} parts={countAll(partsOnly(trees[m.id] ?? []))} to={`/projects/${projectId}/modules/${m.id}`}
              writable={writable} deletes={deletes} manages={manages} onView={() => setViewing(m)} onAdd={() => setPeopleFor(m)}
              onEdit={() => setRenaming({ id: m.id, name: m.name })} onDelete={() => removeModule(m)} />
          ))}
        </ul>
      )}
      {renaming && (
        <Modal title={t("modules.editModule")} onClose={() => setRenaming(null)}>
          <form onSubmit={saveModule} className="form-grid">
            <label><span>{t("modules.name")}</span><input value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} required maxLength={200} /></label>
            <div className="modal-actions">
              <button type="button" onClick={() => setRenaming(null)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
      {viewing && <ModuleAssignees module={viewing} onClose={() => setViewing(null)} />}
      {peopleFor && (
        <ModulePeople projectId={projectId} module={peopleFor} onClose={(saved) => { setPeopleFor(null); if (saved) load(); }} />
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
