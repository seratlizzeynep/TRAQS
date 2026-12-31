import { useState } from "react";
import { api, del, getToken, post, put } from "../api.js";
import Panel from "../components/Panel.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";

const MAX_FILE = 5 * 1024 * 1024;

// saves some fields and hands the new details back
function useSave(objectId, onChange) {
  const [error, setError] = useState(false);
  const save = async (fields) => {
    try {
      onChange(await put(`/objects/${objectId}/details`, fields));
      setError(false);
      return true;
    } catch {
      setError(true);
      return false;
    }
  };
  return [save, error];
}

const Failed = ({ show }) => {
  const { t } = useI18n();
  return show ? <p role="alert" className="error">{t("common.error")}</p> : null;
};

export function RationaleCard({ objectId, details, writable, onChange }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(null);
  const [save, error] = useSave(objectId, onChange);
  const submit = async (e) => {
    e.preventDefault();
    if (await save({ rationale: draft })) setDraft(null);
  };
  return (
    <Panel id="rationale" title={t("details.rationale")}>
      <Failed show={error} />
      {draft === null ? (
        <>
          <p className={details.rationale ? "prose" : "muted"}>{details.rationale || t("details.noRationale")}</p>
          {writable && <button type="button" onClick={() => setDraft(details.rationale)}>{t("common.edit")}</button>}
        </>
      ) : (
        <form onSubmit={submit} className="detail-form">
          <textarea rows={4} aria-label={t("details.rationale")} value={draft} maxLength={10000} onChange={(e) => setDraft(e.target.value)} />
          <div className="toolbar">
            <button className="primary" type="submit">{t("common.save")}</button>
            <button type="button" onClick={() => setDraft(null)}>{t("common.cancel")}</button>
          </div>
        </form>
      )}
    </Panel>
  );
}

export function CriteriaCard({ objectId, details, writable, onChange }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [save, error] = useSave(objectId, onChange);
  const list = details.criteria;
  const met = list.filter((c) => c.done).length;
  const add = async (e) => {
    e.preventDefault();
    if (text.trim() && (await save({ criteria: [...list, { text, done: false }] }))) setText("");
  };
  return (
    <Panel id="criteria" title={t("details.criteria")} badge={list.length ? <span className="badge">{met}/{list.length}</span> : null}>
      <Failed show={error} />
      {list.length === 0 && <p className="muted">{t("details.noCriteria")}</p>}
      <ul className="criteria">
        {list.map((c, i) => (
          <li key={i} className={c.done ? "done" : undefined}>
            <label>
              <input type="checkbox" checked={c.done} disabled={!writable} onChange={() => save({ criteria: list.map((x, n) => (n === i ? { ...x, done: !x.done } : x)) })} />
              <span>{c.text}</span>
            </label>
            {writable && <button type="button" className="danger" aria-label={`${t("details.remove")}: ${c.text}`} title={t("details.remove")} onClick={() => save({ criteria: list.filter((_, n) => n !== i) })}>✕</button>}
          </li>
        ))}
      </ul>
      {writable && (
        <form onSubmit={add} className="detail-add">
          <input aria-label={t("details.newCriterion")} placeholder={t("details.newCriterion")} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} />
          <button type="submit" disabled={!text.trim()}>{t("details.addItem")}</button>
        </form>
      )}
    </Panel>
  );
}

export function TagsRow({ objectId, details, writable, onChange }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [save, error] = useSave(objectId, onChange);
  const add = async (e) => {
    e.preventDefault();
    if (text.trim() && (await save({ tags: [...details.tags, text] }))) setText("");
  };
  if (!writable && !details.tags.length) return null;
  return (
    <div className="tag-row">
      {details.tags.map((tag) => (
        <span key={tag} className="tag-chip">
          {tag}
          {writable && <button type="button" aria-label={`${t("details.remove")}: ${tag}`} onClick={() => save({ tags: details.tags.filter((x) => x !== tag) })}>×</button>}
        </span>
      ))}
      {writable && (
        <form onSubmit={add}>
          <input aria-label={t("details.newTag")} placeholder={t("details.newTag")} value={text} maxLength={40} onChange={(e) => setText(e.target.value)} />
        </form>
      )}
      <Failed show={error} />
    </div>
  );
}

const size = (n) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const base64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

// the download needs the sign-in token, so it cannot be a plain link
async function download(file) {
  const res = await fetch(`/api/v1/attachments/${file.id}`, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new Error(res.statusText);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  a.click();
  URL.revokeObjectURL(url);
}

export function AttachmentsCard({ objectId, details, writable, onChange }) {
  const { t } = useI18n();
  const [message, setMessage] = useState(null);
  const [confirm, confirmDialog] = useConfirm();
  const files = details.attachments ?? [];
  const run = async (work) => {
    setMessage(null);
    try { await work(); } catch { setMessage(t("common.error")); }
  };
  const upload = (e) => {
    const [file] = e.target.files;
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_FILE || !file.size) { setMessage(t("details.tooLarge")); return; }
    run(async () => onChange({ ...details, attachments: await post(`/objects/${objectId}/attachments`, { name: file.name, data: await base64(file) }) }));
  };
  const remove = async (file) => {
    if (!(await confirm(file.name, t("details.confirmFile")))) return;
    run(async () => {
      await del(`/attachments/${file.id}`);
      onChange({ ...details, attachments: files.filter((f) => f.id !== file.id) });
    });
  };
  return (
    <Panel id="files" title={t("details.files")} badge={files.length ? <span className="badge">{files.length}</span> : null}>
      {message && <p role="alert" className="error">{message}</p>}
      {files.length === 0 && <p className="muted">{t("details.noFiles")}</p>}
      <ul className="file-list">
        {files.map((f) => (
          <li key={f.id}>
            <button type="button" className="file-name" onClick={() => run(() => download(f))}>{f.name}</button>
            <span className="muted">{size(f.size)} · {f.username}</span>
            {writable && <button type="button" className="danger" aria-label={`${t("details.remove")}: ${f.name}`} title={t("details.remove")} onClick={() => remove(f)}>✕</button>}
          </li>
        ))}
      </ul>
      {writable && <label className="file-add"><span>{t("details.addFile")}</span><input type="file" className="sr-only" onChange={upload} /></label>}
      {confirmDialog}
    </Panel>
  );
}
