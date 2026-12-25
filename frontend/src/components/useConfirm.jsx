import { useId, useState } from "react";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";

// In-app replacement for window.confirm before a deletion:
//   const [confirm, dialog] = useConfirm();
//   if (await confirm(title, message)) ...   and render {dialog}
export function useConfirm() {
  const [question, setQuestion] = useState(null); // { title, message, resolve }
  // `label` names a confirming action that does not delete, such as saving
  const confirm = (title, message, label) => new Promise((resolve) => setQuestion({ title, message, label, resolve }));
  const answer = (ok) => {
    question.resolve(ok);
    setQuestion(null);
  };
  return [confirm, question && <ConfirmDialog {...question} onAnswer={answer} />];
}

function ConfirmDialog({ title, message, label, onAnswer }) {
  const { t } = useI18n();
  const messageId = useId();
  return (
    <Modal title={title} role="alertdialog" describedBy={messageId} closeOnBackdrop onClose={() => onAnswer(false)}>
      <p id={messageId}>{message}</p>
      <div className="modal-actions">
        <button type="button" onClick={() => onAnswer(false)}>{t("common.cancel")}</button>
        <button type="button" className={label ? "primary" : "confirm-delete"} onClick={() => onAnswer(true)}>{label ?? t("common.delete")}</button>
      </div>
    </Modal>
  );
}
