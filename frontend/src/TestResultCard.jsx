import { useState } from "react";
import { post } from "./api.js";
import Panel from "./components/Panel.jsx";
import { useI18n } from "./i18n.jsx";

const RESULTS = ["not_run", "passed", "failed"];

// The outcome of a test case; recording a failure notifies those who look after it.
export default function TestResultCard({ obj, writable, onChange }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  const current = obj.test_result ?? "not_run";
  const record = (result) => {
    setFailed(false);
    post(`/objects/${obj.id}/test-result`, { result }).then(onChange).catch(() => setFailed(true));
  };
  return (
    <Panel id="test-result" title={t("testResult.title")}>
      <div className="toolbar test-results" role="group" aria-label={t("testResult.title")}>
        {RESULTS.map((r) => (
          <button key={r} type="button" className={`result-${r}`} aria-pressed={current === r} disabled={!writable} onClick={() => current !== r && record(r)}>{t(`testResult.${r}`)}</button>
        ))}
      </div>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
    </Panel>
  );
}
