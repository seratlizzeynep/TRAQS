import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";

// Where the object comes from and what covers it, with a small picture of the two.
export default function TraceColumn({ projectId, object }) {
  const { t } = useI18n();
  const [rel, setRel] = useState(null);
  useEffect(() => {
    let current = true;
    setRel(null);
    get(`/projects/${projectId}/relations`).then((r) => current && setRel({ parents: r?.[object.id]?.parents ?? [], children: r?.[object.id]?.children ?? [] })).catch(() => {});
    return () => { current = false; };
  }, [projectId, object.id, object.text, object.heading]);
  if (!rel) return null;
  const suspects = [...rel.parents, ...rel.children].filter((n) => n.suspect);
  const list = (title, items) => (
    <>
      <h3>{title} <span>{items.length}</span></h3>
      {items.length === 0 ? <p className="muted">{t("details.none")}</p> : (
        <ul>{items.map((n) => (
          <li key={n.id}>
            {n.level && <span className={`lv-chip lv-${n.level}`}>{n.level}</span>}
            <Link to={`/projects/${projectId}/objects/${n.id}`}><b>{n.display_id}</b> {n.heading}</Link>
          </li>
        ))}</ul>
      )}
    </>
  );
  const chip = (n) => <span key={n.id} className={n.suspect ? "suspect" : undefined}>{n.display_id}</span>;
  return (
    <div className="trace-column">
      {list(t("details.upstream"), rel.parents)}
      {list(t("details.downstream"), rel.children)}
      {suspects.length > 0 && (
        <p className="suspect-box"><b>{t("details.suspectLink")}</b>{suspects.map((n) => n.display_id).join(", ")} — {t("details.suspectWhy")}</p>
      )}
      {(rel.parents.length > 0 || rel.children.length > 0) && (
        <div className="mini-graph" aria-hidden="true">
          <div>{rel.parents.map(chip)}</div>
          <i />
          <div><span className="current">{object.display_id}</span></div>
          <i />
          <div>{rel.children.map(chip)}</div>
        </div>
      )}
    </div>
  );
}
