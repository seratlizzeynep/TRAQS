import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

const FOCUSABLE = "input:not(:disabled), select:not(:disabled), textarea:not(:disabled), button:not(:disabled), a[href]";

// Pop-up window. Focus starts on the first field (or button), stays inside, and returns to the opener.
export default function Modal({ title, onClose, children, role = "dialog", closeOnBackdrop = false, wide = false, describedBy, closeLabel }) {
  const box = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const before = document.activeElement;
    const body = box.current.querySelector(".modal-content");
    (body.querySelector("input, select, textarea") ?? body.querySelector("button, a[href]"))?.focus();
    return () => before?.focus?.();
  }, []);

  const onKeyDown = (e) => {
    e.stopPropagation(); // a pop-up opened from a pop-up keeps its own keys
    if (e.key === "Escape") onClose();
    if (e.key !== "Tab") return;
    const items = [...box.current.querySelectorAll(FOCUSABLE)];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => closeOnBackdrop && e.target === e.currentTarget && onClose()} onKeyDown={onKeyDown}>
      <div className={wide ? "modal wide" : "modal"} ref={box} role={role} aria-modal="true" aria-labelledby={titleId} aria-describedby={describedBy}>
        <h2 id={titleId}>{title}</h2>
        {closeLabel && <button type="button" className="modal-close" aria-label={closeLabel} title={closeLabel} onClick={onClose}>×</button>}
        <div className="modal-content">{children}</div>
      </div>
    </div>,
    document.body
  );
}
