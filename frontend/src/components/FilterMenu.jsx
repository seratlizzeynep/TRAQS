import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// What a table shows: the values chosen per column (rows) and the hidden columns.
// Hidden columns are kept in this browser.
export function useFilters(storageKey) {
  const key = `traqs.hidden.${storageKey}`;
  const [values, setValues] = useState({}); // { column: [chosen values] }; nothing chosen = everything
  const [hidden, setHidden] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
  });
  const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const hide = (next) => {
    setHidden(next);
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  return {
    values,
    hidden,
    shows: (column) => !hidden.includes(column),
    // does a row pass? `textOf` gives what the row shows in a column: a text or a list of texts
    passes: (textOf) => Object.entries(values).every(([column, chosen]) => !chosen.length || [textOf(column)].flat().some((x) => chosen.includes(x))),
    active: Object.values(values).some((v) => v.length),
    toggleValue: (column, x) => setValues((v) => ({ ...v, [column]: toggle(v[column] ?? [], x) })),
    clearColumn: (column) => setValues((v) => ({ ...v, [column]: [] })),
    toggleColumn: (column) => hide(toggle(hidden, column)),
    showAll: () => hide([]),
    clear: () => setValues({}),
  };
}

// The distinct values the rows show in a column, sorted.
export const valuesOf = (rows, textOf) =>
  [...new Set(rows.flatMap((row) => [textOf(row)].flat()))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const Box = ({ checked, onChange, label }) => (
  <label><input type="checkbox" checked={checked} onChange={onChange} /> {label}</label>
);
const Reset = ({ label, onClick, disabled }) => (
  <button type="button" className="filter-reset" aria-label={label} title={label} onClick={onClick} disabled={disabled}>×</button>
);

// Which columns are shown; the × shows them all again.
export default function ViewMenu({ filters, columns }) {
  const { t } = useI18n();
  return (
    <span className="view-filter">
      <details className="col-picker">
        <summary><Icon name="columns" />{t("filter.view")} ▾</summary>
        <div className="col-picker-menu filter-menu" role="group" aria-label={t("filter.columns")}>
          {columns.map(([id, label]) => <Box key={id} checked={filters.shows(id)} onChange={() => filters.toggleColumn(id)} label={label} />)}
        </div>
      </details>
      <Reset label={t("filter.resetView")} onClick={filters.showAll} disabled={!filters.hidden.length} />
    </span>
  );
}

// Clears every column filter at once.
export function ClearFilters({ filters }) {
  const { t } = useI18n();
  return (
    <button type="button" className="clear-filters" onClick={filters.clear} disabled={!filters.active}>
      <Icon name="filter" />{t("filter.clearAll")}
    </button>
  );
}

// The filter of one column, in its header. The list floats above the page so the table cannot clip it.
export function ColumnFilter({ filters, id, label, values }) {
  const { t } = useI18n();
  const [at, setAt] = useState(null); // where the open list is
  const [q, setQ] = useState("");
  const button = useRef(null);
  const list = useRef(null);
  const chosen = filters.values[id] ?? [];

  useEffect(() => {
    if (!at) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key !== "Escape" : list.current?.contains(e.target) || button.current?.contains(e.target)) return;
      setAt(null);
    };
    const events = ["mousedown", "keydown", "scroll", "resize"];
    events.forEach((name) => window.addEventListener(name, close, true));
    return () => events.forEach((name) => window.removeEventListener(name, close, true));
  }, [at]);

  const open = () => {
    const box = button.current.getBoundingClientRect();
    setQ("");
    setAt(at ? null : { top: box.bottom + 4, left: Math.max(8, Math.min(box.left, window.innerWidth - 260)) });
  };
  return (
    <span className="th-filter">
      <button type="button" ref={button} className={chosen.length ? "th-filter-open on" : "th-filter-open"} aria-expanded={!!at}
        aria-label={`${t("filter.title")}: ${label}`} title={`${t("filter.title")}: ${label}`} onClick={open}>
        <Icon name="filter" size={13} />
      </button>
      {chosen.length > 0 && <Reset label={`${t("filter.clear")}: ${label}`} onClick={() => filters.clearColumn(id)} />}
      {at && createPortal(
        <div ref={list} className="col-picker-menu filter-menu column-menu" role="group" aria-label={label} style={at}>
          <input type="search" aria-label={t("filter.search")} placeholder={t("filter.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          {values.filter((v) => v.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).map((v) => (
            <Box key={v} checked={chosen.includes(v)} onChange={() => filters.toggleValue(id, v)} label={v} />
          ))}
        </div>,
        document.body
      )}
    </span>
  );
}

// Module cards have no columns: one list of the people responsible, with a × to clear it.
export function PersonFilter({ filters, names }) {
  const { t } = useI18n();
  return (
    <span className="view-filter">
      <details className="col-picker">
        <summary><Icon name="filter" />{t("filter.title")} ▾</summary>
        <div className="col-picker-menu filter-menu" role="group" aria-label={t("modules.assignees")}>
          {names.length === 0 && <span className="muted">—</span>}
          {names.map((n) => <Box key={n} checked={!!filters.values.person?.includes(n)} onChange={() => filters.toggleValue("person", n)} label={n} />)}
        </div>
      </details>
      <Reset label={t("filter.clear")} onClick={filters.clear} disabled={!filters.active} />
    </span>
  );
}
