import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { get, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import { useI18n } from "../i18n.jsx";
import { REQUIREMENT_LEVELS } from "../nav.js";
import { can, roleIn } from "../permissions.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // as in the API
const POLL_MS = 1000;

const base64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const tone = (c) => (c >= 0.8 ? "green" : c >= 0.5 ? "yellow" : "red");
const headingOf = (text) => (text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);

// The text of the document cut into pieces, the ones a draft quotes marked with its tone.
export function marked(text, drafts) {
  const found = drafts
    .filter((d) => d.source)
    .map((d) => ({ at: text.indexOf(d.source), length: d.source.length, tone: tone(d.confidence) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  const out = [];
  let from = 0;
  for (const m of found) {
    if (m.at < from) continue; // overlaps the one before
    if (m.at > from) out.push({ text: text.slice(from, m.at) });
    out.push({ text: text.slice(m.at, m.at + m.length), tone: m.tone });
    from = m.at + m.length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

// The document beside the requirements to be taken from it. The reader ticks, edits and adds only the ones
// they want; marking a passage of the document adds it by hand.
function Review({ projectId, result }) {
  const { t } = useI18n();
  const manual = result.mode === "manual";
  const [items, setItems] = useState(() => (result.drafts ?? []).map((d, i) => ({ ...d, key: i, level: d.level ?? "", picked: false })));
  const [modules, setModules] = useState(null);
  const [moduleId, setModuleId] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const doc = useRef(null);
  const [plus, setPlus] = useState(null); // where the "+" of the marked passage stands
  const nextKey = useRef(items.length);

  useEffect(() => {
    let live = true;
    get(`/projects/${projectId}/modules`)
      .then((list) => {
        if (!live) return;
        setModules(list);
        setModuleId((now) => now || String(list[0]?.id ?? ""));
      })
      .catch((e) => live && setMessage({ error: true, text: e.message }));
    return () => { live = false; };
  }, [projectId]);

  const change = (key, patch) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const markedText = () => {
    const selection = window.getSelection();
    const text = selection?.toString().replace(/\s+/g, " ").trim();
    return text && doc.current.contains(selection.anchorNode) ? { selection, text } : null;
  };
  // after marking with the mouse or the keyboard, "+" stands at the end of the passage
  const placePlus = () => {
    const found = markedText();
    if (!found) return setPlus(null);
    const lines = found.selection.getRangeAt(0).getClientRects?.() ?? [];
    const end = lines[lines.length - 1] ?? { right: 0, bottom: 0 };
    const card = doc.current.parentElement.getBoundingClientRect();
    setPlus({ left: Math.max(0, Math.min(end.right - card.left, card.width - 40)), top: end.bottom - card.top + 4 });
  };
  const addSelection = () => {
    const found = markedText();
    setPlus(null);
    if (!found) return;
    const { selection, text } = found;
    setMessage(null);
    setItems((all) => [...all, { key: nextKey.current++, heading: headingOf(text), text, level: "", picked: true, hand: true }]);
    selection.removeAllRanges?.();
  };

  const chosen = items.filter((i) => i.picked && !i.added && i.heading.trim() && i.text.trim());
  const addToProject = async () => {
    setBusy(true);
    setMessage(null);
    let added = 0;
    try {
      for (const i of chosen) {
        await post(`/modules/${moduleId}/objects`, { heading: i.heading.trim(), text: i.text.trim(), attributes: i.level ? { level: i.level } : {} });
        change(i.key, { added: true, picked: false });
        added++;
      }
      setMessage({ text: t("intake.added").replace("{n}", added) });
    } catch (e) {
      setMessage({ error: true, text: `${t("intake.added").replace("{n}", added)} ${e.message}` });
    } finally {
      setBusy(false);
      if (added) window.dispatchEvent(new Event("traqs:items-changed"));
    }
  };

  const open = items.filter((i) => !i.added);
  return (
    <div className="intake-split">
      <div className="card intake-doc">
        <div className="intake-head">
          <h2>{t("intake.document")}</h2>
        </div>
        <p className="muted">{t("intake.selectHint")}</p>
        <div ref={doc} className="intake-text" onMouseUp={placePlus} onKeyUp={placePlus} onScroll={() => setPlus(null)}>
          {marked(result.text ?? "", result.drafts ?? []).map((p, i) => (p.tone ? <mark key={i} className={p.tone}>{p.text}</mark> : p.text))}
        </div>
        {plus && (
          // the mouse press must not clear the marked passage
          <button type="button" className="intake-plus" style={plus} aria-label={t("intake.addSelection")} title={t("intake.addSelection")} onMouseDown={(e) => e.preventDefault()} onClick={addSelection}>
            <Icon name="plus" size={18} />
          </button>
        )}
      </div>

      <div>
        <div className="intake-head">
          <h2>{manual ? t("intake.picked") : t("intake.drafts")} <span className="badge">{items.length}</span></h2>
          {open.length > 0 && (
            <label className="intake-all">
              <input type="checkbox" checked={open.every((i) => i.picked)} onChange={(e) => setItems((all) => all.map((i) => (i.added ? i : { ...i, picked: e.target.checked })))} />
              {t("intake.selectAll")}
            </label>
          )}
        </div>
        {items.length === 0 && <p>{manual ? t("intake.nothingPicked") : t("intake.none")}</p>}
        {items.map((i) => (
          <div key={i.key} className={`card intake-item${i.added ? " added" : ""}`}>
            <input type="checkbox" aria-label={`${t("intake.pick")}: ${i.heading}`} checked={i.picked} disabled={i.added} onChange={(e) => change(i.key, { picked: e.target.checked })} />
            <div>
              <input aria-label={t("intake.heading")} value={i.heading} disabled={i.added} onChange={(e) => change(i.key, { heading: e.target.value })} />
              <textarea aria-label={t("intake.col.requirement")} rows={2} value={i.text} disabled={i.added} onChange={(e) => change(i.key, { text: e.target.value })} />
            </div>
            <div className="intake-meta">
              <select aria-label={t("intake.col.level")} value={i.level} disabled={i.added} onChange={(e) => change(i.key, { level: e.target.value })}>
                <option value="">–</option>
                {REQUIREMENT_LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              {i.added ? <span className="badge green">{t("intake.isAdded")}</span>
                : i.hand ? <span className="badge">{t("intake.byHand")}</span>
                : <span className={`badge ${tone(i.confidence)}`}>{Math.round(i.confidence * 100)} %</span>}
            </div>
          </div>
        ))}
        {modules?.length === 0 && <p className="msg error">{t("intake.noModule")}</p>}
        {items.length > 0 && modules?.length > 0 && (
          <div className="toolbar intake-add">
            <label>
              {t("intake.module")}
              <select value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
                {modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <button type="button" className="primary" disabled={!chosen.length || busy} onClick={addToProject}>{t("intake.add").replace("{n}", chosen.length)}</button>
          </div>
        )}
        {message && <p role="status" className={message.error ? "msg error" : "mock-note"}>{message.text}</p>}
      </div>
    </div>
  );
}

// Take requirements out of a document (S11, SW-36): drafted by the AI service or marked by hand. Only what
// the reader ticks is added to the project.
export default function Intake() {
  const { t } = useI18n();
  const { projectId } = useParams();
  const { user } = useAuth();
  const allowed = can(roleIn(user, projectId), "write");
  const [mode, setMode] = useState("auto");
  const [file, setFile] = useState(null);
  const [over, setOver] = useState(false); // a file is being dragged over the drop area
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const picker = useRef(null);

  // the last run stays on the screen after leaving it
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    get(`/projects/${projectId}/intake`)
      .then((runs) => (runs?.length ? get(`/intake/${runs[0].id}`) : null))
      .then((run) => live && setJob((now) => now ?? run))
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [projectId, allowed]);

  const running = job?.status === "running";
  useEffect(() => {
    if (!running) return;
    let live = true;
    const timer = setTimeout(() => {
      get(`/intake/${job.id}`)
        .then((run) => live && setJob(run))
        .catch((e) => live && setError(e.message));
    }, POLL_MS);
    return () => { live = false; clearTimeout(timer); };
  }, [job, running]);

  const take = (chosen) => {
    setError(null);
    if (!chosen) return;
    if (chosen.size > MAX_FILE_BYTES) return setError(t("intake.tooLarge"));
    setFile(chosen);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!file) return;
    setError(null);
    setSending(true);
    try {
      setJob(await post(`/projects/${projectId}/intake`, { filename: file.name, content: await base64(file), mode }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (!allowed) return <p role="alert" className="msg error">{t("intake.notAllowed")}</p>;
  const result = job?.result;
  return (
    <section>
      <h1 className="screen-title on-banner">{t("nav.intake")}</h1>
      <form onSubmit={submit}>
        <div
          className={`intake-drop${over ? " over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        >
          <Icon name="import" size={30} />
          <strong>{file ? file.name : t("intake.drop")}</strong>
          <span className="muted">{t("intake.types")}</span>
          <input ref={picker} type="file" className="sr-only" tabIndex={-1} aria-label={t("intake.file")} accept=".pdf,.txt,.md,application/pdf,text/plain" onChange={(e) => take(e.target.files[0])} />
          <button type="button" onClick={() => picker.current.click()}>{t("intake.choose")}</button>
        </div>
        <div className="toolbar intake-mode">
          <fieldset>
            <legend className="sr-only">{t("intake.mode")}</legend>
            {["auto", "manual"].map((m) => (
              <label key={m} className={mode === m ? "on" : undefined}>
                <input type="radio" name="intake-mode" value={m} checked={mode === m} onChange={() => setMode(m)} />
                {t(`intake.mode.${m}`)}
              </label>
            ))}
          </fieldset>
          <button type="submit" className="primary" disabled={!file || sending || running}>{t(mode === "auto" ? "intake.start" : "intake.open")}</button>
        </div>
      </form>

      {error && <p role="alert" className="msg error">{error}</p>}
      {running && (
        <div className="card" role="status">
          <div>{t("intake.running").replace("{file}", job.filename)} {job.progress} %</div>
          <span className="meter green"><span style={{ width: `${job.progress}%` }} /></span>
        </div>
      )}
      {job?.status === "failed" && (
        <p role="alert" className="msg error">{job.error === "model unavailable" ? t("intake.unavailable") : t("intake.failed")}</p>
      )}
      {job?.status === "done" && (
        <>
          <p className="muted">{job.filename}{result.model ? ` · ${result.model}` : ""}</p>
          {result.reason && <p className="msg error" role="alert">{t(`intake.note.${result.reason}`)}</p>}
          {result.cut && <p className="msg error">{t("intake.cut")}</p>}
          {result.parts_not_read > 0 && <p className="msg error">{t("intake.partsNotRead").replace("{n}", result.parts_not_read)}</p>}
          {result.unreadable_answers > 0 && <p className="msg error">{t("intake.unreadableAnswers").replace("{n}", result.unreadable_answers)}</p>}
          {!result.reason && <Review key={job.id} projectId={projectId} result={result} />}
        </>
      )}
    </section>
  );
}
