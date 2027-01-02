import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { navFor } from "../nav.js";
import { adminSections } from "../pages/AdminPage.jsx";
import { roleIn } from "../permissions.js";
import Icon from "./Icon.jsx";
import LogoutButton from "./LogoutButton.jsx";

// the sections that begin with a heading of their own
const GROUPS = { modules: "nav.group.work", tests: "nav.group.quality", changes: "nav.group.tracking" };

// the two widths of the menu: with names, or only the symbols
const WIDTH = { wide: 248, narrow: 76 };
const stored = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
const store = (key, value) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable */ } };

// "UR – User requirement" shows its code as a small tag in front of the name.
function Branch({ label }) {
  const [code, name] = label.split(" – ");
  return name ? <><b className="branch-code">{code}</b><span>{name}</span></> : <span>{label}</span>;
}

// the edge of the side menu's two banners: one swell of their colour with a thin pearl gold line beside it
const Wave = ({ place }) => (
  <svg className={`leftnav-wave ${place}`} viewBox="0 0 248 34" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id={`wave-gold-${place}`} x1="0" x2="1">
        <stop offset="0" stopColor="#c4ae7c" />
        <stop offset=".45" stopColor="#fff9e6" />
        <stop offset="1" stopColor="#d6c28f" />
      </linearGradient>
    </defs>
    <g transform={place === "top" ? undefined : "matrix(1 0 0 -1 0 34)"}>
      <path fill={`url(#wave-gold-${place})`} d="M0 30C128 34 168 4 248 3V6C171 8 130 37 0 33.5Z" />
      <path className="fill" d="M0 0H248V3C168 4 128 34 0 30Z" />
    </g>
  </svg>
);

export default function LeftNav({ projectId }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const role = roleIn(user, projectId);
  // on a narrow screen the menu is folded behind a button; choosing an entry folds it again
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  const items = navFor(role);
  // wide by default; the choice is remembered in this browser
  const [wide, setWide] = useState(() => stored("traqs.nav") !== "narrow");
  const widen = () => {
    setWide(!wide);
    store("traqs.nav", wide ? "narrow" : "wide");
  };
  const [closed, setClosed] = useState({});
  const [kinds, setKinds] = useState({});

  // the fold button sits on the edge of the menu, level with the line of the "verification" heading.
  // It is fixed, so the scrolling menu does not cut it off; its height is therefore read from the heading.
  const navRef = useRef(null);
  const lineRef = useRef(null);
  const [toggleTop, setToggleTop] = useState(null);
  const place = () => {
    const box = lineRef.current?.getBoundingClientRect();
    setToggleTop(box?.height ? box.top + box.height / 2 + 26 : null); // a little below that line
  };
  useLayoutEffect(place);
  useEffect(() => {
    const nav = navRef.current;
    window.addEventListener("resize", place);
    nav?.addEventListener("scroll", place);
    return () => { window.removeEventListener("resize", place); nav?.removeEventListener("scroll", place); };
  }, []);

  // another project is chosen here; the same section of it is opened
  const [projects, setProjects] = useState([]);
  useEffect(() => {
    let current = true;
    const load = () => get("/projects").then((all) => current && setProjects(Array.isArray(all) ? all : [])).catch(() => {});
    load();
    window.addEventListener("traqs:projects-changed", load);
    return () => { current = false; window.removeEventListener("traqs:projects-changed", load); };
  }, [projectId]);
  const navigate = useNavigate();
  const choose = (next) => {
    const section = pathname.split("/")[3];
    navigate(`/projects/${next}/${!section || section === "objects" ? "modules" : section}`);
  };
  const admin = adminSections(user, projectId).length > 0;

  // a branch is shown once the project has something of that level or test type
  useEffect(() => {
    let current = true;
    const load = () => get(`/projects/${projectId}/kinds`).then((k) => current && setKinds(k ?? {})).catch(() => {});
    load();
    window.addEventListener("traqs:items-changed", load);
    return () => { current = false; window.removeEventListener("traqs:items-changed", load); };
  }, [projectId, pathname]);
  return (
    <nav ref={navRef} className={`leftnav wide${wide ? "" : " icons"}${menuOpen ? " open" : ""}`} style={{ "--nav-width": `${wide ? WIDTH.wide : WIDTH.narrow}px` }} aria-label={t("nav.label")}>
      <div className="leftnav-head">
        <Link to="/" className="leftnav-brand">
          <img src="/brand.jpg" alt="" draggable="false" />
          <b>TRAQS</b>
        </Link>
        <button type="button" className="leftnav-burger" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>{t("nav.menu")}</button>
        <button type="button" className="leftnav-toggle" style={toggleTop === null ? undefined : { top: toggleTop }} aria-pressed={wide} aria-label={t(wide ? "nav.narrow" : "nav.widen")} title={t(wide ? "nav.narrow" : "nav.widen")} onClick={widen}>
          <Icon name={wide ? "chevronLeft" : "chevronRight"} size={14} />
        </button>
      </div>
      <Link to="/projects" className="leftnav-back" title={t("home.allProjects")}>
        <span aria-hidden="true">←</span><em>{t("home.allProjects")}</em>
      </Link>
      {projects.length > 0 && (
        <label className="leftnav-project">
          <span className="leftnav-project-icon" aria-hidden="true"><Icon name="folder" size={26} /></span>
          <small>{t("topbar.project")}</small>
          {/* the name is written out so that a long one is cut with dots; the chooser lies unseen over the box */}
          <span className="leftnav-project-name" aria-hidden="true">
            <span>{projects.find((p) => String(p.id) === String(projectId))?.name}</span>
            <Icon name="chevronRight" size={16} />
          </span>
          <select value={String(projectId)} onChange={(e) => choose(e.target.value)}>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}
      <Wave place="top" />
      <ul className="leftnav-menu">
        {items.map((i) => {
          const branches = i.branches?.filter((b) => kinds[i.kindKey]?.includes(b)) ?? [];
          const open = !closed[i.key];
          return (
            <Fragment key={i.key}>
            {GROUPS[i.key] && <li ref={i.key === "tests" ? lineRef : undefined} className="leftnav-group" aria-hidden="true">{t(GROUPS[i.key])}</li>}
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
                  {i.soon && <small className="nav-soon">{t("nav.soon")}</small>}
                  {i.key === "requirements" && kinds.requirements > 0 && <em aria-hidden="true">{kinds.requirements}</em>}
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
      <Wave place="bottom" />
      <div className="leftnav-foot">
        {admin && (
          <NavLink to={`/projects/${projectId}/admin`} title={t("topbar.admin")} className={({ isActive }) => (isActive ? "active" : undefined)}>
            <span className="nav-icon"><Icon name="shield" size={17} /></span><span>{t("topbar.admin")}</span>
          </NavLink>
        )}
        <LogoutButton title={t("topbar.logout")}><span className="nav-icon"><Icon name="logout" size={17} /></span><span>{t("topbar.logout")}</span></LogoutButton>
      </div>
    </nav>
  );
}
