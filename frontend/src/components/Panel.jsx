import { createContext, useContext, useId, useState } from "react";

// Inside a window with tabs the cards are shown open, without their folding header.
export const Bare = createContext(false);

// A card with a header that opens and closes it. The choice is remembered in this browser.
export default function Panel({ id, title, badge, className = "", children, ...rest }) {
  const bare = useContext(Bare);
  const key = `traqs.panel.${id}`;
  const bodyId = useId();
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== "closed"; } catch { return true; }
  });
  const toggle = () => {
    setOpen(!open);
    try { open ? localStorage.setItem(key, "closed") : localStorage.removeItem(key); } catch { /* storage unavailable */ }
  };
  if (bare) return <div className={`bare-card ${className}`} {...rest}><h3>{title} {badge}</h3>{children}</div>;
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
