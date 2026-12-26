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
  const chosen = Object.fromEntries(Object.entries(values).filter(([, v]) => v.length));
  const same = (a, b) => JSON.stringify(Object.entries(a).map(([k, v]) => [k, [...v].sort()]).sort()) === JSON.stringify(Object.entries(b).map(([k, v]) => [k, [...v].sort()]).sort());
  return {
    values,
    hidden,
    views,
    // the saved view the table looks like now, if any
    current: views.find((v) => same({ ...v.values, "": v.hidden }, { ...chosen, "": hidden }))?.name,
    saveView: (name) => keep([...views.filter((v) => v.name !== name), { name, hidden, values: chosen }]),
    removeView: (name) => keep(views.filter((v) => v.name !== name)),
    applyView: (view) => { setValues(view.values ?? {}); hide(view.hidden ?? []); },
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

// Which columns are shown; the × shows them all again.
// `clearsFilters`: the × also drops the column filters, where there is no separate button for that
export default function ViewMenu({ filters, columns, clearsFilters = false }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(null); // the hidden columns as ticked, before OK; null while closed
  const picker = useRef(null);
  const close = () => { picker.current.open = false; setDraft(null); };
  return (
    <span className="view-filter">
      <details className="col-picker" ref={picker}>
        <summary onClick={() => setDraft(picker.current.open ? null : filters.hidden)}><Icon name="columns" />{t("filter.view")} ▾</summary>
        {draft && (
          <div className="col-picker-menu filter-menu" role="group" aria-label={t("filter.columns")}>
            {columns.map(([id, label]) => <Box key={id} checked={!draft.includes(id)} onChange={() => setDraft(flip(draft, id))} label={label} />)}
            <Answer onCancel={close} onOk={() => { filters.setHidden(draft); close(); }} />
          </div>
        )}
      </details>
      <Reset label={t("filter.resetView")} onClick={() => { filters.showAll(); if (clearsFilters) filters.clear(); }}
        disabled={!filters.hidden.length && !(clearsFilters && filters.active)} />
    </span>
  );
}

// The reader's own views of a table: a list to search and choose from, and a "+" that saves what is shown
// now under a name of the reader's choosing.
export function SavedViews({ filters }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false); // the list is built only while the menu is open
  const [find, setFind] = useState("");
  const [name, setName] = useState(null); // the name being typed for a new view; null while not adding
  const [confirm, confirmDialog] = useConfirm();
  const picker = useRef(null);
  const close = () => { picker.current.open = false; setOpen(false); };
  const wanted = find.trim().toLocaleLowerCase();
  const found = filters.views.filter((v) => v.name.toLocaleLowerCase().includes(wanted));
  const save = async (e) => {
    e.preventDefault();
    const typed = name.trim();
    if (!typed) return;
    setName(null);
    if (filters.views.some((v) => v.name === typed) && !(await confirm(typed, t("views.confirmReplace"), t("common.save")))) return;
    filters.saveView(typed);
  };
  const remove = async (view) => {
    if (await confirm(view.name, t("views.confirmDelete"))) filters.removeView(view.name);
  };
  return (
    <span className="saved-views">
      <details className="col-picker" ref={picker}>
        <summary onClick={() => { setFind(""); setOpen(!picker.current.open); }}><Icon name="checklist" />{t("views.title")} ▾</summary>
        {open && <div className="col-picker-menu filter-menu views-menu" role="group" aria-label={t("views.title")}>
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("views.search")} aria-label={t("views.search")} />
          {found.length === 0 ? <p className="muted">{t(filters.views.length ? "views.noMatch" : "views.none")}</p> : (
            <ul>
              {found.map((v) => (
                <li key={v.name}>
                  <button type="button" className="view-apply" aria-pressed={filters.current === v.name} onClick={() => { filters.applyView(v); close(); }}>{v.name}</button>
                  <Reset label={`${t("views.delete")}: ${v.name}`} onClick={() => remove(v)} />
                </li>
              ))}
            </ul>
          )}
        </div>}
      </details>
      <button type="button" className="view-add" aria-haspopup="dialog" aria-label={t("views.add")} title={t("views.add")} onClick={() => { close(); setName(""); }}><Icon name="plus" /></button>
      {name !== null && (
        <Modal title={t("views.add")} onClose={() => setName(null)}>
          <form onSubmit={save} className="form-grid">
            <label><span>{t("views.name")}</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required /></label>
            <div className="modal-actions">
              <button type="button" onClick={() => setName(null)}>{t("common.cancel")}</button>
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
