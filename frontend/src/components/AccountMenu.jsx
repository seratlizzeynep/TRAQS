import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { roleIn, roleLabel } from "../permissions.js";
import Icon from "./Icon.jsx";
import LogoutButton from "./LogoutButton.jsx";
import ProfileDialog from "./ProfileDialog.jsx";

// The signed-in person at the right end of the top bar, with what concerns their own account.
export default function AccountMenu({ onAdmin }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const { projectId } = useParams();
  const name = user?.full_name || user?.username || "";
  const role = projectId && roleIn(user, projectId);
  const what = user?.title || (user?.is_admin ? t("role.system") : role && roleLabel(role, t));
  useEffect(() => {
    if (!open) return;
    // a click elsewhere closes the menu; the pop-ups it opens do not count as elsewhere
    const away = (e) => !box.current?.contains(e.target) && !e.target.closest(".modal-backdrop") && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open]);
  return (
    <div className="account-menu" ref={box} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" className="account-button" aria-expanded={open} aria-label={`${t("topbar.account")}: ${name}`} onClick={() => setOpen(!open)}>
        <span className="account-face" aria-hidden="true">{name.slice(0, 2).toLocaleUpperCase()}</span>
        <span className="account-name">{what && <small lang={!user?.title && user?.is_admin ? "en" : undefined}>{what}</small>}{name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="account-list">
          {onAdmin && <button type="button" aria-haspopup="dialog" onClick={() => { setOpen(false); onAdmin(); }}><Icon name="users" />{t("topbar.admin")}</button>}
          <button type="button" aria-haspopup="dialog" onClick={() => setProfile(true)}><Icon name="gear" />{t("profile.title")}</button>
          <LogoutButton><Icon name="logout" />{t("topbar.logout")}</LogoutButton>
        </div>
      )}
      {profile && <ProfileDialog onClose={() => setProfile(false)} />}
    </div>
  );
}
