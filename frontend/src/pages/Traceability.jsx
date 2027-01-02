import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { get } from "../api.js";
import Modal from "../components/Modal.jsx";
import Pie from "../components/Pie.jsx";
import Panel from "../components/Panel.jsx";
import MapTab from "../details/MapTab.jsx";
import { useColumnResize } from "../components/useColumnResize.jsx";
import { useI18n } from "../i18n.jsx";

// Prunes the tree for display. `depth` limits how many levels are shown (null = all, tests included);
// The other filters keep the branches that lead to a match: a gap or a suspect link (either one), and
// within those the chosen module, priority and requirements that are not verified yet.
export function filterTrace(nodes, { levels, depth = null, onlyGaps = false, onlySuspect = false, onlyUnverified = false, moduleId = null, priority = null }) {
  const idx = (n) => { const i = levels.indexOf(n.level); return i < 0 ? levels.length : i; };
  const flagged = onlyGaps || onlySuspect;
  const filtering = flagged || onlyUnverified || moduleId !== null || priority !== null;
  const walk = (list) =>
    list.flatMap((n) => {
      if (depth !== null && idx(n) > depth) return [];
      const kids = walk(n.children);
      const hit =
        (!flagged || (onlyGaps && n.gaps.length > 0) || (onlySuspect && n.suspect)) &&
        (moduleId === null || n.module_id === moduleId) &&
        (priority === null || n.priority === priority) &&
        (!onlyUnverified || (levels.includes(n.level) && n.verification !== "passed"));
      if (filtering && !hit && kids.length === 0) return [];
      return [{ ...n, children: kids }];
    });
  return walk(nodes);
}

// Rows in display order; the children of collapsed nodes are skipped. A node under several parents is
// listed under each of them, so the key of a row is its path.
export function traceRows(nodes, collapsed, depth = 0, path = "", out = []) {
  for (const node of nodes) {
    const key = `${path}/${node.id}`;
    out.push({ node, depth, key });
    if (!collapsed.has(key)) traceRows(node.children, collapsed, depth + 1, key, out);
  }
  return out;
}

const pctText = (p) => (p === null || p === undefined ? "–" : `${p} %`);
const tone = (p) => (p === null ? "gray" : p >= 80 ? "green" : p >= 50 ? "yellow" : "red");

// Every value one field takes anywhere in the tree, for the filter lists.
function valuesIn(nodes, pick, out = new Map()) {
  for (const n of nodes) {
    const [value, label] = pick(n);
    if (value !== null && value !== undefined) out.set(value, label);
    valuesIn(n.children, pick, out);
  }
  return [...out].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
}

const RESULT_TONE = { passed: "green", failed: "red", not_run: "gray" };

