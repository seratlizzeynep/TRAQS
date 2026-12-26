import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { get, post } from "../api.js";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import { kindOf, linkOf } from "./notificationKind.js";

const EVERY = 30000; // how often new notifications are looked for

// The bell in the top bar: mentions in comments, failed tests and new projects of the signed-in user.
export default function Notifications() {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [list, setList] = useState([]);
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  const load = useCallback(() => get("/notifications").then((l) => setList(Array.isArray(l) ? l : [])).catch(() => {}), []);
  useEffect(() => { load(); }, [load, pathname]);
  useEffect(() => {
    const timer = setInterval(load, EVERY);
    return () => clearInterval(timer);
  }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);

  const unread = list.filter((n) => !n.read_at).length;
  const read = (id) => post("/notifications/read", id ? { id } : {}).then(load).catch(() => {});
  const show = (n) => {
    setOpen(false);
    if (!n.read_at) read(n.id);
    navigate(linkOf(n));
  };

  return (
    <div className="notifications" ref={box}>
      <button type="button" className="bell" aria-expanded={open} aria-label={`${t("notify.title")}${unread ? ` (${unread})` : ""}`} title={t("notify.title")}
        onClick={() => { setOpen(!open); if (!open) load(); }}>
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="bell-count" aria-hidden="true">{unread}</span>}
      </button>
      {open && (
        <div className="notify-menu" role="region" aria-label={t("notify.title")}>
          <div className="notify-head">
            <b>{t("notify.title")}</b>
            {unread > 0 && <button type="button" onClick={() => read()}>{t("notify.readAll")}</button>}
          </div>
          {list.length === 0 ? <p className="muted">{t("notify.none")}</p> : (
            <ul>
              {list.map((n) => (
                <li key={n.id} className={n.read_at ? "" : "unread"}>
                  <span className={`notify-mark ${n.type ?? "mention"}`} aria-hidden="true"><Icon name={kindOf(n).icon} size={18} /></span>
                  <div className="notify-body">
                    {!n.type || n.type === "mention" ? (
                      <>
                        <span><b>{n.actor}</b> {t("notify.mentioned")} · <code>{n.display_id}</code></span>
                        <span className="notify-text">{n.text}</span>
                      </>
                    ) : <span><b>{kindOf(n).title(n, t)}</b></span>}
                    <time className="muted" dateTime={n.created_at}>{new Date(n.created_at).toLocaleString(lang)}</time>
                  </div>
                  <button type="button" className="notify-go" aria-label={`${t("notify.go")}: ${kindOf(n).title(n, t)}`} onClick={() => show(n)}>{t("notify.go")}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
