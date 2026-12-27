import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { get, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import Modal from "./Modal.jsx";
import { useConfirm } from "./useConfirm.jsx";

// What a table shows: the values chosen per column (rows) and the hidden columns.
// Hidden columns are kept on the server for each user; this browser holds a copy to show at once.
export function useFilters(storageKey) {
  const { user } = useAuth();
  const key = `traqs.hidden.${user?.id}.${storageKey}`;
  const [values, setValues] = useState({}); // { column: [chosen values] }; nothing chosen = everything
  const [hidden, setHidden] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; }
  });
  const remember = (next) => {
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* storage unavailable */ }
  };
  const chosenHere = useRef(false); // a choice made meanwhile is newer than what is being loaded
  useEffect(() => {
    let current = true;
    get(`/me/preferences/hidden.${storageKey}`)
      .then((saved) => {
        if (current && !chosenHere.current && Array.isArray(saved?.value)) { setHidden(saved.value); remember(saved.value); }
      })
      .catch(() => {}); // the copy in this browser stays
    return () => { current = false; };
  }, [key]);
  const hide = (next) => {
    chosenHere.current = true;
    setHidden(next);
    remember(next);
    put(`/me/preferences/hidden.${storageKey}`, { value: next }).catch(() => {});
  };
  // views the user named and saved: the hidden columns and the values chosen per column
  const [views, setViews] = useState([]);
  const [picked, setPicked] = useState(null); // the view chosen last, told apart from others with the same columns
  useEffect(() => {
    let current = true;
    get(`/me/preferences/views.${storageKey}`)
      .then((saved) => {
        if (!current || !Array.isArray(saved?.value)) return;
        setViews(saved.value.flatMap((text) => { try { return [JSON.parse(text)]; } catch { return []; } }));
      })
      .catch(() => {});
    return () => { current = false; };
  }, [key]);
  const keep = (next) => {
    setViews(next);
    put(`/me/preferences/views.${storageKey}`, { value: next.map((v) => JSON.stringify(v)) }).catch(() => {});
  };
  const same = (a, b) => [...a].sort().join() === [...b].sort().join();
  return {
    values,
    hidden,
    views,
    // the saved view whose columns the table shows now, if any
    current: [...views.filter((v) => v.name === picked), ...views].find((v) => same(v.hidden ?? [], hidden))?.name,
    saveView: (name, columns) => keep([...views.filter((v) => v.name !== name), { name, hidden: columns }]),
    removeView: (name) => keep(views.filter((v) => v.name !== name)),
    // shows the columns of a view; a filter on a column that goes out of sight is dropped with it
    applyView: (columns, name = null) => {
      setPicked(name);
      setValues((now) => Object.fromEntries(Object.entries(now).filter(([column]) => !columns.includes(column))));
      hide(columns);
    },
    shows: (column) => !hidden.includes(column),
    // does a row pass? `textOf` gives what the row shows in a column: a text or a list of texts
    passes: (textOf) => Object.entries(values).every(([column, chosen]) => !chosen.length || [textOf(column)].flat().some((x) => chosen.includes(x))),
    active: Object.values(values).some((v) => v.length),
    clearColumn: (column) => setValues((v) => ({ ...v, [column]: [] })),
    setColumn: (column, chosen) => setValues((v) => ({ ...v, [column]: chosen })),
    setHidden: hide,
    showAll: () => hide([]),
    clear: () => setValues({}),
  };
}

