import { useState } from "react";
import { useAuth } from "../auth.jsx";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import { useI18n } from "../i18n.jsx";

// The username last used on this device; with it, only the password is asked for.
const LAST_USER = "traqs.lastUser";

export default function Login({ onSignedIn }) {
  const { t } = useI18n();
  const { login } = useAuth();
  const [remembered, setRemembered] = useState(() => localStorage.getItem(LAST_USER));
  const [username, setUsername] = useState(remembered ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      localStorage.setItem(LAST_USER, username);
      onSignedIn?.();
    } catch (err) {
      setError(err.status === 401 ? "login.failed" : err.status === 423 ? "login.locked" : "login.error");
    } finally {
      setBusy(false);
    }
  };

  const forget = () => {
    localStorage.removeItem(LAST_USER);
    setRemembered(null);
    setUsername("");
    setPassword("");
    setError(null);
  };

  return (
    <main className="login">
      <h1 className="sr-only">{t("app.name")}</h1>
      <form onSubmit={submit} className="login-form">
        <LanguageSwitch />
        <h2>{remembered ? t("login.hello").replace("{name}", remembered) : t("login.title")}</h2>
        {remembered ? (
          // kept in the form so that a password manager still knows whose password this is
          <input type="text" value={username} autoComplete="username" readOnly hidden />
        ) : (
          <label>
            {t("login.username")}
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </label>
        )}
        <label>
          {t("login.password")}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && <p role="alert" className="error">{t(error)}</p>}
        <button className="primary" type="submit" disabled={busy}>{t("login.submit")}</button>
        {remembered && <button type="button" className="login-other" onClick={forget}>{t("login.other")}</button>}
      </form>
    </main>
  );
}
