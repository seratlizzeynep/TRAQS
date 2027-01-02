import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { get, post } from "../api.js";
import { ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import { useAuth } from "../auth.jsx";
import { announceChange } from "../changed.js";
import CommentsCard from "../components/CommentsCard.jsx";
import EditObjectModal from "../components/EditObjectModal.jsx";
import Icon from "../components/Icon.jsx";
import Modal from "../components/Modal.jsx";
import Panel, { Bare } from "../components/Panel.jsx";
import { useI18n } from "../i18n.jsx";
import ImpactCard from "../ImpactCard.jsx";
import LinksCard, { isPartObject } from "../links/LinksCard.jsx";
import { can, roleIn } from "../permissions.js";
import TestResultCard from "../TestResultCard.jsx";
import { StatusBadge, STATUS } from "../validation.jsx";
import ValidationCard from "../ValidationCard.jsx";
import AiCard from "./AiCard.jsx";
import { AttachmentsCard, CriteriaCard, RationaleCard, TagsRow } from "./DetailCards.jsx";
import { MindMapView } from "./MindMap.jsx";
import TestSteps from "./TestSteps.jsx";
import TraceColumn from "./TraceColumn.jsx";
import { useDetails } from "./useDetails.js";

const ICONS = { info: "doc", text: "comment", result: "check", steps: "checklist", criteria: "checklist", why: "edit", map: "layers", trace: "trace", links: "link", tests: "shield", impact: "chart", comments: "comment", files: "import", approval: "check", ai: "gear", history: "swap" };
// the menu reads in three parts: what the entry is, what it hangs on, what happens to it
const GROUPS = [["quick.define", ["info", "text", "result", "steps", "criteria", "why"]], ["quick.trace", ["links", "tests", "impact"]], ["quick.process", ["comments", "files", "approval", "ai", "history"]]];

// One part, requirement or test in a window over the page: a menu on the left, one card at a time on the right.
export default function ObjectWindow({ projectId, objectId, startTab = "info", onOpen, onClose }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { types, definitions } = useAttributes(projectId);
  const [state, setState] = useState({ loading: true });
  const [details, setDetails] = useDetails(objectId);
  const [relations, setRelations] = useState(null);
  const [moduleName, setModuleName] = useState(null);
  // the links, the chain above and below and the mind map are three views of one tab
  const [tab, setTab] = useState(["trace", "map"].includes(startTab) ? "links" : startTab);
  const [view, setView] = useState(["trace", "map"].includes(startTab) ? startTab : "links");
  const [editing, setEditing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saved, setSaved] = useState(0); // counts changes, so the entry is read again

  useEffect(() => {
    let current = true;
    get(`/objects/${objectId}`).then((obj) => current && setState({ obj })).catch((error) => current && setState({ error }));
    get(`/projects/${projectId}/relations`).then((r) => current && setRelations(r?.[objectId] ?? null)).catch(() => {});
    return () => { current = false; };
  }, [projectId, objectId, saved]);
  useEffect(() => {
    let current = true;
    get(`/projects/${projectId}/modules`).then((list) => {
      if (current && Array.isArray(list)) setModuleName(list.find((m) => m.id === state.obj?.module_id)?.name ?? null);
    }).catch(() => {});
    return () => { current = false; };
  }, [projectId, state.obj?.module_id]);

  const { obj } = state;
  const close = () => { announceChange(); onClose(); };
  const shell = (title, children) => <Modal title={title} onClose={close} closeLabel={t("common.close")} closeOnBackdrop wide>{children}</Modal>;
  if (state.loading) return shell(t("common.loading"), <div className="qv" />);
  if (state.error) return shell(t("common.error"), <div className="qv"><p role="alert" className="error">{t(state.error.status === 404 ? "detail.notFound" : "common.error")}</p></div>);

  // a part has no requirement attributes, approval or text assistant: those belong to requirements and tests
  const part = isPartObject(obj);
  const level = obj.attributes?.level;
  const test = level === "TC";
  const role = roleIn(user, projectId);
  const writable = can(role, test ? "test" : "write");
  const reviews = !part && can(role, "review");
  const extra = details && { objectId: obj.id, details, writable, onChange: setDetails };
  const near = [...(relations?.parents ?? []), ...(relations?.children ?? [])];
  const tests = near.filter((n) => n.level === "TC");
  const changed = (updated) => { setState({ obj: { ...obj, ...updated } }); announceChange(); };
  const date = (iso) => (iso ? new Date(iso).toLocaleString(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : "—");

  const tabs = [
    ["info", "quick.info"],
    !part && ["text", "panel.text"],
    test && ["result", "testResult.title"],
    test && ["steps", "details.steps"],
    !part && !test && ["criteria", "details.criteria", details?.criteria.length],
    !part && !test && ["why", "details.rationale"],
    ["links", "details.traceability", near.length],
    !part && !test && ["tests", "quick.tests", tests.length],
    ["impact", "impact.title"],
    ["comments", "detail.comments"],
    ["files", "details.files", details?.attachments?.length],
    !part && ["approval", "validation.title"],
    !part && ["ai", "ai.title"],
    ["history", "quick.history"],
  ].filter(Boolean);
  const shown = tabs.some(([id]) => id === tab) ? tab : "info";

  const stats = [
    ["links", "detail.links", near.length],
    test && ["steps", "details.steps", details?.steps?.length ?? 0],
    !part && !test && ["tests", "quick.tests", tests.length],
    !part && !test && ["criteria", "details.criteria", details?.criteria.length ? `${details.criteria.filter((c) => c.done).length}/${details.criteria.length}` : 0],
    ["files", "details.files", details?.attachments?.length ?? 0],
  ].filter(Boolean);

  const setStatus = async (status) => {
    setFailed(false);
    try {
      await post(`/objects/${obj.id}/validation`, { status });
      setChoosing(false);
      setSaved((n) => n + 1);
      announceChange();
    } catch {
      setFailed(true);
    }
  };
  const fact = (name, value) => <div><dt>{name}</dt><dd>{value}</dd></div>;

  return (
    <>
      {shell(obj.heading || obj.display_id, (
        <div className="qv">
          <div className="qv-top">
            <b className="qv-chip">{obj.display_id}</b>
            {level && <span className="qv-chip">{level}</span>}
            {!part && <StatusBadge obj={obj} />}
          </div>
          <div className="qv-split">
            <div className="qv-tabs" role="tablist" aria-orientation="vertical">
              {GROUPS.map(([group, ids]) => (
                <Fragment key={group}>
                  <small aria-hidden="true">{t(group)}</small>
                  {tabs.filter(([id]) => ids.includes(id)).map(([id, label, count]) => (
                    <button key={id} type="button" role="tab" aria-selected={shown === id} onClick={() => setTab(id)}><Icon name={ICONS[id]} /><span>{t(label)}</span>{count > 0 && <em>{count}</em>}</button>
                  ))}
                </Fragment>
              ))}
            </div>
            <div className="qv-body" role="tabpanel">
              <h3 className="qv-title">{t(tabs.find(([id]) => id === shown)[1])}</h3>
              <Bare.Provider value>
                {shown === "info" && (
                  <>
                    <div className="qv-stats">
                      {stats.map(([id, label, value]) => (
                        <button key={id} type="button" onClick={() => setTab(id)}><Icon name={ICONS[id]} size={20} /><b>{value}</b><span>{t(label)}</span></button>
                      ))}
                    </div>
                    {!part && obj.text && <blockquote className="qv-quote">{obj.text}</blockquote>}
                    <dl>
                      {moduleName && fact(t("quick.module"), moduleName)}
                      {level && fact(t("trace.level"), test ? t("details.kind.TC") : t(`modules.level.${level}`, level))}
                      {!part && definitions.filter((d) => d.key !== "level" && (d.key !== "test_type" || test)).map((d) => (
                        <div key={d.id}><dt>{attrName(d, t)}</dt><dd><ValueDisplay def={d} types={types} value={obj.attributes?.[d.key]} /></dd></div>
                      ))}
                    </dl>
                    {!part && definitions.length === 0 && <p className="muted">{t("detail.noAttributes")}</p>}
                    {extra && !part && <TagsRow {...extra} />}
                  </>
                )}
                {shown === "text" && <Panel id="text" title={t("panel.text")}><div className="prose">{obj.text || "—"}</div></Panel>}
                {shown === "result" && <TestResultCard obj={obj} writable={can(role, "test")} onChange={changed} />}
                {shown === "steps" && extra && <TestSteps {...extra} />}
                {shown === "criteria" && extra && <CriteriaCard {...extra} />}
                {shown === "why" && extra && <RationaleCard {...extra} />}
                {shown === "links" && (
                  <div className="qv-views" role="group" aria-label={t("details.traceability")}>
                    {[["links", "detail.links"], ["trace", "details.upDown"], ["map", "details.mindMap"]].map(([id, label]) => (
                      <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{t(label)}</button>
                    ))}
                  </div>
                )}
                {shown === "links" && view === "map" && <MindMapView projectId={projectId} object={obj} onPick={(e, n) => { e.preventDefault(); onOpen(n.id); }} />}
                {shown === "links" && view === "trace" && <TraceColumn projectId={projectId} object={obj} />}
                {shown === "links" && view === "links" && <LinksCard obj={obj} projectId={projectId} writable={can(role, "trace")} />}
                {shown === "tests" && (tests.length === 0 ? <p className="muted">{t("details.none")}</p> : (
                  <ul className="qv-list">{tests.map((n) => (
                    <li key={n.id}>
                      <button type="button" className="qv-open" onClick={() => navigate(`/projects/${projectId}/objects/${n.id}`)}>{n.display_id}</button>
                      <span>{n.heading}</span>
                      {n.suspect && <span className="badge red">{t("detail.suspect")}</span>}
                    </li>
                  ))}</ul>
                ))}
                {shown === "impact" && <ImpactCard projectId={projectId} objectId={obj.id} />}
                {shown === "comments" && <CommentsCard objectId={obj.id} writable={can(role, "comment")} />}
                {shown === "files" && extra && <AttachmentsCard {...extra} />}
                {shown === "approval" && <ValidationCard obj={obj} projectId={projectId} userId={user?.id} canWrite={can(role, "write")} canReview={reviews} onChange={changed} />}
                {shown === "ai" && <AiCard />}
                {shown === "history" && (
                  <dl>
                    {fact(t("quick.createdBy"), details?.created_by ?? "—")}
                    {fact(t("quick.createdAt"), date(details?.created_at))}
                    {fact(t("quick.updatedBy"), details?.updated_by ?? "—")}
                    {fact(t("quick.updatedAt"), date(details?.updated_at))}
                    {obj.validated_by && fact(t(`status.${(STATUS[obj.validation_status] ?? STATUS.not_reviewed)[0]}`), `${obj.validated_by} · ${date(obj.validated_at)}`)}
                  </dl>
                )}
              </Bare.Provider>
            </div>
          </div>
          {failed && <p role="alert" className="error">{t("common.error")}</p>}
          {(writable || reviews) && (
            <div className="qv-foot">
              {details?.updated_by && <span className="qv-meta">{t("quick.updatedBy")}: <b>{details.updated_by}</b> · {date(details.updated_at)}</span>}
              {writable && <button type="button" onClick={() => setEditing(true)}>{t("common.edit")}</button>}
              {reviews && !choosing && <button type="button" className="qv-main" onClick={() => setChoosing(true)}>{t("quick.setStatus")}</button>}
              {reviews && choosing && [["validated", "bulk.validate"], ["rejected", "bulk.reject"], ["not_reviewed", "bulk.reset"]].map(([status, label]) => (
                <button key={status} type="button" className={status === "validated" ? "qv-main" : undefined} onClick={() => setStatus(status)}>{t(label)}</button>
              ))}
            </div>
          )}
        </div>
      ))}
      {editing && (
        <EditObjectModal node={obj} types={types} definitions={definitions.filter((d) => d.key !== "level" && (d.key !== "test_type" || test))}
          onError={() => { setEditing(false); setFailed(true); }} onClose={() => setEditing(false)}
          onSaved={() => { setEditing(false); setSaved((n) => n + 1); announceChange(); setDetails(null); get(`/objects/${obj.id}/details`).then((d) => d?.criteria && setDetails(d)).catch(() => {}); }} />
      )}
    </>
  );
}
