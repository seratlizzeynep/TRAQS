import { useState } from "react";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";

// Logging out is asked about first, so that a stray click does not end the session.
export default function LogoutButton({ children, ...props }) {
  const { t } = useI18n();
  const { logout } = useAuth();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" {...props} onClick={() => setAsking(true)}>{children ?? t("topbar.logout")}</button>
      {asking && (
        <Modal role="alertdialog" title={t("topbar.logout")} onClose={() => setAsking(false)}>
          <div className="logout-ask">
            <p>{t("logout.question")}</p>
            <div>
              <button type="button" onClick={() => setAsking(false)}>{t("logout.stay")}</button>
              <button type="button" className="primary" onClick={logout}>{t("logout.confirm")}</button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
