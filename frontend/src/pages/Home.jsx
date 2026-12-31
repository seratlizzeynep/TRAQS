import Icon from "../components/Icon.jsx";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";

const total = (p) => p.validated + p.not_reviewed + p.rejected;
const percent = (p) => (total(p) === 0 ? 0 : Math.round((p.validated / total(p)) * 100));

// the four parts of the wheel: the figure, its symbol, and the screen where it is dealt with
const PARTS = [
  ["untested", "untested", "check", "requirements", "tl"],
  ["not_reviewed", "waiting", "clock", "requirements", "tr"],
  ["suspect", "suspect", "link", "traceability", "bl"],
  ["failed", "failed", "close", "tests", "br"],
];
const SYMBOLS = {
  check: "M5 12l4 4 10-10",
  clock: "M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z",
  link: "M9 15l6-6M8 12l-2 2a3 3 0 0 0 4 4l2-2M16 12l2-2a3 3 0 0 0-4-4l-2 2",
  close: "M6 6l12 12M18 6L6 18",
};

const ago = (at, lang) => {
  const minutes = Math.round((Date.parse(at) - Date.now()) / 60000);
  const [value, unit] = Math.abs(minutes) < 60 ? [minutes, "minute"] : Math.abs(minutes) < 1440 ? [Math.round(minutes / 60), "hour"] : [Math.round(minutes / 1440), "day"];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" }).format(value, unit);
};

// the totals under the wheel, each with its symbol
const FLOW = [["requirements", "check"], ["tests", "close"], ["links", "link"], ["approved", "clock"]];

// how many of each part the page shows before "show all"
const SHORT = 3;

// The first screen after signing in: the emblem in a wheel of what needs attention, how much there is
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
    <button type="button" className="wh-more" aria-expanded={!!open[key]} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>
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
    <section className="home wh">
      <header className="wh-head">
        <i aria-hidden="true" />
        <div>
          <h1>{t("home.hello").replace("{name}", name)}</h1>
          <p><time dateTime={today.toLocaleDateString("sv")}>{today.toLocaleDateString(lang, { day: "numeric", month: "long", weekday: "long" })}</time> · {t("home.summary").replace("{n}", all.length)}</p>
        </div>
        <i aria-hidden="true" />
      </header>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}

      <div className="wh-stage">
        {/* each quarter of the wheel leads where its figure is dealt with */}
        <div className="wh-wheel">
          <div className={`wh-ring${empty ? " off" : ""}`}>
            {PARTS.map(([key, label, symbol, screen, place]) => (
              <Link key={key} className={`wh-quarter ${place}`} to={where(key, screen)} tabIndex={-1} aria-hidden="true" title={t(`home.figure.${label}`)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={SYMBOLS[symbol]} /></svg>
              </Link>
            ))}
            <img src="/brand.jpg" alt="" draggable="false" />
          </div>
        </div>
        {PARTS.map(([key, label, , screen, place]) => (
          <Link key={key} className={`wh-figure ${place}${empty ? " off" : ""}`} aria-disabled={empty || undefined} tabIndex={empty ? -1 : undefined} to={where(key, screen)}>
            <b>{sum(key)}</b>
            <span>{t(`home.figure.${label}`)}</span>
            <small>{across(key)}</small>
            <em>{empty ? "\u00a0" : `${t(`home.go.${label}`)} →`}</em>
          </Link>
        ))}
      </div>

      {empty && <p className="wh-start">{t("home.noProjectYet")}<Link to="/projects">{t("home.createProject")} →</Link></p>}

      {more && (
        <ol className="wh-flow" aria-label={t("home.flow")}>
          {FLOW.map(([key, symbol]) => (
            <li key={key}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={SYMBOLS[symbol]} /></svg>
              {t(`home.total.${key}`)}<b>{more.totals[key]}</b>
            </li>
          ))}
        </ol>
      )}

      <div className="wh-lists">
          <section className="wh-mine">
            <h2>{t("home.projects")}<Link className="wh-all" to="/projects">{t("home.allProjects")} →</Link></h2>
            <label className="list-search">
              <Icon name="search" />
              <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("home.search")} aria-label={t("home.search")} />
            </label>
            {projects === null ? (!failed && <p className="muted">{t("common.loading")}</p>) : shown.length === 0 ? <p className="muted">{t(all.length === 0 ? "home.noOwnProjects" : "home.noProjects")}</p> : (
              <ul>
                {(find.trim() ? urgent : cut("projects", urgent)).map((p) => (
                  <li key={p.id}>
                    <Link className="wh-row" to={`/projects/${p.id}/modules`} aria-label={`${t("modules.open")}: ${p.name}`}>
                      <span>
                        <b>{p.name}</b>
                        <span className="wh-bar" aria-hidden="true"><i style={{ width: `${percent(p)}%` }} /></span>
                      </span>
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
                    <Link to={`/projects/${w.project_id}/objects/${w.id}`} aria-label={`${t("home.open")}: ${w.display_id}`}>{t("home.open")} <span aria-hidden="true">→</span></Link>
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
                    <Link className="wh-row" to={`/projects/${a.project_id}/${a.object_id ? `objects/${a.object_id}` : "intake"}`}>
                    <i aria-hidden="true">{a.actor.charAt(0).toLocaleUpperCase(lang)}</i>
                    <span>
                      <span><b>{a.actor}</b> {t(`home.did.${a.kind}`).replace("{x}", a.subject)}</span>
                      <small>{a.project_name}</small>
                    </span>
                    <time dateTime={a.at}>{ago(a.at, lang)}</time>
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
