import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../i18n.jsx";
import { StatusBadge } from "../validation.jsx";
import { useDetails } from "./useDetails.js";

// A requirement or test beside the list, without leaving it.
export default function SidePanel({ projectId, object, relations, onClose }) {
  const { t } = useI18n();
  const [details] = useDetails(object.id);
  const box = useRef(null);
  useEffect(() => { box.current.focus(); }, [object.id]);
  const to = `/projects/${projectId}/objects/${object.id}`;
  const linked = (title, list = []) => (
    <>
      <h3>{title}</h3>
      {list.length === 0 ? <p className="muted">{t("details.none")}</p> : (
        <ul>{list.map((n) => (
          <li key={n.id}>
            <Link to={`/projects/${projectId}/objects/${n.id}`}>{n.display_id}</Link> {n.heading}
            {n.suspect && <> <span className="badge red">{t("detail.suspect")}</span></>}
          </li>
        ))}</ul>
      )}
    </>
  );
  return (
    <aside className="side-panel" ref={box} tabIndex={-1} aria-label={`${object.display_id} ${object.heading}`} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <header>
        <div>
          <b>{object.display_id}</b>
          <h2>{object.heading}</h2>
          <StatusBadge obj={object} />
        </div>
        <button type="button" className="side-close" aria-label={t("common.close")} title={t("common.close")} onClick={onClose}>×</button>
      </header>
      <div className="side-body">
        {object.text && <p className="prose">{object.text}</p>}
        {details?.tags.length > 0 && <div className="tag-row">{details.tags.map((x) => <span key={x} className="tag-chip">{x}</span>)}</div>}
        {details?.rationale && <><h3>{t("details.rationale")}</h3><p className="prose">{details.rationale}</p></>}
        {details?.criteria.length > 0 && (
          <>
            <h3>{t("details.criteria")} ({details.criteria.filter((c) => c.done).length}/{details.criteria.length})</h3>
            <ul className="criteria">{details.criteria.map((c, i) => <li key={i} className={c.done ? "done" : undefined}><label><input type="checkbox" checked={c.done} disabled readOnly /><span>{c.text}</span></label></li>)}</ul>
          </>
        )}
        {linked(t("details.upstream"), relations?.parents)}
        {linked(t("details.downstream"), relations?.children)}
      </div>
      <footer><Link className="open-full" to={to}>{t("details.openFull")}</Link></footer>
    </aside>
  );
}
