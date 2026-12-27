// In every table, a click on a free spot of a row marks that row, so the eye can follow it across.
// A second click takes the mark off. Links, buttons and fields keep doing only their own job.
const CONTROLS = "a, button, input, select, textarea, label, summary, [role=button], .col-handle";

export function pickRow(event) {
  const target = event.target;
  if (!(target instanceof Element) || target.closest(CONTROLS)) return;
  const row = target.closest("table tbody tr");
  if (!row || row.matches(".empty-row, .gap-row")) return;
  if (window.getSelection()?.toString()) return; // the reader was selecting text
  const picked = row.hasAttribute("data-picked");
  row.parentElement.querySelectorAll(":scope > tr[data-picked]").forEach((other) => other.removeAttribute("data-picked"));
  if (!picked) row.setAttribute("data-picked", "");
}
