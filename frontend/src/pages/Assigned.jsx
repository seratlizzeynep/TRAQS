import { useCallback, useEffect, useState } from "react";
import { useChanged } from "../changed.js";
import { Link, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import { useI18n } from "../i18n.jsx";
import { isPart } from "../nav.js";

// What waits for the signed-in user in a project: the modules they are responsible for and the
// entries they were chosen to approve.
export default function Assigned() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { projectId } = useParams();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0); // raised when the window over the page changes something
  useChanged(useCallback(() => setVersion((n) => n + 1), []));

  useEffect(() => {
    let current = true;
    (async () => {
      const modules = (await get(`/projects/${projectId}/modules`)) ?? [];
      const lists = await Promise.all(modules.map(async (m) => ({ ...m, objects: (await get(`/modules/${m.id}/objects?flat=true`)) ?? [] })));
      if (current) setData(lists);
    })().catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [projectId, version]);

  const mine = (data ?? []).filter((m) => m.assignees?.some((a) => a.id === user?.id));
  const approvals = (data ?? []).flatMap((m) => m.objects).flatMap((o) => {
    const vote = o.approvals?.find((a) => a.user_id === user?.id)?.vote;
    return vote ? [{ ...o, vote }] : [];
  }).sort((a, b) => (a.vote === "not_reviewed" ? 0 : 1) - (b.vote === "not_reviewed" ? 0 : 1) || a.display_id.localeCompare(b.display_id));
  const open = (to, label) => <Link className="module-open" to={`/projects/${projectId}/${to}`} aria-label={`${t("modules.open")}: ${label}`}>{t("modules.open")}</Link>;
  const object = (o) => <><Link to={`/projects/${projectId}/objects/${o.id}`}>{o.display_id}</Link> <strong>{o.heading}</strong></>;
  const title = (text) => <div className="ov-title"><h2>{text}</h2><span aria-hidden="true" /></div>;

  return (
    <section className="assigned">
      <h1 className="screen-title on-banner">{t("nav.assigned")}</h1>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      {data === null ? (!failed && <p>{t("common.loading")}</p>) : (
        <>
          {title(t("assigned.modules"))}
          {mine.length === 0 ? <p className="muted">{t("assigned.noModules")}</p> : (
            <ul className="module-cards">
              {mine.map((m) => (
                <li key={m.id} className="module-card">
                  <header>
                    <span className="module-no" data-word={t("modules.module")} aria-hidden="true">{String(data.indexOf(m) + 1).padStart(2, "0")}</span>
                    <strong className="module-name"><Link to={`/projects/${projectId}/modules/${m.id}`}>{m.name}</Link></strong>
                  </header>
                  <ul className="card-parts">
                    {m.objects.filter(isPart).map((o) => <li key={o.id}><Icon name="cube" /><span>{object(o)}</span></li>)}
                  </ul>
                  <footer>
                    <span className="module-nobody">{m.objects.filter(isPart).length} {t("assigned.parts")}</span>
                    {open(`modules/${m.id}`, m.name)}
                  </footer>
                </li>
              ))}
            </ul>
          )}
          {title(t("assigned.approvals"))}
          {approvals.length === 0 ? <p className="muted">{t("assigned.noApprovals")}</p> : (
            <ul className="module-cards">
              {approvals.map((o) => (
                <li key={o.id} className="module-card">
                  <header>
                    <Link className="module-no" to={`/projects/${projectId}/objects/${o.id}`}>{o.display_id}</Link>
                    <strong className="module-name">{o.heading}</strong>
                  </header>
                  <footer>
                    <span className={o.vote === "not_reviewed" ? "badge yellow" : o.vote === "rejected" ? "badge red" : "badge purple"}>{t(`assigned.vote.${o.vote}`)}</span>
                    {open(`objects/${o.id}`, o.display_id)}
                  </footer>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
