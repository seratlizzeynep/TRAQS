import { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { navFor } from "../nav.js";
import { roleIn } from "../permissions.js";

export default function LeftNav({ projectId }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const items = navFor(roleIn(user, projectId));
  const [open, setOpen] = useState(true);
  return (
    <nav className="leftnav" aria-label={t("nav.label")}>
      <div className="leftnav-label" aria-hidden="true">{t("nav.workspace")}</div>
      <ul>
        {items.map((i) => (
          <li key={i.key}>
            <div className="nav-row">
              <NavLink
                to={`/projects/${projectId}/${i.path}`}
                end={!!i.branches}
                className={({ isActive }) =>
                  isActive || (i.key === "modules" && pathname.includes("/objects/")) ? "active" : undefined
                }
              >
                {t(i.labelKey)}
              </NavLink>
              {i.branches && (
                <button type="button" className="nav-toggle" aria-expanded={open} aria-label={`${t(open ? "modules.collapse" : "modules.expand")}: ${t(i.labelKey)}`} onClick={() => setOpen(!open)}>
                  <span className="chevron" aria-hidden="true" />
                </button>
              )}
            </div>
            {i.branches && open && (
              <ul className="nav-branches">
                {i.branches.map((b) => (
                  <li key={b}>
                    <NavLink to={`/projects/${projectId}/${i.path}/${b}`} className={({ isActive }) => (isActive ? "active" : undefined)}>{t(`modules.level.${b}`)}</NavLink>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
