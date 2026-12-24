import { useId, useState } from "react";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";

// In-app replacement for window.confirm before a deletion:
//   const [confirm, dialog] = useConfirm();
//   if (await confirm(title, message)) ...   and render {dialog}
export function useConfirm() {
  const [question, setQuestion] = useState(null); // { title, message, resolve }
  const confirm = (title, message) => new Promise((resolve) => setQuestion({ title, message, resolve }));
  const answer = (ok) => {
    question.resolve(ok);
    setQuestion(null);
  };
  return [confirm, question && <ConfirmDialog {...question} onAnswer={answer} />];
}

function ConfirmDialog({ title, message, onAnswer }) {
  const { t } = useI18n();
  const messageId = useId();
  return (
    <Modal title={title} role="alertdialog" describedBy={messageId} closeOnBackdrop onClose={() => onAnswer(false)}>
      <p id={messageId}>{message}</p>
      <div className="modal-actions">
        <button type="button" onClick={() => onAnswer(false)}>{t("common.cancel")}</button>
        <button type="button" className="confirm-delete" onClick={() => onAnswer(true)}>{t("common.delete")}</button>
      </div>
    </Modal>
  );
}
