import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth.jsx";
import { LANGUAGES, useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";
import LanguageDialog from "./LanguageDialog.jsx";
import LogoutButton from "./LogoutButton.jsx";
import ProfileDialog from "./ProfileDialog.jsx";

// The signed-in person at the right end of the top bar, with what concerns their own account.
export default function AccountMenu({ onAdmin, role }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const [language, setLanguage] = useState(false);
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
        <span className="account-face" aria-hidden="true">{role ? name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toLocaleUpperCase() : <Icon name="user" />}</span>
        <span className="account-name">{name}{role && <small>{role}</small>}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="account-list">
          {/* only for those who have something to administer */}
          {onAdmin && <button type="button" onClick={() => { setOpen(false); onAdmin(); }}><Icon name="shield" />{t("topbar.admin")}</button>}
          <button type="button" aria-haspopup="dialog" onClick={() => setProfile(true)}><Icon name="edit" />{t("profile.title")}</button>
          <button type="button" className="account-lang" aria-haspopup="dialog" onClick={() => { setOpen(false); setLanguage(true); }}>
            <Icon name="globe" />{t("topbar.language")}<small>{LANGUAGES.find((l) => l.code === lang)?.label} ›</small>
          </button>
          <LogoutButton><Icon name="logout" />{t("topbar.logout")}</LogoutButton>
        </div>
      )}
      {language && <LanguageDialog onClose={() => setLanguage(false)} />}
      {profile && <ProfileDialog onClose={() => setProfile(false)} />}
    </div>
  );
}
