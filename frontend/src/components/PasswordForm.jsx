import { useState } from "react";
import { post } from "../api.js";
import { useI18n } from "../i18n.jsx";

const EMPTY = { current: "", next: "", repeat: "" };
const ERRORS = { 409: "password.same", 422: "password.wrong", 423: "password.locked" };

// The signed-in user changes their own password.
export default function PasswordForm({ onDone }) {
  const { t } = useI18n();
  const [v, setV] = useState(EMPTY);
  const [visible, setVisible] = useState(false);
  const [message, setMessage] = useState(null); // { ok, key }
  const submit = async (e) => {
    e.preventDefault();
    if (v.next !== v.repeat) return setMessage({ ok: false, key: "admin.passwordMismatch" });
    try {
      await post("/auth/password", { current_password: v.current, new_password: v.next });
      setV(EMPTY);
      setMessage({ ok: true, key: "password.done" });
      onDone?.();
    } catch (err) {
      setMessage({ ok: false, key: ERRORS[err.status] ?? "common.error" });
    }
  };
  const field = (key, label, autoComplete) => (
    <label>
      <span>{t(label)}</span>
      <input type={visible ? "text" : "password"} value={v[key]} required minLength={key === "current" ? undefined : 8}
        autoComplete={autoComplete} onChange={(e) => { setV({ ...v, [key]: e.target.value }); setMessage(null); }} />
    </label>
  );
  return (
    <form className="password-form" onSubmit={submit} aria-label={t("admin.changePassword")}>
      {field("current", "password.current", "current-password")}
      {field("next", "admin.newPassword", "new-password")}
      {field("repeat", "admin.repeatPassword", "new-password")}
      <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> {t("admin.showPassword")}</label>
      {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "muted" : "error"}>{t(message.key)}</p>}
      <button type="submit" className="primary">{t("admin.changePassword")}</button>
    </form>
  );
}
