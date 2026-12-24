import { useEffect, useState } from "react";
import { get, post, put } from "../api.js";
import Modal from "../components/Modal.jsx";
import { useI18n } from "../i18n.jsx";
import { REQUIREMENT_LEVELS } from "../nav.js";

// What can be assigned on each kind of page: the link type, whether this object is its source,
// and which objects are offered. A part is satisfying a requirement; a test case verifies both.
const isPartEntry = (o) => o.attributes?.level === "DI" || (!o.attributes?.level && o.display_id?.startsWith("NSN-"));
const requirement = (o) => REQUIREMENT_LEVELS.includes(o.attributes?.level);
const test = (o) => o.attributes?.level === "TC";
export const ASSIGNABLE = {
  part: { requirements: { type: "Satisfies", out: true, offer: requirement }, tests: { type: "Verifies", out: false, offer: test } },
  requirement: { parts: { type: "Satisfies", out: false, offer: isPartEntry }, tests: { type: "Verifies", out: false, offer: test } },
  test: { requirements: { type: "Verifies", out: true, offer: requirement }, parts: { type: "Verifies", out: true, offer: isPartEntry } },
};

// the links of this object that are assignments of one kind
export const assignedLinks = (page, kind, obj, links) => {
  const { type, out, offer } = ASSIGNABLE[page][kind];
  return links.filter((l) => {
    if (l.type !== type || (out ? l.source_id : l.target_id) !== obj.id) return false;
    // one link type can lead to requirements and to parts: tell them apart by the other end
    const other = (out ? l.target : l.source)?.display_id ?? "";
    if (page !== "test") return true;
    return kind === "parts" ? other.startsWith("NSN-") : !other.startsWith("NSN-");
  });
};

// Pop-up with a searchable, scrolling list; any number of entries can be assigned at once.
export default function AssignDialog({ page, kind, obj, projectId, links, onClose, onDone }) {
  const { t } = useI18n();
  const { type, out, offer } = ASSIGNABLE[page][kind];
  const [entries, setEntries] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    (async () => {
      const modules = (await get(`/projects/${projectId}/modules`)) ?? [];
      const lists = await Promise.all(modules.map((m) => get(`/modules/${m.id}/objects?flat=true`)));
      const found = lists.flat().filter((o) => o && o.id !== obj.id && offer(o));
      if (current) setEntries(found.sort((a, b) => a.display_id.localeCompare(b.display_id)));
    })().catch(() => current && setEntries([]));
    return () => { current = false; };
  }, [projectId, obj.id, offer]);

  const assigned = new Set(links.filter((l) => l.type === type && (out ? l.source_id : l.target_id) === obj.id).map((l) => (out ? l.target_id : l.source_id)));
  const open = (entries ?? []).filter((e) => !assigned.has(e.id));
  const shown = open.filter((e) => `${e.display_id} ${e.heading}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const assign = async (e) => {
    e.preventDefault();
    setError("");
    try {
      // the link rules need to know which objects are parts
      const byId = new Map(entries.map((x) => [x.id, x]));
      for (const id of chosen) {
        for (const o of [obj, byId.get(id)]) if (!o.attributes?.level && isPartEntry(o)) await put(`/objects/${o.id}/attributes`, { level: "DI" });
        const [source, target] = out ? [obj.id, id] : [id, obj.id];
        await post(`/objects/${source}/links`, { target_id: target, type });
      }
      onClose();
    } catch (err) {
      setError(`${t("link.rejected")} ${err.message}`);
    }
    await onDone();
  };

  return (
    <Modal title={t(`assign.${kind}`)} wide onClose={onClose}>
      <form onSubmit={assign} className="form-grid assign-form">
        {error && <p role="alert" className="error">{error}</p>}
        <input type="search" aria-label={t("assign.search")} placeholder={t("assign.search")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="pick-list" role="group" aria-label={t(`items.${kind}`)}>
          {entries === null ? <span className="muted">{t("common.loading")}</span> : shown.length === 0 ? (
            <span className="muted">{t(open.length ? "search.none" : entries.length ? "assign.all" : `assign.none.${kind}`)}</span>
          ) : shown.map((r) => (
            <label key={r.id} className="check">
              <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} />
              <span><code>{r.display_id}</code> {r.heading}</span>
              <span className="badge purple">{r.attributes?.test_type && kind === "tests" ? t(`testtype.${r.attributes.test_type}`) : r.attributes?.level ?? "DI"}</span>
            </label>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button className="primary" type="submit" disabled={!chosen.length}>{t("assign.submit")}{chosen.length ? ` (${chosen.length})` : ""}</button>
        </div>
      </form>
    </Modal>
  );
}
