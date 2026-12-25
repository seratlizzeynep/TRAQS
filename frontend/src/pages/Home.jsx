import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import Panel from "../components/Panel.jsx";
import { useI18n } from "../i18n.jsx";

const SHOWN = 5; // open entries listed per project; the rest are on the project's "assigned to me" screen
const RING = 2 * Math.PI * 58;

// The entries of one project that wait for the user: those they approve and those of their modules.
async function workIn(project, userId) {
  const modules = (await get(`/projects/${project.id}/modules`)) ?? [];
  const lists = await Promise.all(modules.map(async (m) => {
    const mine = m.assignees?.some((a) => a.id === userId);
    const objects = (await get(`/modules/${m.id}/objects?flat=true`)) ?? [];
    return objects.filter((o) => mine || o.approvals?.some((a) => a.user_id === userId));
  }));
  return { ...project, items: lists.flat() };
}

const isDone = (o) => o.validation_status === "validated";

// Start screen: what is assigned to the signed-in user, how far it is, and who mentioned them.
export default function Home() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [projects, setProjects] = useState(null);
  const [notes, setNotes] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    (async () => {
      const all = (await get("/projects")) ?? [];
      const work = await Promise.all(all.map((p) => workIn(p, user?.id)));
      if (current) setProjects(work.filter((p) => p.items.length > 0));
    })().catch(() => current && setFailed(true));
    get("/notifications").then((l) => current && setNotes(Array.isArray(l) ? l : [])).catch(() => {});
    return () => { current = false; };
  }, [user?.id]);

  const items = (projects ?? []).flatMap((p) => p.items);
  const done = items.filter(isDone).length;
  const percent = items.length ? Math.round((done / items.length) * 100) : 0;
  const unread = notes.filter((n) => !n.read_at).length;
  const hour = new Date().getHours();
  const greeting = t(hour < 12 ? "home.morning" : hour < 18 ? "home.day" : "home.evening");

  return (
    <section className="home">
      <div className="page-head">
        <h1 className="screen-title">{greeting}, {user?.full_name || user?.username}</h1>
      </div>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      <dl className="home-stats">
        {[["open", items.length - done], ["done", done], ["unread", unread]].map(([key, value]) => (
          <div key={key}><dt>{t(`home.${key}`)}</dt><dd>{projects === null && key !== "unread" ? "…" : value}</dd></div>
        ))}
      </dl>
      <div className="home-columns">
        <Panel id="home-work" title={t("nav.assigned")}>
          {projects === null ? (!failed && <p>{t("common.loading")}</p>) : projects.length === 0 ? (
            <p className="muted">{t("home.nothing")}</p>
          ) : projects.map((p) => {
            const finished = p.items.filter(isDone).length;
            const open = p.items.filter((o) => !isDone(o));
            return (
              <div key={p.id} className="home-project">
                <div className="home-project-head">
                  <Link to={`/projects/${p.id}/assigned`}>{p.name}</Link>
                  <progress value={finished} max={p.items.length} aria-label={`${p.name}: ${t("home.completed")}`} />
                  <span>{finished}/{p.items.length} {t("home.completed")}</span>
                </div>
                <ul>
                  {open.slice(0, SHOWN).map((o) => (
                    <li key={o.id}>
                      <Link to={`/projects/${p.id}/objects/${o.id}`}>{o.heading || o.display_id}</Link>
                      <code>{o.display_id}</code>
                    </li>
                  ))}
                </ul>
                {open.length > SHOWN && <Link className="home-more" to={`/projects/${p.id}/assigned`}>+{open.length - SHOWN} {t("home.more")}</Link>}
              </div>
            );
          })}
        </Panel>
        <div className="home-side">
          <Panel id="home-done" title={t("home.mine")}>
            <div className="home-ring">
              <svg viewBox="0 0 150 150" width="150" height="150" role="img" aria-label={`%${percent} ${t("home.completed")}`}>
                <circle cx="75" cy="75" r="58" />
                {done > 0 && <circle className="filled" cx="75" cy="75" r="58" strokeDasharray={`${(RING * done) / items.length} ${RING}`} transform="rotate(-90 75 75)" />}
                <text x="75" y="85" textAnchor="middle">%{percent}</text>
              </svg>
              <p className="muted">{done}/{items.length} {t("home.completed")}</p>
            </div>
          </Panel>
          <Panel id="home-notes" title={t("notify.title")}>
            {notes.length === 0 ? <p className="muted">{t("notify.none")}</p> : (
              <ul className="home-notes">
                {notes.slice(0, SHOWN).map((n) => (
                  <li key={n.id} className={n.read_at ? undefined : "unread"}>
                    <Link to={`/projects/${n.project_id}/objects/${n.object_id}`} onClick={() => !n.read_at && post("/notifications/read", { id: n.id }).catch(() => {})}>
                      <b>{projects?.find((p) => p.id === n.project_id)?.name ?? n.display_id}</b>
                      <span><b>{n.actor}</b> {t("notify.mentioned")} · {n.display_id}</span>
                      <time dateTime={n.created_at}>{new Date(n.created_at).toLocaleString(lang)}</time>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </section>
  );
}