// The distinct values the rows show in a column, sorted.
export const valuesOf = (rows, textOf) =>
  [...new Set(rows.flatMap((row) => [textOf(row)].flat()))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const flip = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

// What is ticked in a list takes effect only with OK.
function Answer({ onOk, onCancel }) {
  const { t } = useI18n();
  return (
    <div className="filter-answer">
      <button type="button" onClick={onCancel}>{t("common.cancel")}</button>
      <button type="button" className="ok" onClick={onOk}>{t("common.ok")}</button>
    </div>
  );
}

const Box = ({ checked, onChange, label }) => (
  <label><input type="checkbox" checked={checked} onChange={onChange} /> {label}</label>
);
const Reset = ({ label, onClick, disabled }) => (
  <button type="button" className="filter-reset" aria-label={label} title={label} onClick={onClick} disabled={disabled}>×</button>
);

// The reader's own views of a table. A view is the set of columns they want to see: "+" asks for a name and
// the columns, and the list beside it switches between them.
export function SavedViews({ filters, columns }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false); // the list is built only while the menu is open
  const [find, setFind] = useState("");
  const [draft, setDraft] = useState(null); // { name, hidden } of the view being added; null while not adding
  const [confirm, confirmDialog] = useConfirm();
  const picker = useRef(null);
  const close = () => { picker.current.open = false; setOpen(false); };
  const wanted = find.trim().toLocaleLowerCase();
  const found = filters.views.filter((v) => v.name.toLocaleLowerCase().includes(wanted));
  const choose = (hidden, name) => { filters.applyView(hidden, name); close(); };
  const save = async (e) => {
    e.preventDefault();
    const name = draft.name.trim();
    if (!name) return;
    const { hidden } = draft;
    setDraft(null);
    if (filters.views.some((v) => v.name === name) && !(await confirm(name, t("views.confirmReplace"), t("common.save")))) return;
    filters.saveView(name, hidden);
    filters.applyView(hidden, name);
  };
  const remove = async (view) => {
    if (await confirm(view.name, t("views.confirmDelete"))) filters.removeView(view.name);
  };
  return (
    <span className="saved-views">
      <details className="col-picker" ref={picker}>
        <summary onClick={() => { setFind(""); setOpen(!picker.current.open); }}><Icon name="columns" />{filters.current ?? t("views.title")} ▾</summary>
        {open && <div className="col-picker-menu filter-menu views-menu" role="group" aria-label={t("views.title")}>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("views.search")} aria-label={t("views.search")} />
          <ul>
            {!wanted && <li><button type="button" className="view-apply" aria-pressed={!filters.current && !filters.hidden.length} onClick={() => choose([])}>{t("views.all")}</button></li>}
            {found.map((v) => (
              <li key={v.name}>
                <button type="button" className="view-apply" aria-pressed={filters.current === v.name} onClick={() => choose(v.hidden ?? [], v.name)}>{v.name}</button>
                <Reset label={`${t("views.delete")}: ${v.name}`} onClick={() => remove(v)} />
              </li>
            ))}
          </ul>
          {wanted && found.length === 0 && <p className="muted">{t("views.noMatch")}</p>}
        </div>}
      </details>
      <button type="button" className="view-add" aria-haspopup="dialog" aria-label={t("views.add")} title={t("views.add")} onClick={() => { close(); setDraft({ name: "", hidden: filters.hidden }); }}><Icon name="plus" /></button>
      {draft && (
        <Modal title={t("views.add")} onClose={() => setDraft(null)}>
          <form onSubmit={save} className="form-grid">
            <label><span>{t("views.name")}</span><input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} maxLength={60} required /></label>
            <fieldset className="view-columns">
              <legend>{t("views.columns")}</legend>
              {columns.map(([id, label]) => <Box key={id} checked={!draft.hidden.includes(id)} onChange={() => setDraft({ ...draft, hidden: flip(draft.hidden, id) })} label={label} />)}
            </fieldset>
            <div className="modal-actions">
              <button type="button" onClick={() => setDraft(null)}>{t("common.cancel")}</button>
              <button className="primary" type="submit">{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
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
  const [draft, setDraft] = useState([]); // what is ticked, before OK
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
    setDraft(chosen);
    setAt(at ? null : { top: box.bottom + 4, left: Math.max(8, Math.min(box.left, window.innerWidth - 260)) });
  };
  return (
    <span className="th-filter">
      <button type="button" ref={button} className={chosen.length ? "th-filter-open on" : "th-filter-open"} aria-expanded={!!at}
        aria-label={`${t("filter.title")}: ${label}`} title={`${t("filter.title")}: ${label}`} onClick={open}>
        <Icon name="filter" size={13} />
        {chosen.length > 0 && <b className="th-filter-count" aria-hidden="true">{chosen.length}</b>}
      </button>
      {chosen.length > 0 && <Reset label={`${t("filter.clear")}: ${label}`} onClick={() => filters.clearColumn(id)} />}
      {at && createPortal(
        <div ref={list} className="col-picker-menu filter-menu column-menu" role="group" aria-label={label} style={at}>
          <input type="search" aria-label={t("filter.search")} placeholder={t("filter.search")} value={q} onChange={(e) => setQ(e.target.value)} />
          {values.filter((v) => v.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase())).map((v) => (
            <Box key={v} checked={draft.includes(v)} onChange={() => setDraft(flip(draft, v))} label={v} />
          ))}
          <Answer onCancel={() => setAt(null)} onOk={() => { filters.setColumn(id, draft); setAt(null); }} />
        </div>,
        document.body
      )}
    </span>
  );
}
