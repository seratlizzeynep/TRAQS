import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "../i18n.jsx";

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
  const box = useRef(null);

  // focus starts on Cancel and returns to the opening button afterwards
  useEffect(() => {
    const before = document.activeElement;
    box.current.querySelector("button").focus();
    return () => before?.focus?.();
  }, []);

  const onKeyDown = (e) => {
    if (e.key === "Escape") onAnswer(false);
    if (e.key === "Tab") {
      e.preventDefault(); // keep focus between the two buttons
      const [a, b] = box.current.querySelectorAll("button");
      (document.activeElement === a ? b : a).focus();
    }
  };

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onAnswer(false)} onKeyDown={onKeyDown}>
      <div className="modal" ref={box} role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-message">
        <h2 id="modal-title">{title}</h2>
        <p id="modal-message">{message}</p>
        <div className="modal-actions">
          <button type="button" onClick={() => onAnswer(false)}>{t("common.cancel")}</button>
          <button type="button" className="confirm-delete" onClick={() => onAnswer(true)}>{t("common.delete")}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
