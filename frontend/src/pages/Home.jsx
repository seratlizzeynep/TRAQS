import Icon from "../components/Icon.jsx";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get, put } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";

// the two ways the projects can be shown
const VIEWS = ["compact", "status"];
const PREFERENCE = "/me/preferences/home.view";

const Rule = () => <span className="dot-rule" aria-hidden="true"><i /></span>;

const total = (p) => p.validated + p.not_reviewed + p.rejected;
const percent = (p) => (total(p) === 0 ? null : Math.round((p.validated / total(p)) * 100));

// approved, waiting and rejected as one bar, with the share that is approved
function Bar({ project }) {
  const all = total(project);
  return (
    <span className="ov-progress">
      <span className="ov-bar" aria-hidden="true">
        {all > 0 && ["validated", "not_reviewed", "rejected"].map((key) => <i key={key} className={key} style={{ width: `${(project[key] / all) * 100}%` }} />)}
      </span>
      <b>{all === 0 ? "\u2014" : `%${percent(project)}`}</b>
    </span>
  );
}

const Pill = ({ tone, value, children }) => <span className={`ov-pill ${value ? tone : "none"}`}>{children ?? (value || "\u2014")}</span>;

// The first screen after signing in: a greeting with today's date and an overview of every project,
// as a compact table or as cards that put the projects needing attention first.
export default function Home() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [projects, setProjects] = useState(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState("compact");
  const [find, setFind] = useState("");

  useEffect(() => {
    let current = true;
    get("/me/overview").then((l) => current && setProjects(Array.isArray(l) ? l : [])).catch(() => current && setFailed(true));
    get(PREFERENCE).then((r) => current && VIEWS.includes(r?.value?.[0]) && setView(r.value[0])).catch(() => {});
    return () => { current = false; };
  }, []);

  const choose = (next) => {
    setView(next);
    put(PREFERENCE, { value: [next] }).catch(() => {});
  };

  const name = user.full_name?.trim().split(/\s+/)[0] || user.username.charAt(0).toLocaleUpperCase(lang) + user.username.slice(1);
  const today = new Date();
  const part = (options) => today.toLocaleDateString(lang, options);

  const all = projects ?? [];
  const sum = (key) => all.reduce((n, p) => n + p[key], 0);
  const across = (key) => t("home.inProjects").replace("{n}", all.filter((p) => p[key] > 0).length);
  const figures = [
    ["not_reviewed", "waiting", "\u25f7", across("not_reviewed")],
    ["rejected", "rejected", "\u2715", across("rejected")],
    ["untested", "untested", "\u2713", across("untested")],
    ["suspect", "suspect", "\u21c4", across("suspect")],
  ];
  const shown = all.filter((p) => p.name.toLocaleLowerCase(lang).includes(find.trim().toLocaleLowerCase(lang)));
  // cards: what failed first, then what was rejected, then what has no test
  const urgent = [...shown].sort((a, b) => b.failed - a.failed || b.rejected - a.rejected || b.untested - a.untested);
  const open = (p) => <Link className="ov-open" to={`/projects/${p.id}/modules`} aria-label={`${t("modules.open")}: ${p.name}`}>{t("modules.open")}</Link>;

  return (
    <section className="home">
      <div className="home-hello">
        <div className="home-greeting">
          <h1>{t("home.hello").replace("{name}", name)}</h1>
          <Rule />
          <p>{t("home.wish")}</p>
        </div>
        <span className="hero-mark" aria-hidden="true"><img src="/brand.jpg" alt="" draggable="false" /></span>
        <time className="home-date" dateTime={today.toLocaleDateString("sv")}>
          <span>{part({ weekday: "long" }).toLocaleUpperCase(lang)}</span>
          <b>{today.getDate()}</b>
          <span>{part({ month: "long", year: "numeric" })}</span>
        </time>
      </div>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      <ul className="ov-figures">
        {figures.map(([key, label, mark, note]) => (
          <li key={key} className={key}>
            <span className="ov-mark" aria-hidden="true">{mark}</span>
            <b>{sum(key)}</b>
            <span>{t(`home.figure.${label}`)}<small>{note}</small></span>
          </li>
        ))}
      </ul>
      <div className="ov-title">
        <h2>{t("home.projects")}</h2>
        <label className="list-search">
          <Icon name="search" />
          <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder={t("home.search")} aria-label={t("home.search")} />
        </label>
        <span aria-hidden="true" />
        <div className="ov-views" role="group" aria-label={t("home.view")}>
          {VIEWS.map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => choose(v)}>{t(`home.view.${v}`)}</button>)}
        </div>
      </div>
      {projects === null ? (!failed && <p className="muted">{t("common.loading")}</p>) : shown.length === 0 ? <p className="muted">{t("home.noProjects")}</p> : view === "compact" ? (
        <div className="ov-table-wrap">
          <table className="ov-table">
            <thead>
              <tr>{["project", "approval", "untested", "failed", "suspect"].map((c) => <th key={c} scope="col">{t(`home.col.${c}`)}</th>)}<th /></tr>
            </thead>
            <tbody>
              {shown.map((p) => (
                <tr key={p.id}>
                  <th scope="row">{p.name}</th>
                  <td><Bar project={p} /></td>
                  <td><Pill tone="untested" value={p.untested} /></td>
                  <td><Pill tone="rejected" value={p.failed} /></td>
                  <td><Pill tone="suspect" value={p.suspect} /></td>
                  <td>{open(p)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="ov-cards">
          {urgent.map((p) => (
            <li key={p.id}>
              <h3><span className={`ov-mark ${p.failed ? "rejected" : p.untested ? "not_reviewed" : "suspect"}`} aria-hidden="true">{p.failed ? "!" : "\u25c6"}</span>{p.name}</h3>
              <Bar project={p} />
              <p>
                <Pill tone="untested" value={p.untested}>{p.untested} {t("home.short.untested")}</Pill>
                <Pill tone="rejected" value={p.failed}>{p.failed} {t("home.short.failed")}</Pill>
              </p>
              <div className="ov-foot"><small>{p.suspect} {t("home.short.suspect")}</small>{open(p)}</div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
