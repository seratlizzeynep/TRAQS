import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// Import and export are not built yet (SW-24); the three dots show where they will be. The list floats
// above the page so the table cannot clip it.
export default function ImportExport() {
  const { t } = useI18n();
  const [at, setAt] = useState(null); // where the open list is
  const button = useRef(null);
  const list = useRef(null);
  useEffect(() => {
    if (!at) return undefined;
    const close = (e) => {
      if (e.type === "keydown" ? e.key !== "Escape" : list.current?.contains(e.target) || button.current?.contains(e.target)) return;
      setAt(null);
    };
    const events = ["mousedown", "keydown", "scroll", "resize"];
    events.forEach((name) => window.addEventListener(name, close, true));
    return () => events.forEach((name) => window.removeEventListener(name, close, true));
  }, [at]);
  const open = () => {
    const box = button.current.getBoundingClientRect();
    setAt(at ? null : { top: box.bottom + 6, right: Math.max(8, window.innerWidth - box.right) });
  };
  const off = { type: "button", "aria-disabled": true, title: t("common.unavailable") };
  return (
    <>
      <button type="button" ref={button} className="share-button" aria-expanded={!!at} aria-label={t("modules.share")} title={t("modules.share")} onClick={open}><Icon name="more" /></button>
      {at && createPortal(
        <div ref={list} className="share-menu" role="group" aria-label={t("modules.share")} style={at}>
          <button {...off}><i><Icon name="import" /></i><span><b>{t("modules.import")}</b><small>{t("modules.importHint")}</small></span></button>
          <button {...off}><i><Icon name="export" /></i><span><b>{t("modules.export")}</b><small>{t("modules.exportHint")}</small></span></button>
        </div>,
        document.body
      )}
    </>
  );
}
