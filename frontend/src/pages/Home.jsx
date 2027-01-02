import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";

const total = (p) => p.validated + p.not_reviewed + p.rejected;
const percent = (p) => (total(p) === 0 ? 0 : Math.round((p.validated / total(p)) * 100));

// The four totals beside the emblem: what is still open in each and the screen where it is dealt with.
const FIGURES = [
  ["requirements", "untested", "requirements"],
  ["tests", "failed", "tests"],
  ["links", "suspect", "traceability"],
  ["approved", "not_reviewed", "requirements"],
];

const ago = (at, lang) => {
  const minutes = Math.round((Date.parse(at) - Date.now()) / 60000);
  const [value, unit] = Math.abs(minutes) < 60 ? [minutes, "minute"] : Math.abs(minutes) < 1440 ? [Math.round(minutes / 60), "hour"] : [Math.round(minutes / 1440), "day"];
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto", style: "short" }).format(value, unit);
};

// how many of each part the page shows before "show all"
const SHORT = 3;

// The first screen after signing in: how much there is altogether and what of it
// is still open, the projects, what is waiting for this user and what the team did last.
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
    <button type="button" className="hm-more" aria-expanded={!!open[key]} onClick={() => setOpen((o) => ({ ...o, [key]: !o[key] }))}>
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
  const most = (key) => [...all].sort((a, b) => b[key] - a[key]).find((p) => p[key] > 0);
  // the project that has most of it; a figure of nothing still leads to the screen, if there is a project
  const where = (key, screen) => {
    const project = most(key) ?? all[0];
    return project ? `/projects/${project.id}/${screen}` : "/projects";
  };
  // with no project there is nowhere for the figures to lead
  const empty = projects !== null && all.length === 0;
  const shown = all.filter((p) => p.name.toLocaleLowerCase(lang).includes(find.trim().toLocaleLowerCase(lang)));
  const [before, after = ""] = t("home.hello").split("{name}");
  // what failed first, then what was rejected, then what has no test
  const urgent = [...shown].sort((a, b) => b.failed - a.failed || b.rejected - a.rejected || b.untested - a.untested);

  return (
    <section className="home hm">
      <header className="hm-hero">
        <ul className="hm-figures">
          {/* each figure leads where its open part is dealt with */}
          {FIGURES.map(([key, part, screen]) => (
            <li key={key} className={`hm-${key}`}>
              <Link className="hm-figure" aria-disabled={empty || undefined} tabIndex={empty ? -1 : undefined} to={where(part, screen)}>
                <b>{more ? more.totals[key] : "\u2013"}</b>
                <span>{t(`home.total.${key}`)}</span>
                <small>{t(`home.open.${part}`).replace("{n}", sum(part))}</small>
              </Link>
            </li>
          ))}
        </ul>
        <img className="hm-seal" src="/brand.jpg" alt="" draggable="false" />
        <div className="hm-hello">
          <p className="hm-date"><time dateTime={today.toLocaleDateString("sv")}>{today.toLocaleDateString(lang, { day: "numeric", month: "long", weekday: "long" })}</time></p>
          <h1>{before}<i>{name}</i>{after}</h1>
          <p className="hm-motto">{t("home.headline")} {t("home.headlineAccent")}</p>
        </div>
        <Link className="hm-cta" to="/projects">{t("home.toWorkspace")}<span aria-hidden="true">{"\u2192"}</span></Link>
      </header>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}

      {user.is_admin && <p className="hm-scope">{t("home.scopeNote")} <Link to="/projects">{t("home.allProjects")}</Link></p>}

      <div className="hm-lists">
          <section>
            <h2>{t("home.projects")}<Link className="hm-all" to="/projects">{t("home.allProjects")}</Link></h2>
            {all.length > 0 && (
              <label className="list-search">
                <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("home.search")} aria-label={t("home.search")} />
              </label>
            )}
            {projects === null ? (!failed && <p className="muted">{t("common.loading")}</p>) : shown.length === 0 ? <p className="muted">{t(all.length === 0 ? "home.noOwnProjects" : "home.noProjects")}</p> : (
              <ul>
                {(find.trim() ? urgent : cut("projects", urgent)).map((p) => (
                  <li key={p.id}>
                    <Link className="hm-row" to={`/projects/${p.id}/modules`} aria-label={`${t("modules.open")}: ${p.name}`}>
                      <span>{p.name}</span>
                      <small>{total(p) === 0 ? "\u2014" : t("home.approved").replace("{n}", percent(p))}</small>
                      <em className="hm-go" aria-hidden="true">{t("home.open")} →</em>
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
                    <Link className="hm-row" to={`/projects/${w.project_id}/objects/${w.id}`} aria-label={`${t("home.open")}: ${w.display_id}`}>
                      <span>{w.heading}<small>{t(`home.why.${w.kind}`)} · {w.project_name}</small></span>
                      <code>{w.display_id}</code>
                      <em className="hm-go" aria-hidden="true">{t("home.open")} →</em>
                    </Link>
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
                    <Link className="hm-row" to={`/projects/${a.project_id}/${a.object_id ? `objects/${a.object_id}` : "intake"}`}>
                      <span>
                        <span><b>{a.actor}</b> {t(`home.did.${a.kind}`).replace("{x}", a.subject)}</span>
                        <small>{a.project_name} · <time dateTime={a.at}>{ago(a.at, lang)}</time></small>
                      </span>
                      <em className="hm-go" aria-hidden="true">{t("home.open")} →</em>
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
