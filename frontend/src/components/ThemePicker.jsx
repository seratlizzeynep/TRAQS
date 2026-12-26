import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// Where the colours of the interface are chosen. There is one set so far; others will be listed here.
export default function ThemePicker() {
  const { t } = useI18n();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  return (
    <div className="theme-picker" ref={box} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" className="top-icon" aria-expanded={open} aria-label={t("theme.title")} title={t("theme.title")} onClick={() => setOpen(!open)}>
        <Icon name="palette" />
      </button>
      {open && (
        <div className="theme-list">
          <strong>{t("theme.title")}</strong>
          <button type="button" aria-pressed="true" onClick={() => setOpen(false)}>
            <span className="theme-dots" aria-hidden="true"><i style={{ background: "#3c2a40" }} /><i style={{ background: "#baa576" }} /><i style={{ background: "#f6f1ea" }} /></span>
            {t("theme.plum")}
            <Icon name="check" />
          </button>
          <small>{t("theme.more")}</small>
        </div>
      )}
    </div>
  );
}
