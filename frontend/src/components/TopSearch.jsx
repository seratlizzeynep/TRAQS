import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// Finds any object of the open project by its ID or text, from every page of the project.
export default function TopSearch({ projectId }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [q, setQ] = useState("");
  const [opened, setOpened] = useState(false); // only a button until asked for, so pages keep their one search box
  const [results, setResults] = useState(null);
  const [active, setActive] = useState(0);
  const close = () => { setQ(""); setOpened(false); };
  useEffect(close, [pathname]);
  useEffect(() => {
    const text = q.trim();
    setResults(null);
    setActive(0);
    if (!text) return undefined;
    let current = true;
    const timer = setTimeout(() => {
      get(`/projects/${projectId}/search?q=${encodeURIComponent(text)}&limit=8`)
        .then((r) => current && setResults(Array.isArray(r) ? r : []))
        .catch(() => current && setResults([]));
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [q, projectId]);

  const open = (o) => { close(); navigate(`/projects/${projectId}/objects/${o.id}`); };
  const onKeyDown = (e) => {
    if (e.key === "Escape") close();
    if (!results?.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((active + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length);
    }
    if (e.key === "Enter") open(results[active]);
  };
  if (!opened) {
    return <button type="button" className="top-search-open" aria-label={t("topbar.searchProject")} title={t("topbar.searchProject")} onClick={() => setOpened(true)}><Icon name="search" /></button>;
  }
  return (
    <div className="top-search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}>
      <Icon name="search" />
      <input autoFocus type="search" aria-label={t("topbar.searchProject")} placeholder={t("topbar.searchProject")} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKeyDown} />
      {results && (
        <ul>
          {results.length === 0 && <li className="muted">{t("details.noMatch")}</li>}
          {results.map((o, i) => (
            <li key={o.id}><button type="button" className={i === active ? "active" : undefined} onClick={() => open(o)}><b>{o.display_id}</b> {o.heading}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
