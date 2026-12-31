import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";
import { StatusBadge } from "../validation.jsx";

// The listed requirements written out one after another, as a specification is read.
export default function DocumentView({ projectId, rows }) {
  const { t } = useI18n();
  const [details, setDetails] = useState({});
  const [error, setError] = useState(false);
  useEffect(() => {
    let current = true;
    get(`/projects/${projectId}/details`).then((d) => current && setDetails(d ?? {})).catch(() => current && setError(true));
    return () => { current = false; };
  }, [projectId]);
  return (
    <div className="card document">
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {rows.length === 0 && <p className="muted">{t("items.empty")}</p>}
      {rows.map((o) => {
        const d = details[o.id];
        return (
          <article key={o.id}>
            <h2><Link to={`/projects/${projectId}/objects/${o.id}`}>{o.display_id}</Link> {o.heading} <StatusBadge obj={o} /></h2>
            {o.text && <p className="prose">{o.text}</p>}
            {d?.rationale && <p className="prose muted"><b>{t("details.rationale")}:</b> {d.rationale}</p>}
            {d?.criteria.length > 0 && (
              <>
                <h3>{t("details.criteria")}</h3>
                <ul>{d.criteria.map((c, i) => <li key={i}>{c.done ? "☑" : "☐"} {c.text}</li>)}</ul>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
