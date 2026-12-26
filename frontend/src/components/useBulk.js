import { useState } from "react";
import { put } from "../api.js";

// Ticking the rows of a list and acting on all of them at once. Only what is on the screen is acted
// on: a row that a filter or the search hides is not.
export function useBulk(rows, reload) {
  const [ticked, setTicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(0); // how many of the last action did not happen
  const chosen = rows.filter((o) => ticked.has(o.id));
  const all = rows.length > 0 && chosen.length === rows.length;
  const tick = (id) => setTicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });
  const clear = () => setTicked(new Set());
  const run = async (act) => {
    setBusy(true);
    let failed = 0;
    for (const o of chosen) {
      try {
        await act(o);
      } catch (e) {
        if (e?.status !== 404) failed += 1; // already gone with the object above it
      }
    }
    setRefused(failed);
    clear();
    setBusy(false);
    reload();
  };
  // the chosen people are added to those who already have to approve
  const assign = (ids) => run((o) => put(`/objects/${o.id}/approvers`, { user_ids: [...new Set([...(o.approvals ?? []).map((a) => a.user_id), ...ids])] }));
  return {
    chosen, busy, refused, all, tick, clear, run, assign,
    has: (id) => ticked.has(id),
    tickAll: () => setTicked(all ? new Set() : new Set(rows.map((o) => o.id))),
    reset: () => { clear(); setRefused(0); },
  };
}
