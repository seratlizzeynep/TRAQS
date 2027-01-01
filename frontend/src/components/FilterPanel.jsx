import { useEffect, useState } from "react";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

export const NO_FIND = { id: "", heading: "", text: "", owner: "", tag: "", createdFrom: "", createdTo: "", updatedFrom: "", updatedTo: "" };

// Does one entry pass what is typed and dated in the panel? `details` may be missing.
export function found(o, details, find) {
  const has = (value, wanted) => !wanted.trim() || String(value ?? "").toLocaleLowerCase().includes(wanted.trim().toLocaleLowerCase());
  const within = (iso, from, to) => {
    if (!from && !to) return true;
    if (!iso) return false;
    const day = new Date(iso).toLocaleDateString("sv"); // yyyy-mm-dd in the reader's own time
    return (!from || day >= from) && (!to || day <= to);
  };
  return has(o.display_id, find.id) && has(o.heading, find.heading) && has(o.text, find.text)
    && (!find.owner || details?.created_by === find.owner)
    && (!find.tag || (details?.tags ?? []).includes(find.tag))
    && within(details?.created_at, find.createdFrom, find.createdTo)
    && within(details?.updated_at, find.updatedFrom, find.updatedTo);
}

// The one place a list is filtered. `choices` are { id (a column), label, values, more }; nothing takes effect before "Apply".
export default function FilterPanel({ filters, find, onFind, choices, owners, tags }) {
  const { t } = useI18n();
  const chosen = () => Object.fromEntries(Object.entries(filters.values).map(([k, v]) => [k, v[0] ?? ""]));
  const [open, setOpen] = useState(false); // closed at first, so the list starts high on the page
  const [more, setMore] = useState(false);
  const [draft, setDraft] = useState(find);
  const [picks, setPicks] = useState(chosen);
  // a view that drops a column drops its filter too: the panel shows what is in force
  useEffect(() => { setPicks(chosen()); }, [filters.values]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setDraft(find); }, [find]);

  const apply = (e) => {
    e.preventDefault();
    onFind(draft);
    choices.forEach(({ id }) => filters.setColumn(id, picks[id] ? [picks[id]] : []));
  };
  const clear = () => {
    onFind(NO_FIND);
    setDraft(NO_FIND);
    setPicks({});
    filters.clear();
  };
  const count = Object.values(filters.values).filter((v) => v.length).length + Object.values(find).filter(Boolean).length;
  const active = count > 0;

  const text = (key, label, placeholder) => (
    <label key={key}><span>{label}</span><input value={draft[key]} placeholder={placeholder} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} /></label>
  );
  const select = (key, label, values, value, set) => (
    <label key={key}>
      <span>{label}</span>
      <select value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{t("quick.all")}</option>
        {values.map((v) => <option key={v} value={v}>{v}</option>)}
      </select>
    </label>
  );
  const pick = (c) => select(c.id, c.label, c.values, picks[c.id] ?? "", (v) => setPicks({ ...picks, [c.id]: v }));
  const range = (name, label) => (
    <fieldset key={name}>
      <legend>{label}</legend>
      {["From", "To"].map((end) => (
        <input key={end} type="date" aria-label={`${label}: ${t(`panel.${end.toLowerCase()}`)}`} value={draft[`${name}${end}`]} onChange={(e) => setDraft({ ...draft, [`${name}${end}`]: e.target.value })} />
      ))}
    </fieldset>
  );

  return (
    <form className="filter-panel" onSubmit={apply}>
      <button type="button" className="filter-panel-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="filter" /><span>{t("panel.title")}</span>{count > 0 && <em aria-hidden="true">{count}</em>}<i aria-hidden="true" />
      </button>
      <div hidden={!open}>
        <div className="filter-panel-grid">
          {text("id", t("col.id"), "REQ-0001")}
          {text("heading", t("modules.objectHeading"), t("panel.keyword"))}
          {text("text", t("panel.text"), t("panel.keyword"))}
          {choices.filter((c) => !c.more).map(pick)}
          {select("owner", t("panel.owner"), owners, draft.owner, (v) => setDraft({ ...draft, owner: v }))}
          {select("tag", t("panel.tag"), tags, draft.tag, (v) => setDraft({ ...draft, tag: v }))}
          {range("created", t("quick.createdAt"))}
          {range("updated", t("quick.updatedAt"))}
          {more && choices.filter((c) => c.more).map(pick)}
        </div>
        <div className="filter-panel-foot">
          <button type="button" className="clear-filters" onClick={clear} disabled={!active}>{t("filter.clearAll")}</button>
          <button type="button" className="filter-panel-more" aria-expanded={more} onClick={() => setMore(!more)}>{t(more ? "panel.less" : "panel.more")}</button>
          <button type="submit" className="filter-panel-apply">{t("panel.apply")}</button>
        </div>
      </div>
    </form>
  );
}
