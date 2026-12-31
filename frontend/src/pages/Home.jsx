import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";

const total = (p) => p.validated + p.not_reviewed + p.rejected;
const percent = (p) => (total(p) === 0 ? 0 : Math.round((p.validated / total(p)) * 100));

// the four figures of what needs attention, and the screen where each is dealt with
const PARTS = [
  ["untested", "untested", "requirements"],
  ["not_reviewed", "waiting", "requirements"],
  ["suspect", "suspect", "traceability"],
  ["failed", "failed", "tests"],
];

const ago = (at, lang) => {
  const minutes = Math.round((Date.parse(at) - Date.now()) / 60000);
  const [value, unit] = Math.abs(minutes) < 60 ? [minutes, "minute"] : Math.abs(minutes) < 1440 ? [Math.round(minutes / 60), "hour"] : [Math.round(minutes / 1440), "day"];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" }).format(value, unit);
};

const FLOW = ["requirements", "tests", "links", "approved"];

// how many of each part the page shows before "show all"
const SHORT = 3;

// The first screen after signing in: what needs attention, how much there is
// altogether, the projects, what is waiting for this user and what the team did last.
export default function Home() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [projects, setProjects] = useState(null);
  const [more, setMore] = useState(null);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState("");
  const [open, setOpen] = useState({});
  const cut = (key, list) => (open[key] ? list : list.slice(0, SHORT));
  const showAll = (key, list) => list.length > SHORT && (
    <button type="button" className="lx-more" aria-expanded={!!open[key]} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>
      {open[key] ? t("home.showLess") : `${t("home.showAll")} (${list.length})`}
    </button>
  );

  useEffect(() => {
    let current = true;
    get("/me/overview").then((l) => current && setProjects(Array.isArray(l) ? l : [])).catch(() => current && setFailed(true));
    get("/me/home").then((r) => current && r?.totals && setMore(r)).catch(() => current && setFailed(true));
    return () => { current = false; };
  }, []);

  const name = user.full_name?.trim().split(/\s+/)[0] || user.username.charAt(0).toLocaleUpperCase(lang) + user.username.slice(1);
  const today = new Date();
  const all = projects ?? [];
  const sum = (key) => all.reduce((n, p) => n + p[key], 0);
  const across = (key) => t("home.inProjects").replace("{n}", all.filter((p) => p[key] > 0).length);
  const most = (key) => [...all].sort((a, b) => b[key] - a[key]).find((p) => p[key] > 0);
  // the project that has most of it; a figure of nothing still leads to the screen, if there is a project
  const where = (key, screen) => {
    const project = most(key) ?? all[0];
    return project ? `/projects/${project.id}/${screen}` : "/projects";
  };
  // with no project there is nowhere for the wheel and the figures to lead
  const empty = projects !== null && all.length === 0;
  const shown = all.filter((p) => p.name.toLocaleLowerCase(lang).includes(find.trim().toLocaleLowerCase(lang)));
  // what failed first, then what was rejected, then what has no test
  const urgent = [...shown].sort((a, b) => b.failed - a.failed || b.rejected - a.rejected || b.untested - a.untested);

  return (
    <section className="home lx">
      <header className="lx-hero">
        <div className="lx-hello">
          <h1>{t("home.hello").replace("{name}", name)}</h1>
          <p className="lx-title">{t("home.headline")}<i>{t("home.headlineAccent")}</i></p>
          <p className="lx-date"><time dateTime={today.toLocaleDateString("sv")}>{today.toLocaleDateString(lang, { day: "numeric", month: "long", weekday: "long" })}</time></p>
          {projects !== null && <Link className="lx-cta" to="/projects">{t(empty ? "home.createProject" : "home.openProjects")}</Link>}
        </div>
        <img className="lx-seal" src="/brand.jpg" alt="" draggable="false" />
        <svg className="lx-arcs" viewBox="0 0 1440 240" preserveAspectRatio="none" aria-hidden="true">
          <path d="M620 240C820 190 900 40 1100 0H1190C1010 60 930 200 760 240Z" />
          <path d="M880 240C1080 200 1260 160 1440 60V150C1300 210 1150 230 1030 240Z" />
        </svg>
        <svg className="lx-wave" viewBox="0 0 1440 80" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="lx-gold" x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#8f7a4c" /><stop offset="0.18" stopColor="#cdb98a" /><stop offset="0.34" stopColor="#fffbef" /><stop offset="0.5" stopColor="#c4ae7c" /><stop offset="0.66" stopColor="#f3e9cc" /><stop offset="0.8" stopColor="#fffbef" /><stop offset="1" stopColor="#9a8556" />
            </linearGradient>
          </defs>
          <path className="fill" d="M0 30C140 14 260 8 380 10C640 14 860 62 1100 62C1250 62 1350 44 1440 28V80H0Z" />
          <path className="line" stroke="url(#lx-gold)" d="M0 30C140 14 260 8 380 10C640 14 860 62 1100 62C1250 62 1350 44 1440 28" />
        </svg>
      </header>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}

      <div className="lx-block">
        <div className="lx-headrow">
          <h2 className="lx-heading">{t("home.attention")} <i>{t("home.attentionAccent")}</i></h2>
          <i className="lx-rule" aria-hidden="true" />
        </div>
        {empty && <p className="lx-note">{t("home.noProjectYet")}</p>}
        {/* each figure leads where it is dealt with */}
        <div className="lx-tiles">
          {PARTS.map(([key, label, screen]) => (
            <Link key={key} className={`lx-tile${empty ? " off" : ""}`} aria-disabled={empty || undefined} tabIndex={empty ? -1 : undefined} to={where(key, screen)}>
              <b>{sum(key)}</b>
              <span>{t(`home.figure.${label}`)}</span>
              <small>{across(key)}</small>
              <em>{empty ? "\u00a0" : `${t(`home.go.${label}`)}`}</em>
            </Link>
          ))}
        </div>
      </div>

      {more && (
        <ol className="lx-flow" aria-label={t("home.flow")}>
          {FLOW.map((key) => (
            <li key={key}><b>{more.totals[key]}</b>{t(`home.total.${key}`)}</li>
          ))}
        </ol>
      )}

      <div className="lx-lists">
          <section className="lx-mine">
            <h2>{t("home.projects")}<Link className="lx-all" to="/projects">{t("home.allProjects")}</Link></h2>
            <label className="list-search">
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("home.search")} aria-label={t("home.search")} />
            </label>
            {projects === null ? (!failed && <p className="muted">{t("common.loading")}</p>) : shown.length === 0 ? <p className="muted">{t(all.length === 0 ? "home.noOwnProjects" : "home.noProjects")}</p> : (
              <ul>
                {(find.trim() ? urgent : cut("projects", urgent)).map((p) => (
                  <li key={p.id}>
                    <Link className="lx-row" to={`/projects/${p.id}/modules`} aria-label={`${t("modules.open")}: ${p.name}`}>
                      <b>{p.name}</b>
                      <span className="lx-bar" aria-hidden="true"><i style={{ width: `${percent(p)}%` }} /></span>
                      <small>{total(p) === 0 ? "\u2014" : t("home.approved").replace("{n}", percent(p))}</small>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {!find.trim() && showAll("projects", urgent)}
          </section>
      {more && (
        <>
          <section>
            <h2>{t("home.waiting")}</h2>
            {more.waiting.length === 0 ? <p className="muted">{t("home.nothingWaiting")}</p> : (
              <ul>
                {cut("waiting", more.waiting).map((w) => (
                  <li key={`${w.kind}-${w.id}`}>
                    <code>{w.display_id}</code>
                    <span>{w.heading}<small>{t(`home.why.${w.kind}`)} · {w.project_name}</small></span>
                    <Link to={`/projects/${w.project_id}/objects/${w.id}`} aria-label={`${t("home.open")}: ${w.display_id}`}>{t("home.open")}</Link>
                  </li>
                ))}
              </ul>
            )}
            {showAll("waiting", more.waiting)}
          </section>
          <section>
            <h2>{t("home.activity")}</h2>
            {more.activity.length === 0 ? <p className="muted">{t("home.noActivity")}</p> : (
              <ul>
                {cut("activity", more.activity).map((a) => (
                  <li key={`${a.kind}-${a.at}-${a.subject}`}>
                    {/* the whole row leads to the entry; an uploaded document to the screen it was uploaded on */}
                    <Link className="lx-row" to={`/projects/${a.project_id}/${a.object_id ? `objects/${a.object_id}` : "intake"}`}>
                    <b>{a.actor}</b>
                    <span>
                      <span>{t(`home.did.${a.kind}`).replace("{x}", a.subject)}</span>
                      <small>{a.project_name} · <time dateTime={a.at}>{ago(a.at, lang)}</time></small>
                    </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {showAll("activity", more.activity)}
          </section>
        </>
      )}
      </div>
    </section>
  );
}
