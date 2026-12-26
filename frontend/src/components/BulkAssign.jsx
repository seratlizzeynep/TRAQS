import { useEffect, useState } from "react";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";
import { PickUsers } from "./PeopleDialogs.jsx";
import PickEntries from "./PickEntries.jsx";

function Dialog({ title, hint, chosen, onClose, onSave, children }) {
  const { t } = useI18n();
  return (
    <Modal title={title} wide onClose={onClose}>
      <form className="form-grid" aria-label={title} onSubmit={(e) => { e.preventDefault(); onSave(chosen); }}>
        <p className="muted">{hint}</p>
        {children}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button type="submit" className="primary" disabled={!chosen.length}>{t("common.save")}</button>
        </div>
      </form>
    </Modal>
  );
}

// Who is to approve the ticked entries: those of the project who may review.
export function AssignApprovers({ projectId, count, onClose, onSave }) {
  const { t } = useI18n();
  const [users, setUsers] = useState(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState([]);
  useEffect(() => { get(`/projects/${projectId}/reviewers`).then(setUsers).catch(() => setFailed(true)); }, [projectId]);
  return (
    <Dialog title={`${t("bulk.assign")} · ${count} ${t("bulk.selected")}`} hint={t("bulk.assignHint")} chosen={chosen} onClose={onClose} onSave={onSave}>
      {failed && <p role="alert" className="error">{t("common.error")}</p>}
      {users === null ? !failed && <p className="muted">{t("common.loading")}</p>
        : <PickUsers users={users} chosen={chosen} onToggle={(x) => setChosen((list) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]))} />}
    </Dialog>
  );
}

// The test cases that are to verify the ticked requirements.
export function LinkTests({ tests, count, onClose, onSave }) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState([]);
  return (
    <Dialog title={`${t("bulk.link")} · ${count} ${t("bulk.selected")}`} hint={t("bulk.linkHint")} chosen={chosen} onClose={onClose} onSave={onSave}>
      <PickEntries label={t("bulk.tests")} empty={t("bulk.noTests")} entries={tests} chosen={chosen} onChange={setChosen} />
    </Dialog>
  );
}
