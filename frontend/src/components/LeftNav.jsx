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

// the width the reader may drag the menu to, in pixels
const MIN_WIDTH = 210;
const MAX_WIDTH = 440;
const clampWidth = (w) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(w)));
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
  // which side of the screen the menu is on, and how wide it is: both the reader's own choice
  const [right, setRight] = useState(() => stored("traqs.navSide") === "right");
  const move = () => {
    setRight(!right);
    store("traqs.navSide", right ? "left" : "right");
  };
  const [width, setWidth] = useState(() => (Number(stored("traqs.navWidth")) ? clampWidth(Number(stored("traqs.navWidth"))) : 264));
  const resize = (w) => {
    setWidth(clampWidth(w));
    store("traqs.navWidth", String(clampWidth(w)));
  };
  const drag = (e) => {
    e.preventDefault();
    const box = e.currentTarget.parentElement.getBoundingClientRect();
    const onMove = (ev) => resize(right ? box.right - ev.clientX : ev.clientX - box.left);
    const stop = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  };
  const nudge = (e) => {
    const step = { ArrowLeft: -16, ArrowRight: 16 }[e.key];
    if (!step) return;
    e.preventDefault();
    resize(width + (right ? -step : step));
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
    <nav className={`leftnav ${wide ? "wide" : "narrow"}${right ? " right" : ""}`} style={{ "--nav-width": `${width}px` }} aria-label={t("nav.label")}>
      <div className="leftnav-head">
        <span>{t("nav.menu")}</span>
        <button type="button" className="leftnav-toggle leftnav-side" aria-label={t(right ? "nav.toLeft" : "nav.toRight")} title={t(right ? "nav.toLeft" : "nav.toRight")} onClick={move}>
          <Icon name="swap" size={14} />
        </button>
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
                      <NavLink to={`/projects/${projectId}/${i.path}/${b}`} className={({ isActive }) => (isActive ? "active" : undefined)} aria-label={t(`${i.branchLabel}.${b}`)} onClick={(e) => e.currentTarget.blur()}><Branch label={t(`${i.branchLabel}.${b}`)} /></NavLink>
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
        <div className="leftnav-resize" role="separator" tabIndex={0} aria-orientation="vertical" aria-label={t("nav.resize")} title={t("nav.resize")}
          aria-valuenow={width} aria-valuemin={MIN_WIDTH} aria-valuemax={MAX_WIDTH} onPointerDown={drag} onKeyDown={nudge} />
      )}
    </nav>
  );
}
