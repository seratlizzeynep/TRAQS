import { useEffect, useState } from "react";
import { get, post, put } from "../api.js";
import Modal from "../components/Modal.jsx";
import { useI18n } from "../i18n.jsx";
import { REQUIREMENT_LEVELS } from "../nav.js";

// What can be assigned to a part: the part "satisfies" requirements, test cases "verify" the part.
const KINDS = {
  requirements: { levels: REQUIREMENT_LEVELS, type: "Satisfies", ends: (part, other) => [part, other] },
  tests: { levels: ["TC"], type: "Verifies", ends: (part, other) => [other, part] },
};

// Pop-up with a searchable, scrolling list; any number of entries can be assigned at once.
export default function AssignDialog({ kind, obj, projectId, links, onClose, onDone }) {
  const { t } = useI18n();
  const { levels, type, ends } = KINDS[kind];
  const [entries, setEntries] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [q, setQ] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    (async () => {
      const modules = (await get(`/projects/${projectId}/modules`)) ?? [];
      const lists = await Promise.all(modules.map((m) => get(`/modules/${m.id}/objects?flat=true`)));
      const found = lists.flat().filter((o) => levels.includes(o?.attributes?.level));
      if (current) setEntries(found.sort((a, b) => a.display_id.localeCompare(b.display_id)));
    })().catch(() => current && setEntries([]));
    return () => { current = false; };
  }, [projectId, levels]);

  const assigned = new Set(
    links.filter((l) => l.type === type && ends(l.source_id, l.target_id)[0] === obj.id).map((l) => ends(l.source_id, l.target_id)[1])
  );
  const open = (entries ?? []).filter((e) => !assigned.has(e.id));
  const shown = open.filter((e) => `${e.display_id} ${e.heading}`.toLowerCase().includes(q.trim().toLowerCase()));
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const assign = async (e) => {
    e.preventDefault();
    setError("");
    try {
      // the link rules need to know that the object is a part
      if (!obj.attributes?.level) await put(`/objects/${obj.id}/attributes`, { level: "DI" });
      for (const id of chosen) {
        const [source, target] = ends(obj.id, id);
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
              <span className="badge purple">{kind === "tests" ? (r.attributes.test_type ? t(`testtype.${r.attributes.test_type}`) : "TC") : r.attributes.level}</span>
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
