import { useState } from "react";
import { useI18n } from "./i18n.jsx";

export const STATUS = { not_reviewed: ["notReviewed", "yellow"], validated: ["validated", "green"], rejected: ["rejected", "red"] };

// Badge for the validation status of an object. Clicking it shows who decided and when (date and time);
// with chosen approvers it lists every approver and their decision.
export function StatusBadge({ obj }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [key, color] = STATUS[obj.validation_status] ?? STATUS.not_reviewed;
  const approvals = obj.approvals ?? [];
  // "Validated(2)": how many people validated it
  const count = approvals.length > 0 ? approvals.filter((a) => a.vote === "validated").length : obj.validated_by ? 1 : 0;
  const label = obj.validation_status === "validated" ? `${t(`status.${key}`)}(${count})` : t(`status.${key}`);
  if (!obj.validated_by && approvals.length === 0) return <span className={`badge ${color}`}>{t(`status.${key}`)}</span>;
  const fmt = (iso) => new Date(iso).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
  return (
    <span>
      <button type="button" className={`badge ${color}`} aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && (approvals.length > 0 ? (
        <ul className="muted" role="status" style={{ margin: ".3rem 0", paddingLeft: "1.2rem", fontWeight: "normal", fontSize: ".85rem" }}>
          {approvals.map((a) => (
            <li key={a.user_id}>{a.username}: {a.voted_at ? `${t(`status.${STATUS[a.vote][0]}`)}, ${fmt(a.voted_at)}` : t("status.pending")}</li>
          ))}
        </ul>
      ) : (
        <span className="muted" role="status"> {t("status.by")} {obj.validated_by}, {fmt(obj.validated_at)}</span>
      ))}
    </span>
  );
}
