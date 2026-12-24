import { useEffect, useState } from "react";
import { get, post, put } from "./api.js";
import Panel from "./components/Panel.jsx";
import { useI18n } from "./i18n.jsx";
import { STATUS } from "./validation.jsx";

// Validation of one object (S4): choose the approvers (writers), cast your decision and press Save (approvers/reviewers).
export default function ValidationCard({ obj, projectId, userId, canWrite, canReview, onChange }) {
  const { t } = useI18n();
  const approvals = obj.approvals ?? [];
  const [reviewers, setReviewers] = useState([]);
  const [chosen, setChosen] = useState(approvals.map((a) => a.user_id));
  const mine = approvals.find((a) => a.user_id === userId);
  const [vote, setVote] = useState(mine?.vote ?? obj.validation_status);
  const [message, setMessage] = useState(null);

  useEffect(() => { if (canWrite) get(`/projects/${projectId}/reviewers`).then((r) => setReviewers(Array.isArray(r) ? r : [])).catch(() => setReviewers([])); }, [canWrite, projectId]);
  useEffect(() => { setChosen((obj.approvals ?? []).map((a) => a.user_id)); }, [obj.approvals]);
  useEffect(() => { setVote(mine?.vote ?? obj.validation_status); }, [mine?.vote, obj.validation_status]);

  const run = async (fn) => {
    setMessage(null);
    try { onChange(await fn()); setMessage(t("validation.saved")); } catch (e) { setMessage(e.message); }
  };
  const toggle = (id) => setChosen(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);
  const canVote = canReview && (approvals.length === 0 || !!mine);

  return (
    <Panel id="validation" title={t("validation.title")}>
      {canWrite && (
        <fieldset style={{ border: 0, padding: 0, margin: "0 0 .6rem" }}>
          <legend className="muted">{t("validation.approvers")}</legend>
          {reviewers.length === 0 ? <span className="muted">{t("validation.noReviewers")}</span> : reviewers.map((r) => (
            <label key={r.id} style={{ display: "block" }}>
              <input type="checkbox" checked={chosen.includes(r.id)} onChange={() => toggle(r.id)} /> {r.username}
            </label>
          ))}
          <button type="button" onClick={() => run(() => put(`/objects/${obj.id}/approvers`, { user_ids: chosen }))}>{t("validation.saveApprovers")}</button>
        </fieldset>
      )}
      {canVote ? (
        <div className="toolbar">
          <label>{t("validation.myVote")}{" "}
            <select value={vote} onChange={(e) => setVote(e.target.value)}>
              {Object.entries(STATUS).map(([value, [key]]) => <option key={value} value={value}>{t(`status.${key}`)}</option>)}
            </select>
          </label>
          <button type="button" className="primary" onClick={() => run(() => post(`/objects/${obj.id}/validation`, { status: vote }))}>{t("validation.save")}</button>
        </div>
      ) : canReview ? <span className="muted">{t("validation.notChosen")}</span> : null}
      {message && <p role="status" className="muted">{message}</p>}
    </Panel>
  );
}
