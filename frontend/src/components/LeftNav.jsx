import { Fragment, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { navFor } from "../nav.js";
import { roleIn, roleLabel } from "../permissions.js";
import Icon from "./Icon.jsx";

// the sections that begin with a heading of their own
const GROUPS = { tests: "nav.group.quality", baselines: "nav.group.tracking" };

// the size the reader may drag the menu to, in pixels
const LIMITS = { width: [76, 440], height: [180, 900] };
const clamp = (side, v) => Math.min(LIMITS[side][1], Math.max(LIMITS[side][0], Math.round(v)));
const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };

// "UR – User requirement" shows its code as a small tag in front of the name.
function Branch({ label }) {
  const [code, name] = label.split(" – ");
  return name ? <><b className="branch-code">{code}</b><span>{name}</span></> : <span>{label}</span>;
}

export default function LeftNav({ projectId }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const role = roleIn(user, projectId);
  const items = navFor(role);
  // wide by default; the choice is remembered in this browser
  const [wide, setWide] = useState(() => stored("traqs.nav") !== "narrow");
  const widen = () => {
    setWide(!wide);
    store("traqs.nav", wide ? "narrow" : "wide");
  };
  // how wide and how tall the menu is: the reader's own choice (no height: as tall as its entries)
  const [size, setSize] = useState(() => ({
    width: Number(stored("traqs.navWidth")) ? clamp("width", Number(stored("traqs.navWidth"))) : 264,
    height: Number(stored("traqs.navHeight")) ? clamp("height", Number(stored("traqs.navHeight"))) : null,
  }));
  const resize = (next) => setSize((now) => {
    const all = { ...now };
    for (const [side, v] of Object.entries(next)) {
      all[side] = v === null ? null : clamp(side, v);
      store(side === "width" ? "traqs.navWidth" : "traqs.navHeight", all[side] === null ? "" : String(all[side]));
    }
    return all;
  });
  // dragging the right edge, the bottom edge or the corner between them
  const drag = (sides) => (e) => {
    e.preventDefault();
    const box = e.currentTarget.parentElement.getBoundingClientRect();
    const onMove = (ev) => resize({
      ...(sides.includes("width") && { width: ev.clientX - box.left }),
      ...(sides.includes("height") && { height: ev.clientY - box.top }),
    });
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  const nudge = (side) => (e) => {
    const step = (side === "width" ? { ArrowLeft: -16, ArrowRight: 16 } : { ArrowUp: -16, ArrowDown: 16 })[e.key];
    if (!step) return;
    e.preventDefault();
    const now = size[side] ?? e.currentTarget.parentElement.offsetHeight;
    resize({ [side]: now + step });
  };
  const [closed, setClosed] = useState({});
  const [kinds, setKinds] = useState({});

  // a branch is shown once the project has something of that level or test type
  useEffect(() => {
    let current = true;
    const load = () => get(`/projects/${projectId}/kinds`).then((k) => current && setKinds(k ?? {})).catch(() => {});
    load();
    window.addEventListener("traqs:items-changed", load);
    return () => { current = false; window.removeEventListener("traqs:items-changed", load); };
  }, [projectId, pathname]);
  return (
    <nav className={`leftnav ${wide ? "wide" : "narrow"}${size.height ? " sized" : ""}${size.width < 170 ? " icons" : size.width < 250 ? " compact" : ""}`} style={{ "--nav-width": `${size.width}px`, "--nav-height": size.height ? `${size.height}px` : undefined }} aria-label={t("nav.label")}>
      <div className="leftnav-head">
        <span>{t("nav.menu")}</span>
        <button type="button" className="leftnav-toggle" aria-pressed={wide} aria-label={t(wide ? "nav.narrow" : "nav.widen")} title={t(wide ? "nav.narrow" : "nav.widen")} onClick={widen}>
          <Icon name={wide ? "chevronLeft" : "chevronRight"} size={14} />
        </button>
      </div>
      <ul className="leftnav-menu">
        {items.map((i) => {
          const branches = i.branches?.filter((b) => kinds[i.kindKey]?.includes(b)) ?? [];
          const open = !closed[i.key];
          return (
            <Fragment key={i.key}>
            {GROUPS[i.key] && <li className="leftnav-group" aria-hidden="true">{t(GROUPS[i.key])}</li>}
            <li className={branches.length ? "has-branches" : undefined}>
              <div className="nav-row">
                <NavLink
                  title={t(i.labelKey)}
                  to={`/projects/${projectId}/${i.path}`}
                  end={!!i.branches}
                  className={({ isActive }) =>
                    isActive || (i.key === "modules" && pathname.includes("/objects/")) ? "active" : undefined
                  }
                >
                  <span className="nav-icon"><Icon name={i.icon} size={17} /></span>
                  <span>{t(i.labelKey)}</span>
                </NavLink>
                {branches.length > 0 && (
                  <button type="button" className="nav-toggle" aria-expanded={open} aria-label={`${t(open ? "modules.collapse" : "modules.expand")}: ${t(i.labelKey)}`} onClick={() => setClosed({ ...closed, [i.key]: open })}>
                    <span className="chevron" aria-hidden="true" />
                  </button>
                )}
              </div>
              {branches.length > 0 && (open || !wide) && (
                <ul className="nav-branches">
                  {branches.map((b) => (
                    <li key={b}>
                      <NavLink to={`/projects/${projectId}/${i.path}/${b}`} className={({ isActive }) => (isActive ? "active" : undefined)} aria-label={t(`${i.branchLabel}.${b}`)} title={t(`${i.branchLabel}.${b}`)} onClick={(e) => e.currentTarget.blur()}><Branch label={t(`${i.branchLabel}.${b}`)} /></NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
            </Fragment>
          );
        })}
      </ul>
      {wide && (
        <>
          <div className="leftnav-resize across" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={t("nav.resize")} title={t("nav.resize")}
            aria-valuenow={size.width} aria-valuemin={LIMITS.width[0]} aria-valuemax={LIMITS.width[1]} onPointerDown={drag(["width"])} onKeyDown={nudge("width")} />
          <div className="leftnav-resize down" role="separator" tabIndex={0} aria-orientation="horizontal" aria-label={t("nav.resizeHeight")} title={t("nav.resizeHeight")}
            aria-valuenow={size.height ?? undefined} aria-valuemin={LIMITS.height[0]} aria-valuemax={LIMITS.height[1]} onPointerDown={drag(["height"])} onKeyDown={nudge("height")}
            onDoubleClick={() => resize({ height: null })} />
          <div className="leftnav-resize corner" aria-hidden="true" title={t("nav.resizeBoth")} onPointerDown={drag(["width", "height"])} />
        </>
      )}
    </nav>
  );
}
