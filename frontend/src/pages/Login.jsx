import { useState } from "react";
import { useAuth } from "../auth.jsx";
import AuthScreen from "../components/AuthScreen.jsx";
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
  const [shown, setShown] = useState(false);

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
    <AuthScreen className="login">
      <form onSubmit={submit} className="login-form">
        <h2 className={remembered ? "greeting" : undefined}>{remembered ? t("login.hello").replace("{name}", remembered) : t("login.title")}</h2>
        <span className="dot-rule" aria-hidden="true"><i /></span>
        {remembered ? (
          // kept in the form so that a password manager still knows whose password this is
          <input type="text" value={username} autoComplete="username" readOnly hidden />
        ) : (
          <label>
            {t("login.username")}
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" required />
          </label>
        )}
        <div className="secret">
          <label>
            {t("login.password")}
            <input
              type={shown ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <button type="button" className="peek" aria-pressed={shown} onClick={() => setShown(!shown)}>{t(shown ? "login.hide" : "login.show")}</button>
        </div>
        {error && <p role="alert" className="error">{t(error)}</p>}
        <button className="primary" type="submit" disabled={busy}>{t("login.submit")}</button>
        {remembered && <button type="button" className="login-other" onClick={forget}>{t("login.other")}</button>}
      </form>
    </AuthScreen>
  );
}
