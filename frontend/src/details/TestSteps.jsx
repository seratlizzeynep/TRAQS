import { useState } from "react";
import { put } from "../api.js";
import Panel from "../components/Panel.jsx";
import { useI18n } from "../i18n.jsx";

// What must hold before a test case starts, and its steps with what each should show.
export default function TestSteps({ objectId, details, writable, onChange }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState(null); // { precondition, steps } while being edited
  const [error, setError] = useState(false);
  const edit = () => setDraft({ precondition: details.precondition, steps: details.steps.length ? details.steps : [{ action: "", expected: "" }] });
  const step = (i, field, value) => setDraft({ ...draft, steps: draft.steps.map((s, n) => (n === i ? { ...s, [field]: value } : s)) });
  const save = async (e) => {
    e.preventDefault();
    try {
      onChange(await put(`/objects/${objectId}/details`, { precondition: draft.precondition, steps: draft.steps.filter((s) => s.action.trim()) }));
      setDraft(null);
      setError(false);
    } catch {
      setError(true);
    }
  };
  const table = (steps, cell) => (
    <table className="steps-table">
      <thead><tr><th>#</th><th>{t("details.action")}</th><th>{t("details.expected")}</th></tr></thead>
      <tbody>{steps.map((s, i) => <tr key={i}><td>{i + 1}</td><td>{cell(s, i, "action", "details.action")}</td><td>{cell(s, i, "expected", "details.expected")}</td></tr>)}</tbody>
    </table>
  );
  return (
    <Panel id="steps" title={t("details.steps")}>
      {error && <p role="alert" className="error">{t("common.error")}</p>}
      {draft === null ? (
        <>
          {details.precondition && <p className="prose"><b>{t("details.precondition")}:</b> {details.precondition}</p>}
          {details.steps.length ? table(details.steps, (s, _i, field) => s[field]) : <p className="muted">{t("details.noSteps")}</p>}
          {writable && <button type="button" onClick={edit}>{t("details.editSteps")}</button>}
        </>
      ) : (
        <form onSubmit={save} className="detail-form">
          <textarea rows={2} aria-label={t("details.precondition")} placeholder={t("details.precondition")} value={draft.precondition} onChange={(e) => setDraft({ ...draft, precondition: e.target.value })} />
          {table(draft.steps, (s, i, field, label) => <textarea rows={2} aria-label={`${t(label)} ${i + 1}`} value={s[field]} onChange={(e) => step(i, field, e.target.value)} />)}
          <div className="toolbar">
            <button type="button" onClick={() => setDraft({ ...draft, steps: [...draft.steps, { action: "", expected: "" }] })}>{t("details.addStep")}</button>
            <button className="primary" type="submit">{t("common.save")}</button>
            <button type="button" onClick={() => setDraft(null)}>{t("common.cancel")}</button>
          </div>
        </form>
      )}
    </Panel>
  );
}