// Traceability tree with level-by-level coverage (UR -> SR -> SW -> test).
export default function Traceability() {
  const { t } = useI18n();
  const { projectId } = useParams();
  const [data, setData] = useState(null); // { tree, coverage }
  const [error, setError] = useState(null);
  const [collapsed, setCollapsed] = useState(new Set());
  const [depth, setDepth] = useState("all");
  const [onlyGaps, setOnlyGaps] = useState(false);
  const [onlySuspect, setOnlySuspect] = useState(false);
  const [onlyUnverified, setOnlyUnverified] = useState(false);
  const [moduleId, setModuleId] = useState("");
  const [priority, setPriority] = useState("");
  const [detail, setDetail] = useState(null); // { title, items }
  const [params, setParams] = useSearchParams();
  const tab = ["tree", "map"].includes(params.get("tab")) ? params.get("tab") : "overview";
  const setTab = (next) => setParams(next === "overview" ? {} : { tab: next }, { replace: true });
  const PAIR_COLS = ["pair", "downward", "upward", "uncovered", "orphans", "skipped", "suspect"];
  const pairCols = useColumnResize("trace-coverage", PAIR_COLS);
  const treeCols = useColumnResize("trace-tree", ["object", "level", "branchCoverage", "results", "flags"]);
  const head = (cols, id) => <th key={id} {...cols.th(id, t(`trace.${id}`))}>{t(`trace.${id}`)}{cols.handle(id, t(`trace.${id}`))}</th>;

  useEffect(() => {
    let live = true;
    Promise.all([get(`/projects/${projectId}/trace-tree`), get(`/projects/${projectId}/trace-coverage`)])
      .then(([tree, coverage]) => live && setData({ tree, coverage }))
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [projectId]);

  const levels = data?.tree.levels ?? [];
  const shown = useMemo(
    () => (data ? filterTrace(data.tree.roots, { levels, depth: depth === "all" ? null : Number(depth), onlyGaps, onlySuspect, onlyUnverified, moduleId: moduleId === "" ? null : Number(moduleId), priority: priority || null }) : []),
    [data, levels, depth, onlyGaps, onlySuspect, onlyUnverified, moduleId, priority]
  );
  const rows = useMemo(() => traceRows(shown, collapsed), [shown, collapsed]);

  if (error) return <p role="alert" className="msg error">{error}</p>;
  if (!data) return <p>{t("common.loading")}</p>;
  const { coverage: cov } = data;
  const toggle = (key) => setCollapsed((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  // `fix`: the listed entries miss a link, so each can be opened right where links are added
  const show = (title, items, fix) => items.length > 0 && setDetail({ title, items, fix });
  const count = (title, items, fix) => (
    <button type="button" className="linkish" disabled={items.length === 0} onClick={() => show(title, items, fix)}>{items.length}</button>
  );
  const testParts = [
    { key: "single", label: t("trace.testsSingle"), value: cov.tests.used - cov.tests.shared.length },
    { key: "shared", label: t("trace.testsShared"), value: cov.tests.shared.length, items: cov.tests.shared },
    { key: "unused", label: t("trace.testsUnused"), value: cov.tests.unused.length, items: cov.tests.unused },
  ];
  const modules = valuesIn(data.tree.roots, (n) => [n.module_id, n.module_name]);
  const priorities = valuesIn(data.tree.roots, (n) => [n.priority, n.priority]);
  const resultName = (r) => t(`trace.result.${r}`);
  const branchResults = (n) =>
    Object.entries(n.rollup.tests ?? {}).filter(([, v]) => v > 0).map(([k, v]) => (
      <span key={k} className={`badge ${RESULT_TONE[k]}`}>{v} {resultName(k)}</span>
    ));
  const gapText = (g) => (g.type === "missing_test" ? t("trace.gap.test").replace("{kind}", g.expected) : t("trace.gap.child").replace("{kind}", g.expected));

  return (
    <section>
      <h1 className="screen-title on-banner">{t("nav.traceability")}</h1>

      <div className="tabs" role="tablist" aria-label={t("nav.traceability")}>
        {["overview", "tree", "map"].map((k) => (
          <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={tab === k} aria-controls={`tabpanel-${k}`} onClick={() => setTab(k)}>
            {t(k === "tree" ? "trace.tree" : k === "map" ? "details.mindMap" : "trace.overview")}
          </button>
        ))}
      </div>

      {tab === "overview" && (
      <div role="tabpanel" id="tabpanel-overview" aria-labelledby="tab-overview">
      <div className="kpis">
        {[...cov.pairs.map((p) => ({ name: `${p.upper} → ${p.lower}`, about: t("trace.aboutPair").replace("{u}", p.upper).replace("{l}", p.lower), percent: p.downward_percent, done: p.upper_covered, total: p.upper_total })),
          { name: `${cov.end_to_end.from} → ${cov.end_to_end.to}`, about: t("trace.aboutEnd").replace("{u}", cov.end_to_end.from).replace("{l}", cov.end_to_end.to), percent: cov.end_to_end.percent, done: cov.end_to_end.covered, total: cov.end_to_end.total }].map((k) => (
          <div key={k.name} className="kpi">
            <span className="kpi-name">{k.name}</span>
            <span className="kpi-value">{pctText(k.percent)}</span>
            <span className={`meter ${tone(k.percent ?? null)}`}><span style={{ width: `${k.percent ?? 0}%` }} /></span>
            <span className="muted">{k.done}/{k.total}</span>
            <small className="muted">{k.about}</small>
          </div>
        ))}
      </div>

      <Panel id="trace-tests" title={t("trace.tests")}>
        <div className="pie-row">
          <Pie label={t("trace.tests")} parts={testParts} />
          <ul className="plain legend">
            {testParts.map((p) => (
              <li key={p.key}>
                <span className={`swatch pie-${p.key}`} aria-hidden="true" />
                <span>{p.label}</span>
                {p.items ? count(p.label, p.items) : <b>{p.value}</b>}
                <span className="muted">{cov.tests.total ? `${Math.round((p.value / cov.tests.total) * 100)} %` : "–"}</span>
              </li>
            ))}
          </ul>
          <div className="test-detail">
            <div className="attr-tiles">
              <div className="attr-tile">{t("trace.testsUsed")}: <b>{cov.tests.used}/{cov.tests.total}</b></div>
              <div className="attr-tile">{t("trace.reqWithTest")}: <b>{pctText(cov.tests.requirements_with_test_percent)}</b></div>
            </div>
            <div className="attr-tiles">
              <div className="attr-tile">{t("trace.staleTests")}: {count(t("trace.staleTests"), (cov.tests.stale ?? []).map((s) => ({ ...s, note: t(`trace.stale.${s.reason}`) })))}</div>
            </div>
            <ul className="plain level-bars">
              {cov.tests.by_level.map((l) => (
                <li key={l.level}>
                  <span>{l.level}: {l.with_test}/{l.total}</span>
                  <span className={`meter ${tone(l.percent)}`}><span style={{ width: `${l.percent ?? 0}%` }} /></span>
                  <span className={`badge ${tone(l.percent)}`}>{pctText(l.percent)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
        {(cov.unclassified > 0) && <p className="muted">{t("trace.unclassified").replace("{n}", cov.unclassified)}</p>}
        <p className="muted">
          {t("trace.verifiedByLevel")}:{" "}
          {cov.tests.by_level.filter((l) => l.passed !== undefined).map((l) => (
            <span key={l.level} className="level-result">{l.level} <b>{l.passed}/{l.total}</b> ({l.failed} {resultName("failed")}, {l.not_run} {resultName("not_run")})</span>
          ))}
        </p>
      </Panel>
      <Panel id="trace-coverage" title={t("trace.coverage")}>
        <div className="table-wrap">
          <table className="grid" aria-label={t("trace.coverage")} {...pairCols.table}>
            {pairCols.colgroup}
            <thead>
              <tr>
                {PAIR_COLS.map((c) => head(pairCols, c))}
              </tr>
            </thead>
            <tbody>
              {cov.pairs.map((p) => {
                const name = `${p.upper} → ${p.lower}`;
                return (
                  <tr key={name}>
                    <td>{name}</td>
                    <td><span className={`badge ${tone(p.downward_percent)}`}>{pctText(p.downward_percent)}</span> {p.upper_covered}/{p.upper_total}</td>
                    <td><span className={`badge ${tone(p.upward_percent)}`}>{pctText(p.upward_percent)}</span> {p.lower_with_parent}/{p.lower_total}</td>
                    <td>{count(`${name}: ${t("trace.uncovered")}`, p.uncovered, true)}</td>
                    <td>{count(`${name}: ${t("trace.orphans")}`, p.orphans, true)}</td>
                    <td>{count(`${name}: ${t("trace.skipped")}`, p.skipped_level)}</td>
                    <td>{p.suspect_links}</td>
                  </tr>
                );
              })}
              <tr>
                <td>{cov.end_to_end.from} → {cov.end_to_end.to} ({t("trace.endToEnd")})</td>
                <td><span className={`badge ${tone(cov.end_to_end.percent)}`}>{pctText(cov.end_to_end.percent)}</span> {cov.end_to_end.covered}/{cov.end_to_end.total}</td>
                <td>–</td>
                <td>{count(`${t("trace.endToEnd")}: ${t("trace.uncovered")}`, cov.end_to_end.uncovered, true)}</td>
                <td>–</td><td>–</td><td>–</td>
              </tr>
            </tbody>
          </table>
        </div>

      </Panel>
      </div>
      )}

      {tab === "map" && (
        <div role="tabpanel" id="tabpanel-map" aria-labelledby="tab-map">
          {data && <MapTab projectId={projectId} tree={data.tree.roots} />}
        </div>
      )}
      {tab === "tree" && (
      <div className="card panel" role="tabpanel" id="tabpanel-tree" aria-labelledby="tab-tree">
      <div className="panel-body">
      <div className="toolbar filters">
        <label>{t("trace.depth")}{" "}
          <select value={depth} onChange={(e) => setDepth(e.target.value)}>
            <option value="all">{t("trace.allLevels")}</option>
            {levels.map((l, i) => <option key={l} value={i}>{l}</option>)}
          </select>
        </label>
        {modules.length > 1 && (
          <label>{t("trace.module")}{" "}
            <select value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
              <option value="">{t("trace.all")}</option>
              {modules.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        {priorities.length > 0 && (
          <label>{t("trace.priority")}{" "}
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="">{t("trace.all")}</option>
              {priorities.map(([v]) => <option key={v} value={v}>{v}</option>)}
            </select>
          </label>
        )}
        <label><input type="checkbox" checked={onlyUnverified} onChange={(e) => setOnlyUnverified(e.target.checked)} /> {t("trace.onlyUnverified")}</label>
        <label><input type="checkbox" checked={onlyGaps} onChange={(e) => setOnlyGaps(e.target.checked)} /> {t("trace.onlyGaps")}</label>
        <label><input type="checkbox" checked={onlySuspect} onChange={(e) => setOnlySuspect(e.target.checked)} /> {t("trace.onlySuspect")}</label>
        <button type="button" onClick={() => setCollapsed(new Set(traceRows(shown, new Set()).filter((r) => r.node.children.length).map((r) => r.key)))}>{t("trace.collapseAll")}</button>
        <button type="button" onClick={() => setCollapsed(new Set())}>{t("trace.expandAll")}</button>
      </div>

      {rows.length === 0 ? (
        <p>{t("trace.empty")}</p>
      ) : (
        <div className="table-wrap">
          <table className="grid" aria-label={t("trace.tree")} {...treeCols.table}>
            {treeCols.colgroup}
            <thead>
              <tr>{["object", "level", "branchCoverage", "results", "flags"].map((c) => head(treeCols, c))}</tr>
            </thead>
            <tbody>
              {rows.map(({ node: n, depth: d, key }) => (
                <Fragment key={key}>
                  <tr>
                    <td className="tree" style={{ paddingLeft: `${0.6 + d * 1.4}rem` }}>
                      {n.children.length ? (
                        <button type="button" className="twisty" aria-label={collapsed.has(key) ? t("trace.expand") : t("trace.collapse")} aria-expanded={!collapsed.has(key)} onClick={() => toggle(key)}>{collapsed.has(key) ? "▸" : "▾"}</button>
                      ) : <span className="twisty" />}
                      <Link to={`/projects/${projectId}/objects/${n.id}`}>{n.display_id}</Link> {n.heading}
                    </td>
                    <td><span className={`badge purple level lv-${n.level}`}>{n.level ?? "–"}</span></td>
                    <td>{n.level !== data.tree.test_kind && n.rollup.total > 0 ? <span className={`badge ${tone(n.rollup.percent)}`} title={`${n.rollup.covered}/${n.rollup.total}`}>{pctText(n.rollup.percent)}</span> : "–"}</td>
                    <td>{n.level === data.tree.test_kind ? <span className={`badge ${RESULT_TONE[n.verification] ?? "gray"}`}>{n.verification ? resultName(n.verification) : "–"}</span> : branchResults(n).length ? branchResults(n) : "–"}</td>
                    <td>
                      {n.suspect && <span className="badge yellow">{t("trace.suspectBadge")}</span>}{" "}
                      {n.skipped && <span className="badge yellow">{t("trace.skippedBadge")}</span>}{" "}
                      {n.shared && <span className="badge gray">{t("trace.sharedBadge")}</span>}
                    </td>
                  </tr>
                  {n.gaps.map((g) => (
                    <tr key={g.type} className="gap-row">
                      <td className="tree" style={{ paddingLeft: `${0.6 + (d + 1) * 1.4}rem` }}><span className="twisty" /><em>{gapText(g)}</em> <Link className="add-missing" to={`/projects/${projectId}/objects/${n.id}`} state={{ tab: "links" }} aria-label={`${t("trace.addLink")}: ${n.display_id}`}>{t("trace.addLink")}</Link></td>
                      <td><span className={`badge purple level lv-${g.expected}`}>{g.expected}</span></td><td>–</td><td>–</td><td><span className="badge red gap-flag">{t("trace.gapBadge")}</span></td>
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </div>
      </div>
      )}

      {detail && (
        <Modal title={detail.title} wide closeOnBackdrop onClose={() => setDetail(null)}>
          <ul className="plain detail-list">
            {detail.items.map((o) => (
              <li key={o.id}><Link to={`/projects/${projectId}/objects/${o.id}`}>{o.display_id}</Link> {o.heading} {o.level && <span className="badge gray">{o.level}</span>} {o.note && <span className="muted">{o.note}</span>}{detail.fix && <> <Link className="add-missing" to={`/projects/${projectId}/objects/${o.id}`} state={{ tab: "links" }} aria-label={`${t("trace.addLink")}: ${o.display_id}`} onClick={() => setDetail(null)}>{t("trace.addLink")}</Link></>}</li>
            ))}
          </ul>
          <div className="modal-actions"><button type="button" onClick={() => setDetail(null)}>{t("trace.close")}</button></div>
        </Modal>
      )}

    </section>
  );
}

