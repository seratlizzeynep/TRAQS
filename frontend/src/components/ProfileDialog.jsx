import { useEffect, useState } from "react";
import { get } from "../api.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import { roleIn, roleLabel } from "../permissions.js";
import Modal from "./Modal.jsx";
import PasswordForm from "./PasswordForm.jsx";
import SessionList from "./SessionList.jsx";

// The own account: who you are, your role in each project, and your password.
export default function ProfileDialog({ onClose }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [projects, setProjects] = useState([]);
  useEffect(() => { get("/projects").then((p) => setProjects(p ?? [])).catch(() => {}); }, []);
  const facts = [["admin.username", user.username], ["admin.full_name", user.full_name], ["admin.email", user.email], ["admin.job", user.title]];
  return (
    <Modal title={t("profile.title")} closeLabel={t("common.close")} onClose={onClose}>
      <div className="profile">
        <section>
          <h3>{t("profile.account")}</h3>
          <dl>
            {facts.map(([key, value]) => <div key={key}><dt>{t(key)}</dt><dd>{value || "—"}</dd></div>)}
          </dl>
          <h3>{t("profile.roles")}</h3>
          {user.is_admin ? <p>{t("admin.globalAdmin")}</p> : (
            <ul className="plain">
              {projects.filter((p) => roleIn(user, p.id)).map((p) => <li key={p.id}>{p.name}: <strong>{roleLabel(roleIn(user, p.id), t)}</strong></li>)}
            </ul>
          )}
        </section>
        <section>
          <h3>{t("admin.changePassword")}</h3>
          <PasswordForm />
        </section>
        <SessionList />
      </div>
    </Modal>
  );
}
