import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import Modal from "./Modal.jsx";

// One search over every module of the open project: identifiers, headings and texts.
export default function ProjectSearch({ projectId }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="top-icon" aria-haspopup="dialog" aria-label={t("search.project")} title={t("search.project")} onClick={() => setOpen(true)}>
        <Icon name="search" />
      </button>
      {open && <SearchDialog projectId={projectId} onClose={() => setOpen(false)} />}
    </>
  );
}

function SearchDialog({ projectId, onClose }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [found, setFound] = useState(null); // null: nothing has been asked yet
  const [failed, setFailed] = useState(false);
  const q = text.trim();
  useEffect(() => {
    setFailed(false);
    if (!q) { setFound(null); return; }
    let current = true;
    const wait = setTimeout(() => {
      get(`/projects/${projectId}/search?q=${encodeURIComponent(q)}&limit=30`)
        .then((rows) => current && setFound(rows))
        .catch(() => current && setFailed(true));
    }, 200);
    return () => { current = false; clearTimeout(wait); };
  }, [q, projectId]);
  return (
    <Modal title={t("search.project")} wide closeOnBackdrop closeLabel={t("common.close")} onClose={onClose}>
      <label className="list-search project-search-box">
        <Icon name="search" />
        <input type="search" maxLength={200} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.project")} />
      </label>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      {found && !found.length && <p className="muted">{t("search.none")}</p>}
      <ul className="project-search-results">
        {(found ?? []).map((o) => (
          <li key={o.id}>
            <Link to={`/projects/${projectId}/objects/${o.id}`} onClick={onClose}>
              <b>{o.display_id}</b><span>{o.heading || o.text}</span><small>{o.module_name}</small>
            </Link>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
