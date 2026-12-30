import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { get, post } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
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

// Upload a document and read the requirements drafted from it (S11, SW-36). Nothing is created here:
// accepting a draft belongs to the suggestion queue.
export default function Intake() {
  const { t } = useI18n();
  const { projectId } = useParams();
  const { user } = useAuth();
  const allowed = can(roleIn(user, projectId), "write");
  const [file, setFile] = useState(null);
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [sending, setSending] = useState(false);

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

  const submit = async (e) => {
    e.preventDefault();
    if (!file) return;
    setError(null);
    if (file.size > MAX_FILE_BYTES) return setError(t("intake.tooLarge"));
    setSending(true);
    try {
      setJob(await post(`/projects/${projectId}/intake`, { filename: file.name, content: await base64(file) }));
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  };

  if (!allowed) return <p role="alert" className="msg error">{t("intake.notAllowed")}</p>;
  const result = job?.result;
  const drafts = result?.drafts ?? [];
  return (
    <section>
      <h1 className="screen-title on-banner">{t("nav.intake")}</h1>
      <form className="card intake-form" onSubmit={submit}>
        <p className="muted">{t("intake.help")}</p>
        <div className="toolbar">
          <input type="file" aria-label={t("intake.file")} accept=".pdf,.txt,.md,application/pdf,text/plain" onChange={(e) => setFile(e.target.files[0] ?? null)} />
          <button type="submit" className="primary" disabled={!file || sending || running}>{t("intake.start")}</button>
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
          <h2>{t("intake.drafts")} <span className="badge">{drafts.length}</span></h2>
          <p className="muted">{job.filename}{result.model ? ` · ${result.model}` : ""}</p>
          {result.reason && <p className="msg error" role="alert">{t(`intake.note.${result.reason}`)}</p>}
          {result.parts_not_read > 0 && <p className="msg error">{t("intake.partsNotRead").replace("{n}", result.parts_not_read)}</p>}
          {result.unreadable_answers > 0 && <p className="msg error">{t("intake.unreadableAnswers").replace("{n}", result.unreadable_answers)}</p>}
          {!result.reason && drafts.length === 0 && <p>{t("intake.none")}</p>}
          {drafts.length > 0 && (
            <>
              <p className="mock-note" role="note">{t("intake.suggestion")}</p>
              <table className="grid intake-drafts">
                <thead>
                  <tr>
                    <th scope="col">{t("intake.col.level")}</th>
                    <th scope="col">{t("intake.col.requirement")}</th>
                    <th scope="col">{t("intake.col.confidence")}</th>
                  </tr>
                </thead>
                <tbody>
                  {drafts.map((d, i) => (
                    <tr key={i}>
                      <td>{d.level ? <span className="badge">{d.level}</span> : "–"}</td>
                      <td><strong>{d.heading}</strong><div>{d.text}</div></td>
                      <td><span className={`badge ${tone(d.confidence)}`}>{Math.round(d.confidence * 100)} %</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
    </section>
  );
}
