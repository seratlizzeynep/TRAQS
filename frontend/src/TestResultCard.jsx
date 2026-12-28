import { useState } from "react";
import { post } from "./api.js";
import Panel from "./components/Panel.jsx";
import { useI18n } from "./i18n.jsx";

const RESULTS = ["not_run", "passed", "failed"];

// The outcome of a test case, recorded only on save; recording a failure notifies those who look after it.
export default function TestResultCard({ obj, writable, onChange }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const current = obj.test_result ?? "not_run";
  const [picked, setPicked] = useState(null); // chosen but not saved yet
  const shown = picked ?? current;
  const choose = (result) => {
    setFailed(false);
    setPicked(result === current ? null : result);
  };
  const save = () => {
    setFailed(false);
    post(`/objects/${obj.id}/test-result`, { result: picked })
      .then((updated) => { setPicked(null); onChange(updated); })
      .catch(() => setFailed(true));
  };
  return (
    <Panel id="test-result" title={t("testResult.title")}>
      <div className="toolbar test-results" role="group" aria-label={t("testResult.title")}>
        {RESULTS.map((r) => (
          <button key={r} type="button" className={`result-${r}`} aria-pressed={shown === r} disabled={!writable} onClick={() => choose(r)}>{t(`testResult.${r}`)}</button>
        ))}
      </div>
      {picked && (
        <div className="modal-actions">
          <button type="button" onClick={() => choose(current)}>{t("testResult.cancel")}</button>
          <button type="button" className="primary" onClick={save}>{t("common.save")}</button>
        </div>
      )}
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
    </Panel>
  );
}
