import { useState } from "react";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";
import { COLORS, FIRST_COLORS, FIRST_ICONS, ICONS, ProjectMark, Symbol } from "./projectLook.jsx";

// The one window for a new project and for changing one: name, description, symbol and colour.
export default function ProjectDialog({ project, onSave, onClose }) {
  const { t } = useI18n();
  const [form, setForm] = useState({
    name: project?.name ?? "",
    description: project?.description ?? "",
    icon: project?.icon ?? "layers",
    color: project?.color ?? "plum",
  });
  const icons = Object.keys(ICONS);
  const colors = Object.keys(COLORS);
  // each list opens on its own; at once when what the project has is among its further ones
  const [moreIcons, setMoreIcons] = useState(icons.indexOf(form.icon) >= FIRST_ICONS);
  const [moreColors, setMoreColors] = useState(colors.indexOf(form.color) >= FIRST_COLORS);
  const toggle = (open, setOpen, more, fewer) => (
    <button type="button" className="more-options" aria-expanded={open} onClick={() => setOpen(!open)}>
      {t(open ? fewer : more)}
    </button>
  );
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));
  const submit = (e) => {
    e.preventDefault();
    onSave(form);
  };

  return (
    <Modal title={t(project ? "projects.editTitle" : "projects.newTitle")} wide onClose={onClose}>
      <form className="project-form" onSubmit={submit}>
        <div className="project-fields">
          <label>
            {t("projects.name")}
            <input value={form.name} maxLength={200} required onChange={(e) => set("name", e.target.value)} />
          </label>
          <label>
            {t("projects.description")}
            <input value={form.description} onChange={(e) => set("description", e.target.value)} />
          </label>
          <fieldset>
            <legend>{t("projects.symbol")}</legend>
            <div className="symbol-grid">
              {(moreIcons ? icons : icons.slice(0, FIRST_ICONS)).map((key, i) => (
                <button key={key} type="button" aria-pressed={form.icon === key} aria-label={`${t("projects.symbol")} ${i + 1}`} onClick={() => set("icon", key)}>
                  <Symbol name={key} size={24} />
                </button>
              ))}
            </div>
            {toggle(moreIcons, setMoreIcons, "projects.moreSymbols", "projects.fewerSymbols")}
          </fieldset>
          <fieldset>
            <legend>{t("projects.color")}</legend>
            <div className="color-grid">
              {(moreColors ? colors : colors.slice(0, FIRST_COLORS)).map((key) => (
                <button key={key} type="button" aria-pressed={form.color === key} onClick={() => set("color", key)}>
                  <span style={{ background: COLORS[key] }} aria-hidden="true" />
                  {t(`colors.${key}`)}
                </button>
              ))}
            </div>
            {toggle(moreColors, setMoreColors, "projects.moreColors", "projects.fewerColors")}
          </fieldset>
        </div>
        <aside className="project-preview" aria-hidden="true">
          <b>{t("projects.preview")}</b>
          <div className="project-tile">
            <div className="project-head">
              <ProjectMark icon={form.icon} color={form.color} />
              <span className="project-name">{form.name || t("projects.name")}</span>
            </div>
            <div className="project-foot"><span className="project-open">{t("modules.open")}</span></div>
          </div>
        </aside>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="submit" className="primary">{t(project ? "common.save" : "projects.add")}</button>
        </div>
      </form>
    </Modal>
  );
}
