import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon.jsx";

// Three dots that open what can be done with a table row. The menu is drawn over the page,
// so that neither the table's scroll box nor the sticky cells cut it off.
export default function RowMenu({ label, children }) {
  const [at, setAt] = useState(null); // where the menu opens, or null while it is shut
  const button = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    if (!at) return undefined;
    const shut = () => setAt(null);
    const outside = (e) => { if (!menu.current?.contains(e.target) && !button.current.contains(e.target)) shut(); };
    const escape = (e) => { if (e.key === "Escape") { shut(); button.current.focus(); } };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", shut, true);
      window.removeEventListener("resize", shut);
    };
  }, [at]);
  const toggle = () => {
    if (at) return setAt(null);
    const box = button.current.getBoundingClientRect();
    const up = box.bottom + 150 > window.innerHeight;
    setAt({ right: Math.max(window.innerWidth - box.right, 8), ...(up ? { bottom: window.innerHeight - box.top + 4 } : { top: box.bottom + 4 }) });
  };
  return (
    <>
      <button ref={button} type="button" className="row-more" aria-haspopup="true" aria-expanded={!!at} aria-label={label} title={label} onClick={toggle}><Icon name="more" size={16} /></button>
      {at && createPortal(<div ref={menu} className="row-menu" style={at} onClick={() => setAt(null)}>{children}</div>, document.body)}
    </>
  );
}
