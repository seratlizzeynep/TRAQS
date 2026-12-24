import { useState } from "react";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// What a table shows: which values (rows) and which columns. Hidden columns are kept in this browser.
export function useFilters(storageKey) {
  const key = `traqs.hidden.${storageKey}`;
  const [values, setValues] = useState({}); // { group: [chosen values] }; nothing chosen = everything
  const [hidden, setHidden] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
  });
  const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  return {
    values,
    hidden,
    shows: (column) => !hidden.includes(column),
    // does a row pass? \`valueOf\` gives the row's value in a group
    passes: (valueOf) => Object.entries(values).every(([group, chosen]) => !chosen.length || chosen.includes(String(valueOf(group)))),
    active: Object.values(values).some((v) => v.length),
    toggleValue: (group, x) => setValues((v) => ({ ...v, [group]: toggle(v[group] ?? [], x) })),
    toggleColumn: (column) => {
      const next = toggle(hidden, column);
      setHidden(next);
      try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ }
    },
    clear: () => setValues({}),
  };
}

// groups: [{ id, label, options: [[value, label]] }]; columns: [[id, label]] that may be hidden.
export default function FilterMenu({ filters, groups = [], columns = [] }) {
  const { t } = useI18n();
  const chosen = Object.values(filters.values).reduce((n, v) => n + v.length, 0);
  const box = (key, checked, onChange, label) => (
    <label key={key}><input type="checkbox" checked={checked} onChange={onChange} /> {label}</label>
  );
  return (
    <details className="col-picker">
      <summary><Icon name="filter" />{t("filter.title")}{chosen ? ` (${chosen})` : ""} ▾</summary>
      <div className="col-picker-menu filter-menu">
        {groups.filter((g) => g.options.length).map((g) => (
          <div key={g.id} role="group" aria-label={g.label}>
            <strong>{g.label}</strong>
            {g.options.map(([value, label]) => box(value, !!filters.values[g.id]?.includes(value), () => filters.toggleValue(g.id, value), label))}
          </div>
        ))}
        {columns.length > 0 && (
          <div role="group" aria-label={t("filter.columns")}>
            <strong>{t("filter.columns")}</strong>
            {columns.map(([id, label]) => box(id, filters.shows(id), () => filters.toggleColumn(id), label))}
          </div>
        )}
        {filters.active && <button type="button" onClick={filters.clear}>{t("filter.clear")}</button>}
      </div>
    </details>
  );
}
