import { useState } from "react";
import { patch, put } from "../api.js";
import { inputFor } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useI18n } from "../i18n.jsx";
import Modal from "./Modal.jsx";

// Pop-up to edit the heading, text and attribute values of one object.
export default function EditObjectModal({ node, definitions, types, onClose, onSaved, onError }) {
  const { t } = useI18n();
  const [original] = useState(() => Object.fromEntries(definitions.map((d) => [d.key, inputFor(d, types).initial(node.attributes?.[d.key])])));
  const [form, setForm] = useState(() => ({ heading: node.heading, text: node.text, attrs: original }));

  const save = async (e) => {
    e.preventDefault();
    await patch(`/objects/${node.id}`, { heading: form.heading, text: form.text }).catch(onError);
    // only attributes that were changed are sent; "" clears a value
    const changed = {};
    for (const d of definitions) {
      if (form.attrs[d.key] !== original[d.key]) changed[d.key] = inputFor(d, types).parse(form.attrs[d.key]);
    }
    if (Object.keys(changed).length) await put(`/objects/${node.id}/attributes`, changed).catch(onError);
    onSaved();
  };

  return (
    <Modal title={t("modules.editObject")} wide onClose={onClose}>
      <form onSubmit={save} className={definitions.length ? "form-grid two-col" : "form-grid"}>
        <div className="form-col">
          <label><span>{t("modules.objectHeading")}</span><input value={form.heading} onChange={(e) => setForm({ ...form, heading: e.target.value })} /></label>
          <label><span>{t("modules.objectText")}</span><textarea rows={7} value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} /></label>
        </div>
        {definitions.length > 0 && <div className="form-col">
          {definitions.map((d) => {
            const { Editor } = inputFor(d, types);
            return (
              <label key={d.id}>
                <span>{attrName(d, t)}</span>
                <Editor def={d} label={attrName(d, t)} value={form.attrs[d.key]} onChange={(raw) => setForm({ ...form, attrs: { ...form.attrs, [d.key]: raw } })} />
              </label>
            );
          })}
        </div>}
        <div className="modal-actions">
          <button type="button" onClick={onClose}>{t("common.cancel")}</button>
          <button className="primary" type="submit">{t("common.save")}</button>
        </div>
      </form>
    </Modal>
  );
}
