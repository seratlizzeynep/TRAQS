import { useState } from "react";
import { useI18n } from "../i18n.jsx";

const MIN = 60;
const STEP = 20;

// Columns the reader can widen or narrow by dragging the right edge of a header (or with the arrow
// keys on it). Widths are kept in this browser; a double click goes back to automatic widths.
//   const cols = useColumnResize("name", ["a", "b"]);
//   <table {...cols.table}> {cols.colgroup} ... <th {...cols.th("a")}>A{cols.handle("a", "A")}</th>
export function useColumnResize(storageKey, ids) {
  const { t } = useI18n();
  const key = `traqs.colw.${storageKey}`;
  const [widths, setWidths] = useState(() => {
    try { return JSON.parse(localStorage.getItem(key)) || null; } catch { return null; }
  });

  const store = (next) => {
    setWidths(next);
    try { next ? localStorage.setItem(key, JSON.stringify(next)) : localStorage.removeItem(key); } catch { /* storage unavailable */ }
  };
  const widthOf = (w, id) => w?.[id] ?? 160;
  // the widths on screen now, so that fixing one column does not make the others jump
  const measure = (handle) =>
    Object.fromEntries([...handle.closest("tr").querySelectorAll("th[data-col]")].map((th) => [th.dataset.col, th.offsetWidth || widthOf(widths, th.dataset.col)]));

  const start = (e, id) => {
    e.preventDefault();
    const base = measure(e.currentTarget);
    const x = e.clientX;
    let next = base;
    const move = (ev) => {
      next = { ...base, [id]: Math.max(MIN, base[id] + ev.clientX - x) };
      setWidths(next);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      store(next);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const onKeyDown = (e, id) => {
    const delta = e.key === "ArrowRight" ? STEP : e.key === "ArrowLeft" ? -STEP : 0;
    if (!delta) return;
    e.preventDefault();
    const base = measure(e.currentTarget);
    store({ ...base, [id]: Math.max(MIN, base[id] + delta) });
  };

  return {
    table: widths ? { style: { tableLayout: "fixed", width: ids.reduce((sum, id) => sum + widthOf(widths, id), 0), minWidth: "100%" } } : {},
    colgroup: widths && <colgroup>{ids.map((id, i) => <col key={id} style={i === ids.length - 1 ? undefined : { width: widthOf(widths, id) }} />)}</colgroup>,
    th: (id, label) => ({ "data-col": id, scope: "col", "aria-label": label }),
    handle: (id, label) => (
      <span className="col-resize" role="separator" aria-orientation="vertical" tabIndex={0}
        aria-label={`${t("table.resize")}: ${label}`} title={t("table.resizeHint")}
        onPointerDown={(e) => start(e, id)} onKeyDown={(e) => onKeyDown(e, id)} onDoubleClick={() => store(null)} />
    ),
  };
}
