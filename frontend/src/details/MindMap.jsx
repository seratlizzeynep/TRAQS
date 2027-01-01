import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";

// Everything above or below one object, as nested branches. A cycle is cut, never followed.
function branches(relations, id, side, path = new Set([id])) {
  return (relations[id]?.[side] ?? [])
    .filter((n) => !path.has(n.id))
    .map((n) => ({ ...n, next: branches(relations, n.id, side, new Set(path).add(n.id)) }));
}

// The object in the middle, what it comes from on the left and what follows from it on the right.
export function MindMapView({ projectId, object, onPick }) {
  const { t } = useI18n();
  const [relations, setRelations] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    get(`/projects/${projectId}/relations`).then((r) => current && setRelations(r)).catch(() => current && setError(true));
    return () => { current = false; };
  }, [projectId]);

  if (error) return <p role="alert" className="error">{t("common.error")}</p>;
  if (!relations) return <p className="muted">{t("common.loading")}</p>;
  const up = branches(relations, object.id, "parents");
  const down = branches(relations, object.id, "children");

  const list = (nodes) => (
    <ul>
      {nodes.map((n) => (
        <li key={n.id}>
          <Link to={`/projects/${projectId}/objects/${n.id}`} onClick={onPick && ((e) => onPick(e, n))} className={`mm-node lv-${n.level}${n.suspect ? " suspect" : ""}`}>
            <b>{n.display_id}</b>
            <span>{n.heading}</span>
            {n.suspect && <em>{t("detail.suspect")}</em>}
          </Link>
          {n.next.length > 0 && list(n.next)}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="mindmap" role="group" aria-label={t("details.mindMap")}>
      <div className="mm-side mm-up">
        <h3>{t("details.upstream")}</h3>
        {up.length ? list(up) : <p className="muted">{t("details.none")}</p>}
      </div>
      <div className="mm-centre">
        <div className="mm-node current"><b>{object.display_id}</b><span>{object.heading}</span></div>
      </div>
      <div className="mm-side mm-down">
        <h3>{t("details.downstream")}</h3>
        {down.length ? list(down) : <p className="muted">{t("details.none")}</p>}
      </div>
    </div>
  );
}

// The whole project: every top-level requirement with the branches under it.
export function ProjectMap({ projectId, name, tree }) {
  const { t } = useI18n();
  const list = (nodes) => (
    <ul>
      {nodes.map((n) => (
        <li key={n.id}>
          <Link to={`/projects/${projectId}/objects/${n.id}`} className={`mm-node lv-${n.level}${n.suspect ? " suspect" : ""}`}>
            <b>{n.display_id}</b>
            <span>{n.heading}</span>
          </Link>
          {n.children.length > 0 && list(n.children)}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="mindmap whole" role="group" aria-label={t("details.mindMap")}>
      <div className="mm-centre"><div className="mm-node current"><b>{name}</b></div></div>
      <div className="mm-side mm-down">{tree.length ? list(tree) : <p className="muted">{t("details.none")}</p>}</div>
    </div>
  );
}
