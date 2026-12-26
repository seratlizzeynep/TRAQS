import { useState } from "react";
import { LANGUAGES, useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";

// The language of the interface, chosen in a small pop-up; it changes when it is saved.
export default function LanguageDialog({ onClose }) {
  const { lang, setLang, t } = useI18n();
  const [picked, setPicked] = useState(lang);
  return (
    <Modal title={t("topbar.language")} onClose={onClose}>
      <form className="lang-pick" onSubmit={(e) => { e.preventDefault(); setLang(picked); onClose(); }}>
        <div className="lang-cards" role="group" aria-label={t("topbar.language")}>
          {[...LANGUAGES].reverse().map((l) => (
            <button type="button" key={l.code} lang={l.code} aria-pressed={picked === l.code} onClick={() => setPicked(l.code)}>
              <b aria-hidden="true">{l.code.toUpperCase()}</b>
              <span>{l.label}</span>
            </button>
          ))}
        </div>
        <div className="modal-actions">
          <button type="button" onClick={onClose}>{t("theme.cancel")}</button>
          <button type="submit" className="primary">{t("common.save")}</button>
        </div>
      </form>
    </Modal>
  );
}
