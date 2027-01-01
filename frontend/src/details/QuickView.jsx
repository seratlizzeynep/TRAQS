import { useState } from "react";
import { Link } from "react-router-dom";
import { post } from "../api.js";
import { ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import Modal from "../components/Modal.jsx";
import { useI18n } from "../i18n.jsx";
import { StatusBadge, STATUS } from "../validation.jsx";
import { useDetails } from "./useDetails.js";

// A requirement or test in a window over the list: its facts, links, tests and who changed it.
export default function QuickView({ projectId, object, relations, items, definitions, types, writable, reviews, onEdit, onChanged, onClose }) {
  const { t, lang } = useI18n();
  const [details] = useDetails(object.id);
  const [tab, setTab] = useState("info");
  const [choosing, setChoosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const level = object.attributes?.level;
  const isTest = (n) => items.find((o) => o.id === n.id)?.attributes?.level === "TC";
  const near = [
    ...(relations?.parents ?? []).map((n) => ({ ...n, side: "details.upstream" })),
    ...(relations?.children ?? []).map((n) => ({ ...n, side: "details.downstream" })),
  ];
  const links = near.filter((n) => !isTest(n));
  const tests = near.filter(isTest);
  const tabs = [["info", "quick.info"], ["links", "quick.links", links.length], ...(level === "TC" ? [] : [["tests", "quick.tests", tests.length]]), ["history", "quick.history"]];
  const date = (iso) => (iso ? new Date(iso).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—");
  const to = `/projects/${projectId}/objects/${object.id}`;

  const setStatus = async (status) => {
    setFailed(false);
    try {
      await post(`/objects/${object.id}/validation`, { status });
      setChoosing(false);
      onChanged();
    } catch {
      setFailed(true);
    }
  };

  const list = (rows) => (rows.length === 0 ? <p className="muted">{t("details.none")}</p> : (
    <ul className="qv-list">{rows.map((n) => (
      <li key={`${n.side}-${n.id}`}>
        <Link to={`/projects/${projectId}/objects/${n.id}`}>{n.display_id}</Link>
        <span>{n.heading}</span>
        <small>{t(n.side)}</small>
        {n.suspect && <span className="badge red">{t("detail.suspect")}</span>}
      </li>
    ))}</ul>
  ));
  const fact = (name, value) => <div><dt>{name}</dt><dd>{value}</dd></div>;

  return (
    <Modal title={object.heading || object.display_id} onClose={onClose} closeLabel={t("common.close")} closeOnBackdrop wide>
      <div className="qv">
        <div className="qv-top">
          <b className="qv-chip">{object.display_id}</b>
          {level && <span className="qv-chip">{level}</span>}
          <StatusBadge obj={object} />
        </div>
        <div className="qv-tabs" role="tablist">
          {tabs.map(([id, label, count]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{t(label)}{count > 0 && <em>{count}</em>}</button>
          ))}
        </div>
        <div className="qv-body" role="tabpanel">
          {tab === "info" && (
            <>
              <dl>
                {fact(t("quick.module"), object.module)}
                {level && fact(t("trace.level"), level === "TC" ? t("details.kind.TC") : t(`modules.level.${level}`, level))}
                {definitions.map((d) => <div key={d.id}><dt>{attrName(d, t)}</dt><dd><ValueDisplay def={d} types={types} value={object.attributes?.[d.key]} /></dd></div>)}
                {object.text && fact(t("modules.objectText"), object.text)}
                {details?.rationale && fact(t("details.rationale"), details.rationale)}
                {details?.criteria.length > 0 && fact(t("details.criteria"), `${details.criteria.filter((c) => c.done).length}/${details.criteria.length}`)}
              </dl>
              {details?.tags.length > 0 && <div className="tag-row">{details.tags.map((x) => <span key={x} className="tag-chip">{x}</span>)}</div>}
            </>
          )}
          {tab === "links" && list(links)}
          {tab === "tests" && list(tests)}
          {tab === "history" && (
            <dl>
              {fact(t("quick.createdBy"), details?.created_by ?? "—")}
              {fact(t("quick.createdAt"), date(details?.created_at))}
              {fact(t("quick.updatedBy"), details?.updated_by ?? "—")}
              {fact(t("quick.updatedAt"), date(details?.updated_at))}
              {object.validated_by && fact(t(`status.${(STATUS[object.validation_status] ?? STATUS.not_reviewed)[0]}`), `${object.validated_by} · ${date(object.validated_at)}`)}
            </dl>
          )}
        </div>
        {failed && <p role="alert" className="error">{t("common.error")}</p>}
        <div className="qv-foot">
          <Link className="qv-full" to={to}>{t("details.openFull")}</Link>
          {writable && <button type="button" onClick={onEdit}>{t("common.edit")}</button>}
          {reviews && !choosing && <button type="button" className="qv-main" onClick={() => setChoosing(true)}>{t("quick.setStatus")}</button>}
          {reviews && choosing && [["validated", "bulk.validate"], ["rejected", "bulk.reject"], ["not_reviewed", "bulk.reset"]].map(([status, label]) => (
            <button key={status} type="button" className={status === "validated" ? "qv-main" : undefined} onClick={() => setStatus(status)}>{t(label)}</button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
