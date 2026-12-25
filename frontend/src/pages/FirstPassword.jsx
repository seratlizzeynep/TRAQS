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
        <header>
          <img src="/brand.jpg" alt="" aria-hidden="true" />
          <h1>{t("password.firstTitle")}</h1>
          <LanguageSwitch />
        </header>
        <div className="first-password-body">
          <section>
            <p>{t("password.firstHint")}</p>
            <p className="muted">{t("password.rule")}</p>
            <button type="button" onClick={logout}>{t("topbar.logout")}</button>
          </section>
          <PasswordForm onDone={refresh} />
        </div>
      </div>
    </main>
  );
}
