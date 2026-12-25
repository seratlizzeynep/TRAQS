import { useCallback, useEffect, useState } from "react";
import { del, get } from "../api.js";
import { useI18n } from "../i18n.jsx";

// "Chrome · Windows" out of what the browser told the server.
export function deviceName(agent = "") {
  const browser = [[/Edg\//, "Edge"], [/Firefox\//, "Firefox"], [/Chrome\//, "Chrome"], [/Safari\//, "Safari"]].find(([re]) => re.test(agent))?.[1];
  const system = [[/Windows/, "Windows"], [/Android/, "Android"], [/iPhone|iPad/, "iOS"], [/Mac OS/, "macOS"], [/Linux/, "Linux"]].find(([re]) => re.test(agent))?.[1];
  return [browser, system].filter(Boolean).join(" · ");
}

// When the account was used before, and where it is signed in now.
export default function SessionList() {
  const { t, lang } = useI18n();
  const [data, setData] = useState(null); // { previous_login, sessions }
  const [failed, setFailed] = useState(false);
  const load = useCallback(() => get("/auth/sessions").then(setData).catch(() => setFailed(true)), []);
  useEffect(() => { load(); }, [load]);
  const end = async (path) => {
    setFailed(false);
    try { await del(path); await load(); } catch { setFailed(true); }
  };
  const when = (ms) => (ms ? new Date(ms).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—");
  const sessions = data?.sessions ?? [];
  return (
    <section className="sessions">
      <h3>{t("sessions.title")}</h3>
      <p className="muted">{t("sessions.previous")}: <strong>{when(data?.previous_login)}</strong></p>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      <ul aria-label={t("sessions.title")}>
        {sessions.map((s) => (
          <li key={s.id}>
            <span>
              <strong>{deviceName(s.user_agent) || t("sessions.unknown")}</strong>
              <small>{t("sessions.signedIn")}: {when(s.created_at)} · {t("sessions.lastUsed")}: {when(s.last_activity)}</small>
            </span>
            {s.current ? <span className="badge">{t("sessions.this")}</span>
              : <button type="button" onClick={() => end(`/auth/sessions/${s.id}`)}>{t("sessions.end")}</button>}
          </li>
        ))}
      </ul>
      {sessions.some((s) => !s.current) && <button type="button" onClick={() => end("/auth/sessions")}>{t("sessions.endOthers")}</button>}
    </section>
  );
}
