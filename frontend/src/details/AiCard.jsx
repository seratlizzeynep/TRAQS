import Panel from "../components/Panel.jsx";
import { useI18n } from "../i18n.jsx";

// The assistant's actions; none of them is available yet.
export default function AiCard() {
  const { t } = useI18n();
  const off = { disabled: true, title: t("common.unavailable") };
  return (
    <Panel id="ai" title={t("ai.title")}>
      <div className="toolbar">
        <button type="button" {...off}>{t("detail.classify")}</button>
        <button type="button" {...off}>{t("detail.checkQuality")}</button>
        <button type="button" {...off}>{t("detail.rewrite")}</button>
      </div>
      <p className="empty-note">{t("ai.empty")}</p>
      <div className="toolbar">
        <button type="button" className="primary" {...off}>{t("common.accept")}</button>
        <button type="button" {...off}>{t("common.edit")}</button>
        <button type="button" {...off}>{t("common.reject")}</button>
      </div>
    </Panel>
  );
}
