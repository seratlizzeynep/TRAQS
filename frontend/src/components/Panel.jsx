import { useId, useState } from "react";

// A card with a header that opens and closes it. The choice is remembered in this browser.
export default function Panel({ id, title, badge, className = "", children, ...rest }) {
  const key = `traqs.panel.${id}`;
  const bodyId = useId();
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== "closed"; } catch { return true; }
  });
  const toggle = () => {
    setOpen(!open);
    try { open ? localStorage.setItem(key, "closed") : localStorage.removeItem(key); } catch { /* storage unavailable */ }
  };
  return (
    <div className={`card panel ${className}`} {...rest}>
      <h2 className="panel-head">
        <button type="button" aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
          <span>{title}</span>
          {badge}
          <span className="chevron" aria-hidden="true" />
        </button>
      </h2>
      {/* hidden, not removed: what was typed inside stays */}
      <div id={bodyId} className="panel-body" hidden={!open}>{children}</div>
    </div>
  );
}
