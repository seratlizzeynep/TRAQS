import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { del, get, patch, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import Icon from "../components/Icon.jsx";
import Modal from "../components/Modal.jsx";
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

// the fields of a draft that are saved
const kept = (items) => items.map(({ heading, text, level, picked, added, hand, confidence, source }) => ({ heading, text, level, picked: !!picked, added: !!added, hand: !!hand, confidence, source }));

// The "..." menu of a document.
function More({ label, children }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <span className="intake-more" ref={box}>
      <button type="button" aria-haspopup="true" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}><Icon name="more" size={15} /></button>
      {open && <span className="intake-menu" onClick={() => setOpen(false)}>{children}</span>}
    </span>
  );
}

// The document beside the requirements to be taken from it. The reader ticks, edits and adds only the ones
// they want; a passage marked in the document is added by hand with the button in the bar below. The work
// is saved with the button, after adding, and on leaving.
function Workbench({ projectId, run, onBack, onRename, onDelete }) {
  const { t } = useI18n();
  const { result } = run;
  const manual = result.mode === "manual";
  const [items, setItems] = useState(() =>
    (run.items ?? result.drafts ?? []).map((d, key) => ({ ...d, key, level: d.level ?? "", picked: !!d.picked }))
  );
  const [saved, setSaved] = useState(() => JSON.stringify(kept(items)));
  const [modules, setModules] = useState(null);
  const [moduleId, setModuleId] = useState("");
  const [existing, setExisting] = useState(() => new Set()); // the texts the project already has
  const [active, setActive] = useState(null); // the draft whose sentence is being looked at
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);
  const doc = useRef(null);
  const cards = useRef(new Map());
  const nextKey = useRef(items.length);

  const current = JSON.stringify(kept(items));
  const dirty = current !== saved;
  const save = async (list = items) => {
    const body = kept(list);
    try {
      await patch(`/intake/${run.id}`, { items: body });
      setSaved(JSON.stringify(body));
    } catch (e) {
      setMessage({ error: true, text: e.message });
    }
  };
  // what is not yet saved goes with the reader when they leave the page
  const unsaved = useRef(null);
  unsaved.current = dirty ? current : null;
  useEffect(() => () => {
    if (unsaved.current) patch(`/intake/${run.id}`, { items: JSON.parse(unsaved.current) })?.catch(() => {});
  }, [run.id]);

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

  const change = (key, values) => setItems((all) => all.map((i) => (i.key === key ? { ...i, ...values } : i)));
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
    let next = items;
    try {
      for (const i of chosen) {
        await post(`/modules/${moduleId}/objects`, { heading: i.heading.trim(), text: i.text.trim(), attributes: i.level ? { level: i.level } : {} });
        next = next.map((x) => (x.key === i.key ? { ...x, added: true, picked: false } : x));
        setItems(next);
        setExisting((now) => new Set(now).add(norm(i.text)));
        added++;
      }
      setMessage({ text: t("intake.added").replace("{n}", added) });
    } catch (e) {
      setMessage({ error: true, text: `${t("intake.added").replace("{n}", added)} ${e.message}` });
    } finally {
      if (added) await save(next);
      setBusy(false);
      if (added) window.dispatchEvent(new Event("traqs:items-changed"));
    }
  };

  // "select all" leaves out what the project already has
  const open = items.filter((i) => !i.added && !known(i));
  return (
    <div className="intake-work">
      <div className="intake-title">
        <button type="button" onClick={onBack}><Icon name="chevronLeft" size={14} /> {t("intake.works")}</button>
        <h2>{run.name}</h2>
        <span className="muted">{run.filename}{result.model ? ` · ${result.model}` : ""}</span>
        <span className={dirty ? "intake-bad" : "intake-good"}>{t(dirty ? "intake.unsaved" : "intake.saved")}</span>
        <button type="button" className="primary" disabled={!dirty} onClick={() => save()}>{t("intake.save")}</button>
        <More label={t("intake.more")}>
          <button type="button" onClick={onRename}><Icon name="edit" size={14} /> {t("intake.rename")}</button>
          <button type="button" className="intake-danger" onClick={onDelete}><Icon name="trash" size={14} /> {t("common.delete")}</button>
        </More>
      </div>
      {result.cut && <p className="msg error">{t("intake.cut")}</p>}
      {result.parts_not_read > 0 && <p className="msg error">{t("intake.partsNotRead").replace("{n}", result.parts_not_read)}</p>}
      {result.unreadable_answers > 0 && <p className="msg error">{t("intake.unreadableAnswers").replace("{n}", result.unreadable_answers)}</p>}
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

        <div className="intake-list">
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
    </div>
  );
}

