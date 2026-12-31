import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// What can be done at once to the ticked rows of a list.
export default function BulkBar({ count, canReview, canWrite, canDelete, canLink, busy, onStatus, onAssign, onLink, onDelete, onClear }) {
  const { t } = useI18n();
  return (
    <div className="bulk-bar" role="group" aria-label={t("bulk.actions")}>
      <b>{count} {t("bulk.selected")}</b>
      {canReview && (
        <>
          <button type="button" disabled={busy} onClick={() => onStatus("validated")}>{t("bulk.validate")}</button>
          <button type="button" disabled={busy} onClick={() => onStatus("rejected")}>{t("bulk.reject")}</button>
          <button type="button" disabled={busy} onClick={() => onStatus("not_reviewed")}>{t("bulk.reset")}</button>
        </>
      )}
      {canWrite && <button type="button" disabled={busy} onClick={onAssign}><Icon name="userPlus" />{t("bulk.assign")}</button>}
      {canLink && onLink && <button type="button" disabled={busy} onClick={onLink}><Icon name="link" />{t("bulk.link")}</button>}
      {canDelete && <button type="button" className="danger" disabled={busy} onClick={onDelete}><Icon name="trash" />{t("common.delete")}</button>}
      <button type="button" className="bulk-clear" disabled={busy} onClick={onClear}>{t("bulk.clear")}</button>
    </div>
  );
}
