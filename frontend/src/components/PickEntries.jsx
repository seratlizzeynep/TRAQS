import { useState } from "react";
import { useI18n } from "../i18n.jsx";

// A search box over a scrolling list of entries; any number can be ticked.
export default function PickEntries({ label, entries, chosen, onChange, empty }) {
  const { t } = useI18n();
  const [q, setQ] = useState("");
  const shown = entries.filter((e) => `${e.display_id} ${e.heading}`.toLocaleLowerCase().includes(q.trim().toLocaleLowerCase()));
  const toggle = (id) => onChange(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  return (
    <div className="pick-entries">
      <span>{label}{chosen.length ? ` (${chosen.length})` : ""}</span>
      <input type="search" aria-label={t("assign.search")} placeholder={t("assign.search")} value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} />
      <div className="pick-list" role="group" aria-label={label}>
        {shown.length === 0 && <span className="muted">{entries.length ? t("search.none") : empty ?? t("assign.none.requirements")}</span>}
        {shown.map((e) => (
          <label key={e.id} className="check">
            <input type="checkbox" checked={chosen.includes(e.id)} onChange={() => toggle(e.id)} />
            <span><code>{e.display_id}</code> {e.heading}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
