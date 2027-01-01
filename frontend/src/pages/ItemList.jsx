import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { del, get, post } from "../api.js";
import { ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import { useAuth } from "../auth.jsx";
import { AssignApprovers, LinkTests } from "../components/BulkAssign.jsx";
import BulkBar from "../components/BulkBar.jsx";
import EditObjectModal from "../components/EditObjectModal.jsx";
import BannerCrumb from "../components/BannerCrumb.jsx";
import OpenDetail from "../components/OpenDetail.jsx";
import DocumentView from "../details/DocumentView.jsx";
import QuickView from "../details/QuickView.jsx";
import Icon from "../components/Icon.jsx";
import { ClearFilters, ColumnFilter, SavedViews, useFilters, valuesOf } from "../components/FilterMenu.jsx";
import ImportExport from "../components/ImportExport.jsx";
import PickEntries from "../components/PickEntries.jsx";
import Modal from "../components/Modal.jsx";
import { useBulk } from "../components/useBulk.js";
import { useColumnResize } from "../components/useColumnResize.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";
import { isPart, REQUIREMENT_LEVELS, TEST_TYPES } from "../nav.js";
import { can, roleIn } from "../permissions.js";
import { STATUS, StatusBadge } from "../validation.jsx";

const flatten = (rows) => rows.flatMap((m) => m.objects.map((o) => ({ ...o, module: m.name, module_id: m.id })));
const EMPTY = { heading: "", text: "", level: "", testType: "", targets: [] };

// All requirements or test cases of a project, across its modules. These are views on
// the same objects as the module screen: the "Level" attribute decides where an object appears.
export default function ItemList({ kind }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const { projectId, level } = useParams();
  const [search, setSearch] = useState("");
  const query = search.trim().toLocaleLowerCase();
  const role = roleIn(user, projectId);
  const writable = can(role, kind === "tests" ? "test" : "write");
  const deletes = writable && can(role, "delete");
  const links = can(role, "trace");
  const reviews = can(roleIn(user, projectId), "review");
  const selectable = writable || reviews || links; // rows are ticked to act on several at once
  const [assigning, setAssigning] = useState(null); // "people" or "tests", while their dialog is open
  const { types, definitions, loading } = useAttributes(projectId);
  const filters = useFilters(`items-${kind}`);
  const [data, setData] = useState(null); // { modules, items, relations }
  const [error, setError] = useState(false);
  const [adding, setAdding] = useState(null);
  const [editing, setEditing] = useState(null);
  const [beside, setBeside] = useState(null); // id of the entry open next to the list
  const [asDocument, setAsDocument] = useState(false);
  const [only, setOnly] = useState({ status: "", level: "", module: "" }); // the three choosers above the list
  const [confirm, confirmDialog] = useConfirm();
  const fail = useCallback(() => setError(true), []);

  const load = useCallback(async () => {
    try {
      const modules = await get(`/projects/${projectId}/modules`);
      const [objects, relations, details] = await Promise.all([
        Promise.all(modules.map(async (m) => ({ id: m.id, name: m.name, objects: await get(`/modules/${m.id}/objects?flat=true`) }))),
        get(`/projects/${projectId}/relations`),
        get(`/projects/${projectId}/details`).catch(() => ({})),
      ]);
      setData({ modules, items: flatten(objects), relations, details });
      window.dispatchEvent(new Event("traqs:items-changed"));
    } catch {
      setError(true);
    }
  }, [projectId]);
  useEffect(() => { load(); }, [load]);

  const levelDef = definitions.find((d) => d.key === "level");
  const levelOf = (o) => o.attributes?.level;
  const wanted = kind === "tests" ? ["TC"] : level ? [level] : REQUIREMENT_LEVELS;
  const branch = (o) => kind !== "tests" || !level || o.attributes?.test_type === level;
  const all = (data?.items ?? []).filter((o) => wanted.includes(levelOf(o)) && branch(o)).sort((a, b) => a.display_id.localeCompare(b.display_id));
  const requirements = (data?.items ?? []).filter((o) => REQUIREMENT_LEVELS.includes(levelOf(o)));
  const shownDefs = definitions.filter((d) => d.key !== "level" && d.key !== "test_type");
  const editDefs = kind === "tests" ? definitions.filter((d) => d.key !== "level") : shownDefs;
  const linkType = kind === "tests" ? "Verifies" : null;
  // the parts a requirement belongs to: the one it sits under, and every part linked as satisfying it
  const partsOf = (req) => (data?.items ?? []).filter((p) => isPart(p) && (p.id === req.parent_id || data.relations[p.id]?.parents.some((r) => r.id === req.id)));
  // a branch is named by its level or test type alone, e.g. "User Requirements (UR)"
  const title = level ? t(`items.title.${level}`, level) : t(`items.${kind}`);

  const hasParts = (data?.items ?? []).some(isPart); // an all-empty column is left out
  const columns = [
    ["id", t("col.id")], ["heading", t("modules.objectHeading")],
    ...(kind === "requirements" ? [["level", levelDef ? attrName(levelDef, t) : t("trace.level")], ...(hasParts ? [["part", t("items.part")]] : [])] : [["testType", t("items.testType")]]),
    ["module", t("quick.module")],
    ...shownDefs.map((d) => [`attr-${d.id}`, attrName(d, t)]),
    ["status", t("col.status")],
    ["updated", t("quick.updatedAt")],
    ["suspect", t("details.suspect")],
    ["relation", t(`items.relation.${kind}`)],
    ...(kind === "requirements" ? [["upstream", t("details.upstream")], ["downstream", t("details.downstream")]] : []),
    ["actions", t("admin.actions")],
  ];
  const visible = columns.filter(([id]) => filters.shows(id));
  const cols = useColumnResize(`items-${kind}`, visible.map(([id]) => id));
  // what a row shows in a column, as text: the column filters choose among these
  const attrText = (o, d) => String(o.attributes?.[d.key] ?? "—");
  const tagsOf = (o) => data?.details?.[o.id]?.tags ?? [];
  const linksOf = (o, side) => data?.relations[o.id]?.[side] ?? [];
  const suspectOf = (o) => [...linksOf(o, "parents"), ...linksOf(o, "children")].some((n) => n.suspect);
  const updatedOf = (o) => { const at = data?.details?.[o.id]?.updated_at; return at ? new Date(at).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"; };
  const textOf = (o, column) => {
    if (column === "upstream" || column === "downstream") {
      const list = linksOf(o, column === "upstream" ? "parents" : "children");
      return list.length ? list.map((n) => n.display_id) : "—";
    }
    if (column === "suspect") return suspectOf(o) ? t("details.yes") : "—";
    if (column === "id") return o.display_id;
    if (column === "module") return o.module;
    if (column === "updated") return updatedOf(o);
    if (column === "heading") return o.heading;
    if (column === "testType") return o.attributes?.test_type ? t(`testtype.${o.attributes.test_type}`) : "—";
    if (column === "level") return levelOf(o);
    if (column === "part") { const names = partsOf(o).map((p) => p.heading); return names.length ? names : "—"; }
    if (column === "status") return t(`status.${(STATUS[o.validation_status] ?? STATUS.not_reviewed)[0]}`);
    if (column === "relation") {
      const rel = data.relations[o.id];
      if (kind === "requirements") return rel?.tests ? String(rel.tests) : t("items.noTest");
      return rel?.parents.length ? rel.parents.map((p) => p.display_id) : t("items.noLink");
    }
    const d = shownDefs.find((x) => `attr-${x.id}` === column);
    return d ? attrText(o, d) : "";
  };
  const rows = all.filter((o) => `${o.display_id} ${o.heading} ${o.text} ${(data.details?.[o.id]?.tags ?? []).join(" ")}`.toLocaleLowerCase().includes(query)
    && (!only.status || (o.validation_status ?? "not_reviewed") === only.status)
    && (!only.level || levelOf(o) === only.level)
    && (!only.module || String(o.module_id) === only.module)
    && filters.passes((column) => textOf(o, column)));

  const bulk = useBulk(rows, () => load());
  const { chosen } = bulk;
  useEffect(() => { bulk.reset(); setAssigning(null); setOnly({ status: "", level: "", module: "" }); setBeside(null); }, [projectId, level, kind]);
  const setStatus = async (status) => {
    const word = t({ validated: "bulk.validate", rejected: "bulk.reject", not_reviewed: "bulk.reset" }[status]);
    if (!(await confirm(word, `${chosen.length} ${t("bulk.confirmStatus")}`, t("common.save")))) return;
    await bulk.run((o) => post(`/objects/${o.id}/validation`, { status }));
  };
  const assignPeople = (ids) => { setAssigning(null); return bulk.assign(ids); };
  const linkTests = (ids) => {
    setAssigning(null);
    return bulk.run(async (o) => {
      for (const test of ids) {
        // 409: they are linked already, which is what was asked for
        await post(`/objects/${test}/links`, { target_id: o.id, type: "Verifies" }).catch((e) => { if (e?.status !== 409) throw e; });
      }
    });
  };
  const removeChosen = async () => {
    if (!(await confirm(`${chosen.length} ${t("bulk.selected")}`, t("bulk.confirmDelete")))) return;
    await bulk.run((o) => del(`/objects/${o.id}`));
  };

  const add = async (e) => {
    e.preventDefault();
    const newLevel = kind === "tests" ? "TC" : adding.level;
    const attributes = { level: newLevel, ...(kind === "tests" && { test_type: adding.testType }) };
    try {
      // the screen does not ask for a module: new entries are stored in the project's first one
      const created = await post(`/modules/${data.modules[0].id}/objects`, { heading: adding.heading, text: adding.text, attributes });
      setAdding(null);
      if (linkType) for (const target of adding.targets) await post(`/objects/${created.id}/links`, { target_id: target, type: linkType });
      setError(false);
    } catch {
      setError(true);
    }
    load();
  };
  const remove = async (o) => {
    if (!(await confirm(`${o.display_id} ${o.heading}`, t("modules.confirmDelete")))) return;
    await del(`/objects/${o.id}`).catch(fail);
    load();
  };

  const relation = (o) => {
    const rel = data.relations[o.id];
    if (kind === "requirements") return rel?.tests ? rel.tests : <span className="badge red">{t("items.noTest")}</span>;
    return rel?.parents.length ? rel.parents.map((p) => <Link key={p.id} to={`/projects/${projectId}/objects/${p.id}`}>{p.display_id} </Link>) : <span className="badge yellow">{t("items.noLink")}</span>;
  };

  const linked = (o, side) => {
    const list = linksOf(o, side);
    if (!list.length) return <span className="muted">—</span>;
    return list.map((n) => <Link key={n.id} className="linked-id" to={`/projects/${projectId}/objects/${n.id}`} title={n.heading}>{n.display_id}</Link>);
  };
  // a click on a free spot of a row also opens that entry beside the list
  const openBeside = (e, o) => {
    if (!e.target.closest("a, button, input, select, textarea, label") && !window.getSelection()?.toString()) setBeside(o.id);
  };
  const shown = all.find((o) => o.id === beside);

  return (
    <section>
      {kind === "requirements" && level && <BannerCrumb to={`/projects/${projectId}/requirements`} back={t("nav.requirements")} name={t(`modules.level.${level}`).split(" – ").pop()} titled />}
      <div className="page-head">
        <h1 className="screen-title on-banner">{title}</h1>
      </div>
      <div className="list-bar">
        {writable && (
          <button type="button" className="primary add-button" disabled={!data?.modules.length || !levelDef}
            onClick={() => setAdding({ ...EMPTY, level: kind === "requirements" ? level ?? "" : "", testType: kind === "tests" ? level ?? "" : "" })}>
            {t(`items.add.${kind}`)}
          </button>
        )}
        {kind === "requirements" && (
          <label className="list-search">
            <Icon name="search" />
            <input type="search" aria-label={t("topbar.search")} placeholder={t("topbar.searchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
        )}
        {kind === "requirements" && (
          <div className="view-switch" role="group" aria-label={t("details.view")}>
            <button type="button" aria-pressed={!asDocument} onClick={() => setAsDocument(false)}>{t("details.table")}</button>
            <button type="button" aria-pressed={asDocument} onClick={() => setAsDocument(true)}>{t("details.document")}</button>
          </div>
        )}
        <div className="quick-filters">
          {[["status", t("col.status"), Object.entries(STATUS).map(([v, [k]]) => [v, t(`status.${k}`)])],
            ...(kind === "requirements" && !level ? [["level", t("trace.level"), REQUIREMENT_LEVELS.map((v) => [v, v])]] : []),
            ["module", t("quick.module"), (data?.modules ?? []).map((m) => [String(m.id), m.name])]].map(([key, label, options]) => (
            <label key={key}>
              <span>{label}:</span>
              <select aria-label={`${t("quick.filter")}: ${label}`} value={only[key]} onChange={(e) => setOnly({ ...only, [key]: e.target.value })}>
                <option value="">{t("quick.all")}</option>
                {options.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="toolbar list-filters">
          <SavedViews filters={filters} columns={columns.filter(([id]) => !["id", "actions"].includes(id))} />
          <ClearFilters filters={filters} />
        </div>
      </div>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {data && !data.modules.length && <p className="muted">{t("items.needModule")}</p>}
      {!loading && !levelDef && <p className="muted">{t("items.needLevel")}</p>}

      {bulk.refused > 0 && <p role="alert" className="error">{bulk.refused} {t("bulk.failed")}</p>}
      {chosen.length > 0 && (
        <BulkBar count={chosen.length} canReview={reviews} canWrite={writable} canDelete={deletes} canLink={links} busy={bulk.busy}
          onStatus={setStatus} onAssign={() => setAssigning("people")}
          onLink={kind === "requirements" ? () => setAssigning("tests") : null} onDelete={removeChosen} onClear={bulk.clear} />
      )}

      {asDocument && kind === "requirements" ? <DocumentView projectId={projectId} rows={rows} /> : <div className="table-wrap">
        <table className="grid module-table" aria-label={title} {...cols.table}>
          {cols.colgroup}
          <thead>
            <tr>
              {visible.map(([id, label]) => (
                <th key={id} {...cols.th(id, label)}>{id === "actions" ? <><span className="sr-only">{label}</span>{can(role, "export") && <ImportExport />}</> : <>{id === "id" && selectable && <input type="checkbox" className="tick" aria-label={t("bulk.all")} checked={bulk.all} onChange={bulk.tickAll} />}{label}<ColumnFilter filters={filters} id={id} label={label} values={valuesOf(all, (o) => textOf(o, id))} />{cols.handle(id, label)}</>}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr className={data ? "empty-row hero-empty" : "empty-row"}>
                <td colSpan={visible.length}>
                  {data ? t("items.empty") : t("common.loading")}
                  {data && !data.modules.length && <Link to={`/projects/${projectId}/modules`}>{t("modules.add")}</Link>}
                </td>
              </tr>
            )}
            {rows.map((o) => (
              <tr key={o.id} className={beside === o.id || bulk.has(o.id) ? "picked" : undefined} onClick={(e) => openBeside(e, o)}>
                <td className="id">{selectable && <input type="checkbox" className="tick" aria-label={`${t("bulk.pick")} ${o.display_id}`} checked={bulk.has(o.id)} onChange={() => bulk.tick(o.id)} />}<Link to={`/projects/${projectId}/objects/${o.id}`}>{o.display_id}</Link></td>
                {filters.shows("heading") && <td className="heading-cell">{o.heading}{tagsOf(o).length > 0 && <div>{tagsOf(o).map((x) => <span key={x} className="tag-chip">{x}</span>)}</div>}</td>}
                {kind === "tests" && filters.shows("testType") && <td>{o.attributes?.test_type ? t(`testtype.${o.attributes.test_type}`) : <span className="muted">—</span>}</td>}
                {kind === "requirements" && filters.shows("level") && <td><span className={`badge purple level lv-${levelOf(o)}`}>{levelOf(o)}</span></td>}
                {kind === "requirements" && hasParts && filters.shows("part") && <td>{partsOf(o).map((p) => p.heading).join(", ") || <span className="muted">—</span>}</td>}
                {filters.shows("module") && <td>{o.module}</td>}
                {shownDefs.map((d) => filters.shows(`attr-${d.id}`) && <td key={d.id}><ValueDisplay def={d} types={types} value={o.attributes?.[d.key]} /></td>)}
                {filters.shows("status") && <td><StatusBadge obj={o} /></td>}
                {filters.shows("updated") && <td className="updated-cell">{updatedOf(o)}</td>}
                {filters.shows("suspect") && <td>{suspectOf(o) ? <span className="badge red">{t("detail.suspect")}</span> : <span className="muted">—</span>}</td>}
                {filters.shows("relation") && <td>{relation(o)}</td>}
                {kind === "requirements" && filters.shows("upstream") && <td>{linked(o, "parents")}</td>}
                {kind === "requirements" && filters.shows("downstream") && <td>{linked(o, "children")}</td>}
                <td className="actions">
                  <OpenDetail to={`/projects/${projectId}/objects/${o.id}`} id={o.display_id} />
                  {writable && (
                    <>
                      <button type="button" aria-label={`${t("common.edit")} ${o.display_id}`} title={t("common.edit")} onClick={() => setEditing(o)}><Icon name="edit" /></button>
                      {deletes && <button type="button" className="danger" aria-label={`${t("modules.delete")} ${o.display_id}`} title={t("modules.delete")} onClick={() => remove(o)}><Icon name="trash" /></button>}
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      {data && !asDocument && <p className="list-total">{t("quick.total").replace("{n}", rows.length)}</p>}
      {shown && (
        <QuickView key={shown.id} projectId={projectId} object={shown} relations={data.relations[shown.id]} items={data.items} definitions={shownDefs} types={types}
          writable={writable} reviews={reviews} onClose={() => setBeside(null)} onChanged={load} onEdit={() => { setBeside(null); setEditing(shown); }} />
      )}

      {adding && (
        <Modal title={t(`items.add.${kind}`)} wide onClose={() => setAdding(null)}>
          <form onSubmit={add} className="form-grid two-col">
            <div className="form-col">
              <label><span>{t("modules.objectHeading")}</span><input value={adding.heading} required onChange={(e) => setAdding({ ...adding, heading: e.target.value })} /></label>
              <label><span>{t("modules.objectText")}</span><textarea rows={5} value={adding.text} onChange={(e) => setAdding({ ...adding, text: e.target.value })} /></label>
            </div>
            <div className="form-col">
              {kind === "requirements" ? (
                <label>
                  <span>{t("modules.reqLevel")}</span>
                  <select value={adding.level} required onChange={(e) => setAdding({ ...adding, level: e.target.value })}>
                    <option value="">{t("modules.choose")}</option>
                    {REQUIREMENT_LEVELS.map((v) => <option key={v} value={v}>{t(`modules.level.${v}`)}</option>)}
                  </select>
                </label>
              ) : (
                <>
                  <label>
                    <span>{t("items.testType")}</span>
                    <select value={adding.testType} required onChange={(e) => setAdding({ ...adding, testType: e.target.value })}>
                      <option value="">{t("modules.choose")}</option>
                      {TEST_TYPES.map((v) => <option key={v} value={v}>{t(`testtype.${v}`)}</option>)}
                    </select>
                  </label>
                  <PickEntries label={t(`items.target.${kind}`)} entries={requirements} chosen={adding.targets}
                    onChange={(targets) => setAdding({ ...adding, targets })} />
                </>
              )}
            </div>
            <div className="modal-actions">
              <button type="button" onClick={() => setAdding(null)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("items.save")}</button>
            </div>
          </form>
        </Modal>
      )}
      {editing && (
        <EditObjectModal node={editing} definitions={editDefs} types={types} onError={fail}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />
      )}
      {assigning === "people" && <AssignApprovers projectId={projectId} count={chosen.length} onClose={() => setAssigning(null)} onSave={assignPeople} />}
      {assigning === "tests" && <LinkTests tests={(data?.items ?? []).filter((o) => levelOf(o) === "TC")} count={chosen.length} onClose={() => setAssigning(null)} onSave={linkTests} />}
      {confirmDialog}
    </section>
  );
}
