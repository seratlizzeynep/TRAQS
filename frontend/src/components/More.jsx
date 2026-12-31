import { useEffect, useRef, useState } from "react";
import Icon from "./Icon.jsx";

// Three dots that open a small menu of what can be done with a row.
export default function More({ label, children }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (e.type === "keydown" ? e.key === "Escape" : !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <span className="intake-more" ref={box}>
      <button type="button" aria-haspopup="true" aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}><Icon name="more" size={15} /></button>
      {open && <span className="intake-menu" onClick={() => setOpen(false)}>{children}</span>}
    </span>
  );
}
