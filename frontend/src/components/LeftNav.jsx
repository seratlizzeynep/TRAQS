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

// the two widths of the menu: with names, or only the symbols
const WIDTH = { wide: 264, narrow: 76 };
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
    <nav className={`leftnav wide${wide ? "" : " icons"}`} style={{ "--nav-width": `${wide ? WIDTH.wide : WIDTH.narrow}px` }} aria-label={t("nav.label")}>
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
    </nav>
  );
}
