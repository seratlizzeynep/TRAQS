import { useAuth } from "../auth.jsx";
import AuthScreen from "../components/AuthScreen.jsx";
import LogoutButton from "../components/LogoutButton.jsx";
import PasswordForm from "../components/PasswordForm.jsx";
import { useI18n } from "../i18n.jsx";

// Shown instead of the application until a password set by somebody else has been replaced.
export default function FirstPassword() {
  const { t } = useI18n();
  const { refresh } = useAuth();
  return (
    <AuthScreen className="first-password">
      <h2>{t("password.firstTitle")}</h2>
      <span className="dot-rule" aria-hidden="true"><i /></span>
      <p>{t("password.firstHint")}</p>
      <p className="muted">{t("password.rule")}</p>
      <PasswordForm onDone={refresh} />
      <LogoutButton />
    </AuthScreen>
  );
}
