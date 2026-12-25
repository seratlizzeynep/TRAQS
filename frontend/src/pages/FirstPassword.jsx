import { useAuth } from "../auth.jsx";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import PasswordForm from "../components/PasswordForm.jsx";
import { useI18n } from "../i18n.jsx";

// Shown instead of the application until a password set by somebody else has been replaced.
export default function FirstPassword() {
  const { t } = useI18n();
  const { refresh, logout } = useAuth();
  return (
    <main className="first-password">
      <div className="first-password-box">
        <LanguageSwitch />
        <h1>{t("password.firstTitle")}</h1>
        <p className="muted">{t("password.firstHint")}</p>
        <PasswordForm onDone={refresh} />
        <button type="button" onClick={logout}>{t("topbar.logout")}</button>
      </div>
    </main>
  );
}
