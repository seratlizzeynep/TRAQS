import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { del, get, patch, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import LeftNav from "../components/LeftNav.jsx";
import { useI18n } from "../i18n.jsx";
import { lastProject } from "../nav.js";

const RING = 2 * Math.PI * 62;
const LEVELS = ["UR", "SR", "SW"];
const percentOf = (part, all) => (all ? Math.round((part / all) * 100) : 0);
const sameDay = (a, b) => a.toDateString() === b.toDateString();

// The seven days of the running week, Monday first.
function week() {
  const monday = new Date();
  monday.setHours(12, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getTime() + i * 86400000));
}

function Card({ title, sub, side, children }) {
  return (
    <div className="home-card">
      <div className="home-card-head">
        <div><h2>{title}</h2><p>{sub}</p></div>
        {side}
      </div>
      {children}
    </div>
  );
}

// Start screen: the user's projects, their to-do list, this week's changes and the requirement levels.
export default function Home() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [todos, setTodos] = useState([]);
  const [title, setTitle] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    get("/home").then((d) => current && setData(d)).catch(() => current && setFailed(true));
    get("/todos").then((l) => current && setTodos(Array.isArray(l) ? l : [])).catch(() => {});
    return () => { current = false; };
  }, []);

  const change = (request) => request.then((l) => { setTodos(l); return true; }).catch(() => { setFailed(true); return false; });
  const add = async (e) => {
    e.preventDefault();
    if (title.trim() && (await change(post("/todos", { title: title.trim() })))) setTitle("");
  };

  const projects = data?.projects ?? [];
  const approvals = data?.approvals ?? [];
  const nameOf = (id) => projects.find((p) => p.id === id)?.name;
  const current = projects.find((p) => String(p.id) === lastProject()) ?? projects[0];
  const left = approvals.length + todos.filter((x) => !x.done).length;

  const now = new Date();
  const days = week();
  const counts = days.map((d) => (data?.activity ?? []).filter((at) => sameDay(new Date(at), d)).length);
  const most = Math.max(...counts, 1);

  const total = LEVELS.reduce((sum, l) => sum + (data?.levels?.[l] ?? 0), 0);
  let before = 0;
  const [first] = (user?.full_name || user?.username || "").split(" ");
  const greeting = t(now.getHours() < 12 ? "home.morning" : now.getHours() < 18 ? "home.day" : "home.evening");

  return (
    <>
      <section className="app-banner home-banner">
        <div>
          <p className="home-date">{now.toLocaleDateString(lang, { day: "numeric", month: "long", year: "numeric" })} • {now.toLocaleDateString(lang, { weekday: "long" })}</p>
          <h1>{greeting}, {first}</h1>
          {data && <p className="home-summary">{t("home.summaryTasks")} <b>{left}</b>. {t("home.summaryApprovals")} <b>{approvals.length}</b>.</p>}
        </div>
        <span className="app-emblem" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="46" height="46" fill="none" stroke="currentColor" strokeWidth="1.3">
            <circle cx="32" cy="32" r="27" strokeDasharray="2 3" />
            <path d="M32 10l19 11v22L32 54 13 43V21z" opacity=".55" />
            <circle cx="32" cy="32" r="19" />
            <path d="M23 24h18M32 24v18" strokeWidth="2.6" />
          </svg>
        </span>
      </section>
      <div className="project-area">
        {current && <LeftNav projectId={String(current.id)} />}
        <div className="content home">
          {failed && <p role="alert" className="error">{t("common.error")}</p>}
          <div className="home-column">
            <Card title={t("home.projects")} sub={t("home.projectsSub")} side={<Link className="home-all" to="/projects">{t("home.all")} →</Link>}>
              {data === null ? (!failed && <p>{t("common.loading")}</p>) : projects.length === 0 ? <p className="muted">{t("projects.empty")}</p> : (
                <ul className="home-projects">
                  {projects.map((p) => {
                    const share = percentOf(p.validated, p.requirements);
                    return (
                      <li key={p.id}>
                        <div className="home-row"><Link to={`/projects/${p.id}/modules`}>{p.name}</Link><span className="home-chip">%{share}</span></div>
                        <div className="home-bar" role="progressbar" aria-label={p.name} aria-valuenow={share} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${share}%` }} /></div>
                        <div className="home-row home-meta">
                          <span>{p.modules} {t("home.modules")} • {p.requirements} {t("home.requirements")}</span>
                          {p.updated_at && <span>{t("home.updated")}: {new Date(p.updated_at).toLocaleDateString(lang)}</span>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
            <Card title={t("home.activity")} sub={t("home.activitySub")} side={<span className="home-chip">{t("home.thisWeek")}</span>}>
              <ul className="home-week">
                {days.map((d, i) => (
                  <li key={d.getDay()} className={sameDay(d, now) ? "today" : undefined} title={`${d.toLocaleDateString(lang)}: ${counts[i]}`}>
                    <span className="home-column-bar"><em>{counts[i] || ""}</em><i style={{ height: `${(counts[i] / most) * 80}%` }} /></span>
                    <span>{d.toLocaleDateString(lang, { weekday: "short" })}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <div className="home-column">
            <Card title={t("home.todos")} sub={t("home.todosSub")} side={<span className="home-chip">{left} {t("home.left")}</span>}>
              <form className="home-add" onSubmit={add}>
                <input aria-label={t("home.newTask")} placeholder={t("home.newTask")} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
                <button type="submit">{t("home.add")}</button>
              </form>
              <ul className="home-tasks">
                {approvals.map((a) => (
                  <li key={`a${a.object_id}`}>
                    <span className="home-go" aria-hidden="true">→</span>
                    <div>
                      <Link to={`/projects/${a.project_id}/objects/${a.object_id}`}>{t("home.approve")}: {a.display_id} {a.heading}</Link>
                      <span className="home-chip">{nameOf(a.project_id)}</span>
                    </div>
                  </li>
                ))}
                {todos.map((x) => (
                  <li key={x.id} className={x.done ? "done" : undefined}>
                    <input type="checkbox" aria-label={x.title} checked={x.done} onChange={() => change(patch(`/todos/${x.id}`, { done: !x.done }))} />
                    <div><span className="home-task">{x.title}</span><span className="home-chip">{t("home.general")}</span></div>
                    <button type="button" className="home-remove" aria-label={`${t("common.delete")}: ${x.title}`} title={t("common.delete")} onClick={() => change(del(`/todos/${x.id}`))}>×</button>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={t("home.levels")} sub={t("home.levelsSub")}>
              <div className="home-levels">
                <svg viewBox="0 0 160 160" width="160" height="160" role="img" aria-label={`${total} ${t("home.requirements")}`}>
                  <circle cx="80" cy="80" r="62" />
                  {total > 0 && LEVELS.map((l) => {
                    const length = (RING * (data.levels[l] ?? 0)) / total;
                    const start = before;
                    before += length;
                    return length > 0 && <circle key={l} className={l} cx="80" cy="80" r="62" strokeDasharray={`${length} ${RING - length}`} strokeDashoffset={-start} transform="rotate(-90 80 80)" />;
                  })}
                  <text x="80" y="80" textAnchor="middle">{total}</text>
                  <text className="small" x="80" y="100" textAnchor="middle">{t("home.total")}</text>
                </svg>
                <ul>
                  {LEVELS.map((l) => (
                    <li key={l}><s className={l} /><span>{t(`modules.level.${l}`)}</span><b>{data?.levels?.[l] ?? 0} (%{percentOf(data?.levels?.[l] ?? 0, total)})</b></li>
                  ))}
                </ul>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
