import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import AccountMenu from "./AccountMenu.jsx";
import AdminPanel, { adminSections } from "./AdminPanel.jsx";
import Icon from "./Icon.jsx";
import LanguageSwitch from "./LanguageSwitch.jsx";
import Notifications from "./Notifications.jsx";

export default function TopBar() {
  const { t } = useI18n();
  const { user } = useAuth();
  const { projectId } = useParams();
  const [adminOpen, setAdminOpen] = useState(false);
  const canAdminister = adminSections(user, projectId).length > 0;
  return (
    <header className="topbar" role="banner">
      <Link to="/projects" className="brand">
        <img src="/brand.jpg" alt="" draggable="false" />
        <b>TRAQS</b>
      </Link>
      <div className="topbar-actions">
        <LanguageSwitch />
        <Notifications />
        {canAdminister && (
          <button type="button" className="admin-button" aria-haspopup="dialog" onClick={() => setAdminOpen(true)}><Icon name="gear" size={15} />{t("topbar.admin")}</button>
        )}
        {/* inside a project the side bar holds the account; elsewhere it is here */}
        {!projectId && <AccountMenu />}
      </div>
      {adminOpen && <AdminPanel projectId={projectId} onClose={() => setAdminOpen(false)} />}
    </header>
  );
}
