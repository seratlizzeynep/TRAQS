import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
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
          <Link to={`/projects/${projectId}/objects/${n.id}`} onClick={onPick} className={`mm-node lv-${n.level}${n.suspect ? " suspect" : ""}`}>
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

// The same map on a page of its own, for a second browser tab.
export default function MindMapPage() {
  const { t } = useI18n();
  const { projectId, objectId } = useParams();
  const [state, setState] = useState({});
  useEffect(() => {
    let current = true;
    setState({});
    get(`/objects/${objectId}`).then((obj) => current && setState({ obj })).catch(() => current && setState({ error: true }));
    return () => { current = false; };
  }, [objectId]);
  if (state.error) return <p role="alert" className="error">{t("detail.notFound")}</p>;
  if (!state.obj) return <p>{t("common.loading")}</p>;
  return (
    <section>
      <Link className="back-link" to={`/projects/${projectId}/objects/${objectId}`}>← {t("common.back")}</Link>
      <h1 className="screen-title"><span>{t("details.mindMap")}</span><span className="title-name">{state.obj.display_id} {state.obj.heading}</span></h1>
      <MindMapView projectId={projectId} object={state.obj} />
    </section>
  );
}
