import { useEffect, useRef, useState } from "react";
import { get, post } from "../api.js";
import { useI18n } from "../i18n.jsx";
import Panel from "./Panel.jsx";

const MENTION = /(@[\p{L}\p{N}_.-]*[\p{L}\p{N}_])/u;

// The discussion of an object. Typing "@" offers the people of the project; who is mentioned gets a notification.
export default function CommentsCard({ objectId, writable }) {
  const { t, lang } = useI18n();
  const [data, setData] = useState({ comments: [], people: [] });
  const [text, setText] = useState("");
  const [typed, setTyped] = useState(null); // what follows the "@" left of the caret
  const [error, setError] = useState(false);
  const box = useRef(null);

  const load = () =>
    get(`/objects/${objectId}/comments`)
      .then((d) => setData({ comments: d?.comments ?? [], people: d?.people ?? [] }))
      .catch(() => setError(true));
  useEffect(() => { load(); }, [objectId]); // eslint-disable-line react-hooks/exhaustive-deps

  const look = (value, caret) => setTyped(/(^|\s)@([^\s@]*)$/.exec(value.slice(0, caret))?.[2] ?? null);
  const offered = typed === null ? [] : data.people.filter((p) => `${p.username} ${p.full_name ?? ""}`.toLocaleLowerCase().includes(typed.toLocaleLowerCase())).slice(0, 6);

  const mention = (name) => {
    const caret = box.current.selectionStart;
    const before = text.slice(0, caret).replace(/@[^\s@]*$/, `@${name} `);
    setText(before + text.slice(caret));
    setTyped(null);
    box.current.focus();
    requestAnimationFrame(() => box.current?.setSelectionRange(before.length, before.length));
  };

  const send = async (e) => {
    e.preventDefault();
    setError(false);
    try {
      await post(`/objects/${objectId}/comments`, { text: text.trim() });
      setText("");
      setTyped(null);
      await load();
    } catch {
      setError(true);
    }
  };

  const names = new Set(data.people.map((p) => p.username.toLocaleLowerCase()));
  const body = (value) =>
    value.split(new RegExp(MENTION, "gu")).map((part, i) =>
      part.startsWith("@") && names.has(part.slice(1).toLocaleLowerCase()) ? <strong key={i} className="mention">{part}</strong> : part);

  return (
    <Panel id="comments" title={t("detail.comments")} badge={data.comments.length ? <span className="count">{data.comments.length}</span> : null}>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {data.comments.length === 0 ? <span className="muted">{t("detail.noComments")}</span> : (
        <ul className="forum">
          {data.comments.map((c) => (
            <li key={c.id}>
              <span className="avatar" aria-hidden="true">{c.username.slice(0, 2).toLocaleUpperCase()}</span>
              <div>
                <p className="forum-meta"><b>{c.username}</b> <time dateTime={c.created_at}>{new Date(c.created_at).toLocaleString(lang)}</time></p>
                <p className="forum-text">{body(c.text)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {writable && (
        <form className="forum-form" onSubmit={send}>
          {offered.length > 0 && (
            <ul className="mention-list" aria-label={t("comments.people")}>
              {offered.map((p) => (
                <li key={p.id}><button type="button" onClick={() => mention(p.username)}>@{p.username}{p.title && <span className="muted"> — {p.title}</span>}</button></li>
              ))}
            </ul>
          )}
          <textarea ref={box} rows={3} maxLength={4000} aria-label={t("comments.write")} placeholder={t("comments.placeholder")} value={text}
            onChange={(e) => { setText(e.target.value); look(e.target.value, e.target.selectionStart); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") setTyped(null);
              if (e.key === "Enter" && !e.shiftKey && offered.length) { e.preventDefault(); mention(offered[0].username); }
            }} />
          <div className="modal-actions"><button className="primary" type="submit" disabled={!text.trim()}>{t("comments.send")}</button></div>
        </form>
      )}
    </Panel>
  );
}
