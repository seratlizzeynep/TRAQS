import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { del, get, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import { useConfirm } from "../components/useConfirm.jsx";
import { useI18n } from "../i18n.jsx";
import { REQUIREMENT_LEVELS } from "../nav.js";
import { can, roleIn } from "../permissions.js";

const MAX_FILE_BYTES = 10 * 1024 * 1024; // as in the API
const POLL_MS = 1000;
const ACCEPT = ".pdf,.docx,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const base64 = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

const tone = (c) => (c >= 0.8 ? "green" : c >= 0.5 ? "yellow" : "red");
const headingOf = (text) => (text.length > 60 ? `${text.slice(0, 57).trimEnd()}…` : text);
// two requirements say the same when only case, spacing or the closing mark differ
const norm = (s) => (s ?? "").toLocaleLowerCase().replace(/\s+/g, " ").trim().replace(/[.!;:]+$/, "");

// The text of the document cut into pieces, the ones a draft quotes marked with its tone and its key.
export function marked(text, drafts) {
  const found = drafts
    .map((d, key) => ({ key, at: d.source ? text.indexOf(d.source) : -1, length: d.source?.length, tone: tone(d.confidence) }))
    .filter((m) => m.at >= 0)
    .sort((a, b) => a.at - b.at);
  const out = [];
  let from = 0;
  for (const m of found) {
    if (m.at < from) continue; // overlaps the one before
    if (m.at > from) out.push({ text: text.slice(from, m.at) });
    out.push({ text: text.slice(m.at, m.at + m.length), tone: m.tone, key: m.key });
    from = m.at + m.length;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

// The document beside the requirements to be taken from it. The reader ticks, edits and adds only the ones
// they want; a passage marked in the document is added by hand with the button in the bar below.
function Review({ projectId, result }) {
  const { t } = useI18n();
  const manual = result.mode === "manual";
  const [items, setItems] = useState(() => (result.drafts ?? []).map((d, i) => ({ ...d, key: i, level: d.level ?? "", picked: false })));
  const [modules, setModules] = useState(null);
  const [moduleId, setModuleId] = useState("");
  const [existing, setExisting] = useState(() => new Set()); // the texts the project already has
  const [active, setActive] = useState(null); // the draft whose sentence is being looked at
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const doc = useRef(null);
  const cards = useRef(new Map());
  const nextKey = useRef(items.length);

  useEffect(() => {
    let live = true;
    (async () => {
      const list = (await get(`/projects/${projectId}/modules`)) ?? [];
      if (!live) return;
      setModules(list);
      setModuleId((now) => now || String(list[0]?.id ?? ""));
      const objects = await Promise.all(list.map((m) => get(`/modules/${m.id}/objects?flat=true`)));
      if (live) setExisting(new Set(objects.flatMap((o) => o ?? []).map((o) => norm(o.text)).filter(Boolean)));
    })().catch((e) => live && setMessage({ error: true, text: e.message }));
    return () => { live = false; };
  }, [projectId]);

  const change = (key, patch) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const known = (i) => !i.added && existing.has(norm(i.text));
  const show = (key, where) => {
    setActive(key);
    const target = where === "document" ? doc.current.querySelector(`mark[data-key="${key}"]`) : cards.current.get(key);
    target?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  };

  const addSelection = () => {
    const selection = window.getSelection();
    const text = selection?.toString().replace(/\s+/g, " ").trim();
    if (!text || !doc.current.contains(selection.anchorNode)) return setMessage({ error: true, text: t("intake.selectFirst") });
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
        setExisting((now) => new Set(now).add(norm(i.text)));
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

  // "select all" leaves out what the project already has
  const open = items.filter((i) => !i.added && !known(i));
  return (
    <>
      <div className="intake-split">
        <div className="card intake-doc">
          <div className="intake-head"><h2>{t("intake.document")}</h2></div>
          <p className="muted">{t("intake.selectHint")}</p>
          <div ref={doc} className="intake-text">
            {marked(result.text ?? "", result.drafts ?? []).map((p, i) =>
              p.tone ? <mark key={i} data-key={p.key} className={`${p.tone}${active === p.key ? " active" : ""}`} onClick={() => show(p.key, "list")}>{p.text}</mark> : p.text
            )}
          </div>
        </div>

        <div>
          <div className="intake-head">
            <h2>{manual ? t("intake.picked") : t("intake.drafts")} <span className="badge">{items.length}</span></h2>
            {open.length > 0 && (
              <label className="intake-all">
                <input type="checkbox" checked={open.every((i) => i.picked)} onChange={(e) => setItems((all) => all.map((i) => (i.added || known(i) ? i : { ...i, picked: e.target.checked })))} />
                {t("intake.selectAll")}
              </label>
            )}
          </div>
          {items.length === 0 && <p>{manual ? t("intake.nothingPicked") : t("intake.none")}</p>}
          {items.map((i) => (
            <div
              key={i.key}
              ref={(el) => (el ? cards.current.set(i.key, el) : cards.current.delete(i.key))}
              className={`card intake-item${i.added ? " added" : ""}${active === i.key ? " active" : ""}`}
              onClick={() => i.source && show(i.key, "document")}
              onFocus={() => i.source && setActive(i.key)}
            >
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
                {known(i) && <span className="badge yellow">{t("intake.exists")}</span>}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="intake-bar">
        {/* the mouse press must not clear the marked passage */}
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={addSelection}><Icon name="plus" size={15} /> {t("intake.addSelection")}</button>
        {message && <span role="status" className={message.error ? "intake-bad" : "intake-good"}>{message.text}</span>}
        {modules?.length === 0 && <span className="intake-bad">{t("intake.noModule")}</span>}
        {modules?.length > 0 && (
          <span className="intake-add">
            <label>
              {t("intake.module")}
              <select value={moduleId} onChange={(e) => setModuleId(e.target.value)}>
                {modules.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <button type="button" className="primary" disabled={!chosen.length || busy} onClick={addToProject}>{t("intake.add").replace("{n}", chosen.length)}</button>
          </span>
        )}
      </div>
    </>
  );
}

// Take requirements out of a document (S11, SW-36): drafted by the AI service or marked by hand. Only what
// the reader ticks is added to the project.
export default function Intake() {
  const { t, lang } = useI18n();
  const { projectId } = useParams();
  const { user } = useAuth();
  const allowed = can(roleIn(user, projectId), "write");
  const [mode, setMode] = useState("auto");
  const [file, setFile] = useState(null); // chosen, not yet read
  const [over, setOver] = useState(false); // a file is being dragged over the drop area
  const [job, setJob] = useState(null);
  const [runs, setRuns] = useState([]); // the earlier documents of this project
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const picker = useRef(null);
  const sent = useRef(null); // the run started from this screen, whose file is done with once it is read

  const list = () => get(`/projects/${projectId}/intake`).then((all) => all ?? []);
  const open = (runId) => get(`/intake/${runId}`).then(setJob).catch((e) => setError(e.message));

  // the last document stays on the screen after leaving it
  useEffect(() => {
    if (!allowed) return;
    let live = true;
    list()
      .then((all) => {
        if (!live) return null;
        setRuns(all);
        return all.length ? get(`/intake/${all[0].id}`) : null;
      })
      .then((run) => live && run && setJob((now) => now ?? run))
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

  useEffect(() => {
    if (job?.status !== "done" || sent.current !== job.id) return;
    sent.current = null;
    setFile(null);
  }, [job]);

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
      const run = await post(`/projects/${projectId}/intake`, { filename: file.name, content: await base64(file), mode });
      sent.current = run.id;
      setJob(run);
      list().then(setRuns).catch(() => {});
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const remove = async () => {
    if (file) return setFile(null); // only chosen, nothing is stored yet
    if (!(await confirm(job.filename, t("intake.confirmDelete")))) return;
    try {
      await del(`/intake/${job.id}`);
      const all = await list();
      setRuns(all);
      setJob(all.length ? await get(`/intake/${all[0].id}`) : null);
    } catch (e) {
      setError(e.message);
    }
  };

  if (!allowed) return <p role="alert" className="msg error">{t("intake.notAllowed")}</p>;
  const result = job?.result;
  const name = file?.name ?? job?.filename;
  const day = (iso) => new Date(iso).toLocaleDateString(lang === "tr" ? "tr-TR" : "en-GB");
  return (
    <section>
      <h1 className="screen-title on-banner">{t("nav.intake")}</h1>
      <form onSubmit={submit}>
        <div
          className={`intake-drop${name ? " compact" : ""}${over ? " over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
          onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
        >
          <input ref={picker} type="file" className="sr-only" tabIndex={-1} aria-label={t("intake.file")} accept={ACCEPT} onChange={(e) => { take(e.target.files[0]); e.target.value = ""; }} />
          <Icon name={name ? "doc" : "import"} size={name ? 22 : 30} />
          {name ? (
            <>
              <span className="intake-name"><strong>{name}</strong>{!file && result?.model && <span className="muted">{result.model}</span>}</span>
              {!file && runs.length > 1 && (
                <label className="intake-history">
                  {t("intake.history")}
                  <select value={job.id} onChange={(e) => open(e.target.value)}>
                    {runs.map((r) => <option key={r.id} value={r.id}>{r.filename} · {day(r.created_at)}</option>)}
                  </select>
                </label>
              )}
              <button type="button" onClick={() => picker.current.click()}>{t("intake.newFile")}</button>
              <button type="button" className="intake-remove" disabled={running || sending} onClick={remove}><Icon name="trash" size={15} /> {t("common.delete")}</button>
            </>
          ) : (
            <>
              <strong>{t("intake.drop")}</strong>
              <span className="muted">{t("intake.types")}</span>
              <button type="button" onClick={() => picker.current.click()}>{t("intake.choose")}</button>
            </>
          )}
        </div>
        {(file || !job) && (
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
        )}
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
          {result.reason && <p className="msg error" role="alert">{t(`intake.note.${result.reason}`)}</p>}
          {result.cut && <p className="msg error">{t("intake.cut")}</p>}
          {result.parts_not_read > 0 && <p className="msg error">{t("intake.partsNotRead").replace("{n}", result.parts_not_read)}</p>}
          {result.unreadable_answers > 0 && <p className="msg error">{t("intake.unreadableAnswers").replace("{n}", result.unreadable_answers)}</p>}
          {!result.reason && <Review key={job.id} projectId={projectId} result={result} />}
        </>
      )}
      {confirmDialog}
    </section>
  );
}
