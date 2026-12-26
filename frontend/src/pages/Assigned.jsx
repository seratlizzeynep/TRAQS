import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import Panel from "../components/Panel.jsx";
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

  useEffect(() => {
    let current = true;
    (async () => {
      const modules = (await get(`/projects/${projectId}/modules`)) ?? [];
      const lists = await Promise.all(modules.map(async (m) => ({ ...m, objects: (await get(`/modules/${m.id}/objects?flat=true`)) ?? [] })));
      if (current) setData(lists);
    })().catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [projectId]);

  const mine = (data ?? []).filter((m) => m.assignees?.some((a) => a.id === user?.id));
  const approvals = (data ?? []).flatMap((m) => m.objects).flatMap((o) => {
    const vote = o.approvals?.find((a) => a.user_id === user?.id)?.vote;
    return vote ? [{ ...o, vote }] : [];
  }).sort((a, b) => (a.vote === "not_reviewed" ? 0 : 1) - (b.vote === "not_reviewed" ? 0 : 1) || a.display_id.localeCompare(b.display_id));
  const link = (o) => (
    <><Link to={`/projects/${projectId}/objects/${o.id}`}>{o.display_id}</Link> <strong>{o.heading}</strong></>
  );

  return (
    <section>
      <h1 className="screen-title on-banner">{t("nav.assigned")}</h1>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      {data === null ? (!failed && <p>{t("common.loading")}</p>) : (
        <div className="board">
          <div className="board-col">
            <Panel id="my-modules" title={t("assigned.modules")}>
              {mine.length === 0 ? <span className="muted">{t("assigned.noModules")}</span> : mine.map((m) => (
                <div key={m.id} className="assigned-module">
                  <h3><Icon name="layers" /><Link to={`/projects/${projectId}/modules/${m.id}`}>{m.name}</Link></h3>
                  <ul>
                    {m.objects.filter(isPart).map((o) => <li key={o.id}><Icon name="cube" />{link(o)}</li>)}
                  </ul>
                </div>
              ))}
            </Panel>
          </div>
          <div className="board-col">
            <Panel id="my-approvals" title={t("assigned.approvals")}>
              {approvals.length === 0 ? <span className="muted">{t("assigned.noApprovals")}</span> : (
                <ul className="assigned-votes">
                  {approvals.map((o) => (
                    <li key={o.id}>
                      <span>{link(o)}</span>
                      <span className={o.vote === "not_reviewed" ? "badge yellow" : o.vote === "rejected" ? "badge red" : "badge purple"}>{t(`assigned.vote.${o.vote}`)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </section>
  );
}
