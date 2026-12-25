import { Fragment, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { navFor } from "../nav.js";
import { roleIn, roleLabel } from "../permissions.js";
import Icon from "./Icon.jsx";
import LogoutButton from "./LogoutButton.jsx";
import ProfileDialog from "./ProfileDialog.jsx";

export default function LeftNav({ projectId }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const role = roleIn(user, projectId);
  const items = navFor(role);
  // wide by default; the choice is remembered in this browser
  const [wide, setWide] = useState(() => {
    try { return localStorage.getItem("traqs.nav") !== "narrow"; } catch { return true; }
  });
  const widen = () => {
    setWide(!wide);
    try { localStorage.setItem("traqs.nav", wide ? "narrow" : "wide"); } catch { /* storage unavailable */ }
  };
  const name = user?.full_name || user?.username || "";
  const [closed, setClosed] = useState({});
  const [profile, setProfile] = useState(false);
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
    <nav className={wide ? "leftnav wide" : "leftnav narrow"} aria-label={t("nav.label")}>
      <div className="leftnav-inner">
      <div className="leftnav-user">
        <span className="leftnav-avatar" aria-hidden="true" title={name}>{name.slice(0, 2).toLocaleUpperCase()}</span>
        <span className="leftnav-who">
          <small lang={!user?.title && user?.is_admin ? "en" : undefined}>{user?.title || (user?.is_admin ? t("role.system") : role && roleLabel(role, t))}</small>
          <b>{name}</b>
        </span>
      </div>
      <button type="button" className="leftnav-toggle" aria-pressed={wide} aria-label={t(wide ? "nav.narrow" : "nav.widen")} title={t(wide ? "nav.narrow" : "nav.widen")} onClick={widen}>
        <Icon name={wide ? "chevronLeft" : "chevronRight"} size={14} />
      </button>
      <div className="leftnav-label" aria-hidden="true">{t("nav.workspace")}</div>
      <ul className="leftnav-menu">
        {items.map((i) => {
          const branches = i.branches?.filter((b) => kinds[i.kindKey]?.includes(b)) ?? [];
          const open = !closed[i.key];
          return (
            <Fragment key={i.key}>
            {(i.key === "tests" || i.key === "baselines") && <li className="leftnav-rule" aria-hidden="true" />}
            <li className={branches.length ? "has-branches" : undefined}>
              <div className="nav-row">
                <NavLink
                  to={`/projects/${projectId}/${i.path}`}
                  end={!!i.branches}
                  className={({ isActive }) =>
                    isActive || (i.key === "modules" && pathname.includes("/objects/")) ? "active" : undefined
                  }
                >
                  <Icon name={i.icon} size={18} />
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
                      <NavLink to={`/projects/${projectId}/${i.path}/${b}`} className={({ isActive }) => (isActive ? "active" : undefined)} onClick={(e) => e.currentTarget.blur()}>{t(`${i.branchLabel}.${b}`)}</NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </li>
            </Fragment>
          );
        })}
      </ul>
      <button type="button" className="leftnav-logout leftnav-profile" aria-haspopup="dialog" title={t("profile.title")} onClick={() => setProfile(true)}>
        <Icon name="gear" size={18} />
        <span>{t("profile.title")}</span>
      </button>
      {profile && <ProfileDialog onClose={() => setProfile(false)} />}
      <LogoutButton className="leftnav-logout" title={t("topbar.logout")}>
        <Icon name="logout" size={18} />
        <span>{t("topbar.logout")}</span>
      </LogoutButton>
      </div>
    </nav>
  );
}
