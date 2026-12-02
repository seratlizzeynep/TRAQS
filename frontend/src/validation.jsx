import { useState } from "react";
import { useI18n } from "./i18n.jsx";

export const STATUS = { not_reviewed: ["notReviewed", "yellow"], validated: ["validated", "green"], rejected: ["rejected", "red"] };

// Badge for the validation status of an object. When a reviewer has set it, clicking the badge
// shows who did it and when (date and time).
export function StatusBadge({ obj }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [key, color] = STATUS[obj.validation_status] ?? STATUS.not_reviewed;
  if (!obj.validated_by) return <span className={`badge ${color}`}>{t(`status.${key}`)}</span>;
  const when = new Date(obj.validated_at).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  return (
    <span>
      <button type="button" className={`badge ${color}`} aria-expanded={open} onClick={() => setOpen(!open)}>{t(`status.${key}`)}</button>
      {open && <span className="muted" role="status"> {t("status.by")} {obj.validated_by}, {when}</span>}
    </span>
  );
}
