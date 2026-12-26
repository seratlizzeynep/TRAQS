import { useState } from "react";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import Administration from "../pages/Administration.jsx";
import Attributes from "../pages/Attributes.jsx";
import { can, roleIn } from "../permissions.js";
import Icon from "./Icon.jsx";
import Modal from "./Modal.jsx";

// The sections a person may open: members need a project administrator, accounts a global
// administrator, attribute definitions the right to write.
export const adminSections = (user, projectId) => {
  const role = roleIn(user, projectId);
  return [
    projectId && can(role, "manage") && { key: "access", icon: "key" },
    user?.is_admin && { key: "users", icon: "users" },
    projectId && can(role, "manage") && { key: "attributes", icon: "columns" },
  ].filter(Boolean);
};

// Admin panel pop-up: first the sections as cards, then the chosen one with tabs.
export default function AdminPanel({ projectId: opened, choices = [], onClose }) {
  const { t } = useI18n();
  const { user } = useAuth();
  // outside a project, members and attributes need one to be picked
  const [picked, setPicked] = useState(choices[0]?.id);
  const projectId = opened ?? (picked === undefined ? undefined : String(picked));
  const sections = adminSections(user, projectId);
  // with only one section there is nothing to choose: it is opened right away
  const only = sections.length === 1;
  const [open, setOpen] = useState(only ? sections[0].key : null);
  const title = open ? `${t("topbar.admin")} · ${t(`admin.section.${open}`)}` : t("topbar.admin");

  return (
    <Modal title={title} wide closeOnBackdrop closeLabel={t("trace.close")} onClose={onClose}>
      <div className="admin-panel">
        {!opened && choices.length > 1 && (
          <label className="admin-project">{t("topbar.project")}
            <select value={picked} onChange={(e) => setPicked(Number(e.target.value))}>
              {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        )}
        {!open ? (
          <>
            <div className="admin-cards">
              {sections.map((s, i) => (
                <button key={s.key} type="button" className={i === 0 ? "admin-card hero" : "admin-card"} autoFocus={i === 0} onClick={() => setOpen(s.key)}>
                  <span className="admin-card-icon"><Icon name={s.icon} size={24} /></span>
                  <span className="admin-card-text">
                    <strong>{t(`admin.section.${s.key}`)}</strong>
                    <span>{t(`admin.section.${s.key}.desc`)}</span>
                  </span>
                  <span className="admin-card-go" aria-hidden="true">{i === 0 ? `${t("admin.open")} →` : "→"}</span>
                </button>
              ))}
            </div>
            <p className="admin-hint">{t("admin.chooseOne")}</p>
          </>
        ) : (
          <>
            {!only && (
              <>
                <button type="button" className="admin-back" autoFocus onClick={() => setOpen(null)}>‹ {t("admin.back")}</button>
                <div className="admin-tabs" role="tablist">
                  {sections.map((s) => (
                    <button key={s.key} type="button" role="tab" aria-selected={open === s.key} onClick={() => setOpen(s.key)}>
                      <Icon name={s.icon} size={20} />{t(`admin.section.${s.key}`)}
                    </button>
                  ))}
                </div>
              </>
            )}
            <div role="tabpanel">
              {open === "access" && <Administration projectId={projectId} embedded section="members" />}
              {open === "users" && <Administration projectId={projectId} embedded section="users" />}
              {open === "attributes" && <Attributes projectId={projectId} embedded />}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
