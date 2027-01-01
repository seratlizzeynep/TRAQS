import LanguageSwitch from "./LanguageSwitch.jsx";
import { useI18n } from "../i18n.jsx";

// The frame of the screens before the application: the form on the left, the emblem in a large circle on the right.
export default function AuthScreen({ className, children }) {
  const { t } = useI18n();
  return (
    <main className={`auth ${className}`}>
      <div className="auth-art" aria-hidden="true">
        <img src="/brand.jpg" alt="" draggable="false" />
      </div>
      <h1 className="auth-brand">{t("app.name")}</h1>
      <p className="auth-tagline">{t("login.tagline")}</p>
      <div className="auth-body">{children}</div>
      <LanguageSwitch />
    </main>
  );
}
