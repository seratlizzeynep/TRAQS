import { useI18n } from "./i18n.jsx";

export const STATUS = { not_reviewed: ["notReviewed", "yellow"], validated: ["validated", "green"], rejected: ["rejected", "red"] };

// Badge for the validation status of an object; the reviewer name and date are in the tooltip.
export function StatusBadge({ obj }) {
  const { t } = useI18n();
  const [key, color] = STATUS[obj.validation_status] ?? STATUS.not_reviewed;
  const who = obj.validated_by ? `${t("status.by")} ${obj.validated_by}, ${new Date(obj.validated_at).toLocaleString()}` : undefined;
  return <span className={`badge ${color}`} title={who}>{t(`status.${key}`)}</span>;
}
