import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import { kindOf, linkOf } from "../components/notificationKind.js";
import { useI18n } from "../i18n.jsx";

const SHOWN = 4; // entries in each list
const PARTS = [["validated", "#3c2a40"], ["not_reviewed", "#c4b28a"], ["rejected", "#8c2f45"]];

// A ring split by status, with what is still open in its middle.
function Donut({ counts, open, label }) {
  const total = PARTS.reduce((sum, [key]) => sum + counts[key], 0);
  const parts = PARTS.filter(([key]) => counts[key] > 0);
  const gap = parts.length > 1 ? 0.6 : 0;
  let at = 0;
  const stops = parts.map(([key, color]) => {
    const from = at;
    at += (counts[key] / total) * 100;
    return `${color} ${from}% ${at - gap}%, #fff ${at - gap}% ${at}%`;
  });
  return (
    <div className="home-donut" style={{ background: stops.length ? `conic-gradient(${stops.join(", ")})` : "#ece5d8" }}>
      <div><b>{open}</b><small>{label}</small></div>
    </div>
  );
}

const Rule = () => <span className="dot-rule" aria-hidden="true"><i /></span>;

// The first screen after signing in: a greeting with today's date, the state of one's own work,
// what is still to do and the latest notifications.
export default function Home() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [work, setWork] = useState(null);
  const [notes, setNotes] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    get("/me/work").then((w) => current && setWork(Array.isArray(w) ? w : [])).catch(() => current && setFailed(true));
    get("/notifications").then((n) => current && setNotes(Array.isArray(n) ? n : [])).catch(() => {});
    return () => { current = false; };
  }, []);

  const name = user.full_name?.trim().split(/\s+/)[0] || user.username.charAt(0).toLocaleUpperCase(lang) + user.username.slice(1);
  const today = new Date();
  const part = (options) => today.toLocaleDateString(lang, options);
  const counts = { validated: 0, not_reviewed: 0, rejected: 0 };
  for (const w of work ?? []) counts[w.status] += 1;
  // open work first, what is already approved last
  const order = { rejected: 0, not_reviewed: 1, validated: 2 };
  const todo = [...(work ?? [])].sort((a, b) => order[a.status] - order[b.status]).slice(0, SHOWN);
  const loading = work === null && !failed;

  return (
    <section className="home">
      <div className="home-hello">
        <div className="home-greeting">
          <h1>{t("home.hello").replace("{name}", name)}</h1>
          <Rule />
          <p>{t("home.wish")}</p>
        </div>
        <time className="home-date" dateTime={today.toLocaleDateString("sv")}>
          <span>{part({ weekday: "long" }).toLocaleUpperCase(lang)}</span>
          <b>{today.getDate()}</b>
          <span>{part({ month: "long", year: "numeric" })}</span>
        </time>
      </div>
      <div className="home-rules"><Rule /><Rule /><Rule /></div>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      <div className="home-cards">
        <section className="home-card" aria-labelledby="home-status">
          <h2 id="home-status"><Icon name="pie" size={20} />{t("home.status")}</h2>
          {loading ? <p>{t("common.loading")}</p> : (
            <div className="home-chart">
              <Donut counts={counts} open={counts.not_reviewed + counts.rejected} label={t("home.open")} />
              <ul>
                {PARTS.map(([key, color]) => <li key={key}><i style={{ background: color }} />{t(`home.status.${key}`)}<b>{counts[key]}</b></li>)}
              </ul>
            </div>
          )}
        </section>
        <section className="home-card" aria-labelledby="home-todo">
          <h2 id="home-todo"><Icon name="checklist" size={20} />{t("home.todo")}</h2>
          {todo.length === 0 ? <p className="muted">{loading ? t("common.loading") : t("home.nothing")}</p> : (
            <ul className="home-list">
              {todo.map((w) => (
                <li key={w.id} className={w.status === "validated" ? "done" : w.status}>
                  <Link to={`/projects/${w.project_id}/objects/${w.id}`}>
                    <span className="home-box" aria-hidden="true">{w.status === "validated" ? "\u2713" : ""}</span>
                    <span><b>{w.display_id} {w.heading}</b><small>{w.project_name} · {t(`home.status.${w.status}`)}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="home-card" aria-labelledby="home-notes">
          <h2 id="home-notes"><Icon name="bell" size={20} />{t("notify.title")}</h2>
          {notes.length === 0 ? <p className="muted">{t("notify.none")}</p> : (
            <ul className="home-list">
              {notes.slice(0, SHOWN).map((n) => (
                <li key={n.id} className={`${n.type ?? "mention"}${n.read_at ? "" : " unread"}`}>
                  <Link to={linkOf(n)} onClick={() => !n.read_at && post("/notifications/read", { id: n.id }).catch(() => {})}>
                    <Icon name={kindOf(n).icon} size={20} />
                    <span><b>{kindOf(n).title(n, t)}</b><small>{n.project_name ? `${n.project_name} · ` : ""}{new Date(n.created_at).toLocaleString(lang)}</small></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </section>
  );
}
