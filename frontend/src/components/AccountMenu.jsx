import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import LanguageSwitch from "./LanguageSwitch.jsx";
import LogoutButton from "./LogoutButton.jsx";
import ProfileDialog from "./ProfileDialog.jsx";

// The signed-in person at the right end of the top bar, with what concerns their own account.
export default function AccountMenu({ onAdmin }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const name = user?.full_name || user?.username || "";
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
        <span className="account-face" aria-hidden="true"><Icon name="user" /></span>
        <span className="account-name">{name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="account-list">
          {/* only for those who have something to administer */}
          {onAdmin && <button type="button" aria-haspopup="dialog" onClick={() => { setOpen(false); onAdmin(); }}><Icon name="shield" />{t("topbar.admin")}</button>}
          <button type="button" aria-haspopup="dialog" onClick={() => setProfile(true)}><Icon name="edit" />{t("profile.title")}</button>
          <div className="account-lang"><Icon name="globe" /><span>{t("topbar.language")}</span><LanguageSwitch /></div>
          <LogoutButton><Icon name="logout" />{t("topbar.logout")}</LogoutButton>
        </div>
      )}
      {profile && <ProfileDialog onClose={() => setProfile(false)} />}
    </div>
  );
}
