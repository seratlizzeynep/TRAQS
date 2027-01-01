import { useEffect, useState } from "react";
import { useI18n } from "../i18n.jsx";

const SIZES = ["tight", "normal", "roomy"];
const KEY = "traqs.rows";

// How tall the rows of every table are; the choice is kept in this browser.
export default function RowHeight() {
  const { t } = useI18n();
  const [size, setSize] = useState(() => {
    try { const v = localStorage.getItem(KEY); return SIZES.includes(v) ? v : "normal"; } catch { return "normal"; }
  });
  useEffect(() => {
    document.documentElement.dataset.rows = size;
    try { localStorage.setItem(KEY, size); } catch { /* storage unavailable */ }
  }, [size]);
  return (
    <div className="view-switch row-height" role="group" aria-label={t("table.rowHeight")}>
      {SIZES.map((v) => <button key={v} type="button" aria-pressed={size === v} onClick={() => setSize(v)}>{t(`table.rows.${v}`)}</button>)}
    </div>
  );
}