// Take requirements out of a document (S11, SW-36): drafted by the AI service or marked by hand. The page
// lists the documents worked on; opening one shows it beside its drafts. Only what the reader ticks is
// added to the project.
export default function Intake() {
  const { t, lang } = useI18n();
  const { projectId } = useParams();
  const { user } = useAuth();
  const allowed = can(roleIn(user, projectId), "write");
  const [params, setParams] = useSearchParams();
  const openId = params.get("doc"); // the document shown, if any
  const [mode, setMode] = useState("auto");
  const [file, setFile] = useState(null); // chosen, not yet read
  const [over, setOver] = useState(false); // a file is being dragged over the drop area
  const [job, setJob] = useState(null);
  const [runs, setRuns] = useState(null); // the documents of this project
  const [find, setFind] = useState("");
  const [naming, setNaming] = useState(null); // { id, name } while renaming
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const picker = useRef(null);
  const sent = useRef(null); // the run started from this screen, whose file is done with once it is read

  const load = () => get(`/projects/${projectId}/intake`).then((all) => setRuns(all ?? [])).catch((e) => setError(e.message));
  const openDoc = (id) => { setError(null); setParams({ doc: String(id) }); };
  const back = () => { setError(null); setParams({}); };

  useEffect(() => {
    if (allowed && !openId) load();
  }, [projectId, allowed, openId]);

  useEffect(() => {
    if (!allowed || !openId) return setJob(null);
    if (String(job?.id) === openId) return;
    let live = true;
    setJob(null);
    get(`/intake/${openId}`)
      .then((run) => live && setJob(run))
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [openId, allowed]);

  const shown = job && String(job.id) === openId ? job : null;
  const running = shown?.status === "running";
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
    if (!job.result?.reason) setFile(null);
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
      openDoc(run.id);
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  const rename = async (e) => {
    e.preventDefault();
    const { id, name } = naming;
    if (!name.trim()) return;
    setNaming(null);
    try {
      await patch(`/intake/${id}`, { name: name.trim() });
      setJob((now) => (now?.id === id ? { ...now, name: name.trim() } : now));
      if (!openId) load();
    } catch (err) {
      setError(err.message);
    }
  };

  const remove = async (run) => {
    if (!(await confirm(run.name || run.filename, t("intake.confirmDelete")))) return;
    try {
      await del(`/intake/${run.id}`);
      if (openId) back();
      else load();
    } catch (err) {
      setError(err.message);
    }
  };

  if (!allowed) return <p role="alert" className="msg error">{t("intake.notAllowed")}</p>;
  const day = (iso) => new Date(iso).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "short", timeStyle: "short" });
  const wanted = find.trim().toLocaleLowerCase();
  const found = (runs ?? []).filter((r) => `${r.name} ${r.filename}`.toLocaleLowerCase().includes(wanted));
  const result = shown?.result;
  return (
    <section>
      <h1 className="screen-title on-banner">{t("nav.intake")}</h1>
      {error && <p role="alert" className="msg error">{error}</p>}

      {!openId && (
        <>
          <form onSubmit={submit}>
            <div
              className={`intake-drop${over ? " over" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
              onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
            >
              <input ref={picker} type="file" className="sr-only" tabIndex={-1} aria-label={t("intake.file")} accept={ACCEPT} onChange={(e) => { take(e.target.files[0]); e.target.value = ""; }} />
              <Icon name="import" size={28} />
              <span className="intake-name">
                <strong>{file ? file.name : t("intake.drop")}</strong>
                <span className="muted">{t("intake.types")}</span>
              </span>
              {file && <button type="button" onClick={() => setFile(null)}>{t("common.cancel")}</button>}
              <button type="button" className={file ? undefined : "primary"} onClick={() => picker.current.click()}>{t(file ? "intake.other" : "intake.choose")}</button>
            </div>
            {file && (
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
                <button type="submit" className="primary" disabled={sending}>{t(mode === "auto" ? "intake.start" : "intake.open")}</button>
              </div>
            )}
          </form>

          <div className="intake-head intake-works">
            <h2>{t("intake.works")} <span className="badge">{runs?.length ?? 0}</span></h2>
            <input type="search" aria-label={t("intake.search")} placeholder={t("intake.search")} value={find} onChange={(e) => setFind(e.target.value)} />
          </div>
          {runs?.length === 0 && <p className="muted">{t("intake.noWorks")}</p>}
          {found.length > 0 && (
            <table className="grid intake-table">
              <thead>
                <tr>
                  <th scope="col">{t("intake.col.name")}</th>
                  <th scope="col">{t("intake.document")}</th>
                  <th scope="col">{t("intake.col.changed")}</th>
                  <th scope="col">{t("intake.col.progress")}</th>
                  <th scope="col"><span className="sr-only">{t("intake.more")}</span></th>
                </tr>
              </thead>
              <tbody>
                {found.map((r) => (
                  <tr key={r.id}>
                    <td><button type="button" className="linkish" onClick={() => openDoc(r.id)}>{r.name || r.filename}</button></td>
                    <td>{r.filename}</td>
                    <td>{day(r.updated_at ?? r.created_at)}</td>
                    <td>
                      {r.status === "failed" ? <span className="badge red">{t("intake.failedShort")}</span>
                        : r.status === "running" ? <span className="badge yellow">{r.progress} %</span>
                        : <span className="intake-progress"><span className="meter green"><span style={{ width: `${r.total ? (100 * r.added) / r.total : 0}%` }} /></span>{r.added}/{r.total}</span>}
                    </td>
                    <td className="actions">
                      <button type="button" onClick={() => openDoc(r.id)}>{t("intake.openWork")}</button>
                      <More label={`${t("intake.more")}: ${r.name || r.filename}`}>
                        <button type="button" onClick={() => setNaming({ id: r.id, name: r.name })}><Icon name="edit" size={14} /> {t("intake.rename")}</button>
                        {r.status !== "running" && <button type="button" className="intake-danger" onClick={() => remove(r)}><Icon name="trash" size={14} /> {t("common.delete")}</button>}
                      </More>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      {openId && shown?.status !== "done" && (
        <button type="button" onClick={back}><Icon name="chevronLeft" size={14} /> {t("intake.works")}</button>
      )}
      {running && (
        <div className="card" role="status">
          <div>{t("intake.running").replace("{file}", shown.filename)} {shown.progress} %</div>
          <span className="meter green"><span style={{ width: `${shown.progress}%` }} /></span>
        </div>
      )}
      {shown?.status === "failed" && (
        <p role="alert" className="msg error">{shown.error === "model unavailable" ? t("intake.unavailable") : t("intake.failed")}</p>
      )}
      {shown?.status === "done" && (result.reason
        ? <>
            <button type="button" onClick={back}><Icon name="chevronLeft" size={14} /> {t("intake.works")}</button>
            <p className="msg error" role="alert">{t(`intake.note.${result.reason}`)}</p>
          </>
        : <Workbench key={shown.id} projectId={projectId} run={shown} onBack={back} onRename={() => setNaming({ id: shown.id, name: shown.name })} onDelete={() => remove(shown)} />
      )}

      {naming && (
        <Modal title={t("intake.rename")} onClose={() => setNaming(null)}>
          <form onSubmit={rename} className="form-grid">
            <label><span>{t("intake.col.name")}</span><input value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} maxLength={200} required /></label>
            <div className="modal-actions">
              <button type="button" onClick={() => setNaming(null)}>{t("common.cancel")}</button>
              <button type="submit" className="primary">{t("common.save")}</button>
            </div>
          </form>
        </Modal>
      )}
      {confirmDialog}
    </section>
  );
}
