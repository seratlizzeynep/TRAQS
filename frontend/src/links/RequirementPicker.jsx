import { useEffect, useState } from "react";
import { get, post, put } from "../api.js";
import { useI18n } from "../i18n.jsx";
import { REQUIREMENT_LEVELS } from "../nav.js";

// Choose any number of the project's requirements and assign them to a part ("Satisfies").
export default function RequirementPicker({ obj, projectId, links, onDone }) {
  const { t } = useI18n();
  const [requirements, setRequirements] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    (async () => {
      const modules = (await get(`/projects/${projectId}/modules`)) ?? [];
      const lists = await Promise.all(modules.map((m) => get(`/modules/${m.id}/objects?flat=true`)));
      const found = lists.flat().filter((o) => REQUIREMENT_LEVELS.includes(o?.attributes?.level));
      if (current) setRequirements(found.sort((a, b) => a.display_id.localeCompare(b.display_id)));
    })().catch(() => current && setRequirements([]));
    return () => { current = false; };
  }, [projectId]);

  const assigned = new Set(links.filter((l) => l.type === "Satisfies" && l.source_id === obj.id).map((l) => l.target_id));
  const open = (requirements ?? []).filter((r) => !assigned.has(r.id));
  const toggle = (id) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c, id]));

  const assign = async (e) => {
    e.preventDefault();
    setError("");
    try {
      // the link rules need to know that the source is a part
      if (!obj.attributes?.level) await put(`/objects/${obj.id}/attributes`, { level: "DI" });
      for (const id of chosen) await post(`/objects/${obj.id}/links`, { target_id: id, type: "Satisfies" });
      setChosen([]);
    } catch (err) {
      setError(`${t("link.rejected")} ${err.message}`);
    }
    await onDone();
  };

  return (
    <form onSubmit={assign} className="req-picker">
      {error && <p role="alert" className="error">{error}</p>}
      <fieldset>
        <legend>{t("link.assignReqs")}</legend>
        {requirements === null ? <span className="muted">{t("common.loading")}</span> : open.length === 0 ? (
          <span className="muted">{t(requirements.length ? "link.allAssigned" : "modules.noReqs")}</span>
        ) : open.map((r) => (
          <label key={r.id} className="check">
            <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} />
            <span><code>{r.display_id}</code> {r.heading} <span className="badge purple">{r.attributes.level}</span></span>
          </label>
        ))}
      </fieldset>
      <button className="primary" type="submit" disabled={!chosen.length}>{t("link.assign")}{chosen.length ? ` (${chosen.length})` : ""}</button>
    </form>
  );
}
