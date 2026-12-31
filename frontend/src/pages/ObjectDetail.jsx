import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { get } from "../api.js";
import { ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import CommentsCard from "../components/CommentsCard.jsx";
import Panel from "../components/Panel.jsx";
import EditObjectModal from "../components/EditObjectModal.jsx";
import { AttachmentsCard, CriteriaCard, RationaleCard, TagsRow } from "../details/DetailCards.jsx";
import TestSteps from "../details/TestSteps.jsx";
import TraceColumn from "../details/TraceColumn.jsx";
import { useDetails } from "../details/useDetails.js";
import { useAuth } from "../auth.jsx";
import { useI18n } from "../i18n.jsx";
import LinksCard, { isPartObject } from "../links/LinksCard.jsx";
import { can, roleIn } from "../permissions.js";
import { StatusBadge } from "../validation.jsx";
import TestResultCard from "../TestResultCard.jsx";
import ValidationCard from "../ValidationCard.jsx";
import ImpactCard from "../ImpactCard.jsx";

// S4 (object detail) with S5 (AI assistant panel). The AI actions are not available yet.
export default function ObjectDetail() {
  const { t, lang } = useI18n();
  const { projectId, objectId } = useParams();
  const navigate = useNavigate();
  const { key } = useLocation(); // "default" when the page was opened directly, with nothing to go back to
  const { user } = useAuth();
  const { types, definitions } = useAttributes(projectId);
  const [state, setState] = useState({ loading: true });
  const [details, setDetails] = useDetails(objectId);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(0); // counts edits, so the object is read again
  const [moduleName, setModuleName] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const obj = await get(`/objects/${objectId}`);
        if (!cancelled) setState({ obj });
      } catch (e) {
        if (!cancelled) setState({ error: e });
      }
    })();
    return () => { cancelled = true; };
  }, [objectId, saved]);
  useEffect(() => { setEditing(false); }, [objectId]);
  useEffect(() => {
    let current = true;
    get(`/projects/${projectId}/modules`).then((list) => {
      if (current && Array.isArray(list)) setModuleName(list.find((m) => m.id === state.obj?.module_id)?.name ?? null);
    }).catch(() => {});
    return () => { current = false; };
  }, [projectId, state.obj?.module_id]);

  if (state.loading) return <p>{t("common.loading")}</p>;
  if (state.error) return <p role="alert" className="error">{t(state.error.status === 404 ? "detail.notFound" : "common.error")}</p>;
  const { obj } = state;
  const off = { disabled: true, title: t("common.unavailable") };
  // a part has no requirement attributes, approval or text assistant: those belong to requirements and tests
  const part = isPartObject(obj);
  const level = obj.attributes?.level;
  const test = level === "TC";
  const writable = can(roleIn(user, projectId), test ? "test" : "write");
  const extra = details && { objectId: obj.id, details, writable, onChange: setDetails };
  const kind = t(test ? "details.kind.TC" : part ? "details.kind.part" : level ? `details.kind.${level}` : "details.kind.object");
  const when = (by, at) => (at ? `${by ?? "—"} · ${new Date(at).toLocaleDateString(lang)}` : "—");
  const fact = (name, value) => <div className="attr-tile">{name}: <b>{value}</b></div>;

  return (
    <section className="req-page">
      <div className="req-bar">
        <button type="button" className="back-link"
          onClick={() => (key !== "default" ? navigate(-1) : navigate(`/projects/${projectId}/${part ? "modules" : test ? "tests" : "requirements"}`))}>
          ← {t("common.back")}
        </button>
        <div className="toolbar">
          <Link className="bar-link" to={`/projects/${projectId}/traceability?tab=map&object=${obj.id}`}>{t("details.mindMap")}</Link>
          {writable && <button type="button" onClick={() => setEditing(true)}>{t("common.edit")}</button>}
        </div>
      </div>

      <div className="req-sheet">
        <div className="req-main">
          <p className="req-kicker">{obj.display_id} · {kind}</p>
          <h1 className="screen-title">
            <span className="sr-only">{obj.display_id}</span>
            <span className="title-name">{obj.heading || obj.display_id}</span>
          </h1>
          {!part && obj.text && (
            <Panel id="text" title={t("detail.text")}>
              <div className="prose">{obj.text}</div>
            </Panel>
          )}
          {extra && test && <TestSteps key={`steps-${obj.id}`} {...extra} />}
          {extra && !part && !test && <>
            <CriteriaCard key={`criteria-${obj.id}`} {...extra} />
            <RationaleCard key={`why-${obj.id}`} {...extra} />
          </>}
        </div>

        <div className="req-props">
          {test && (
            <TestResultCard key={`result-${obj.id}`} obj={obj} writable={can(roleIn(user, projectId), "test")}
              onChange={(updated) => setState({ ...state, obj: { ...obj, ...updated } })} />
          )}
          <Panel id="attributes" title={t("detail.attributes")}>
            <div className="attr-tiles">
              {!part && fact(t("col.status"), <StatusBadge obj={obj} />)}
              {!part && definitions.filter((d) => d.key !== "level" && (d.key !== "test_type" || test)).map((d) => (
                <div key={d.id} className="attr-tile">{attrName(d, t)}: <b><ValueDisplay def={d} types={types} value={obj.attributes?.[d.key]} /></b></div>
              ))}
              {!part && definitions.length === 0 && <span className="muted">{t("detail.noAttributes")}</span>}
              {moduleName && fact(t("details.module"), moduleName)}
              {details && fact(t("details.createdBy"), when(details.created_by, details.created_at))}
              {details && fact(t("details.updatedBy"), when(details.updated_by, details.updated_at))}
            </div>
            {extra && !part && <TagsRow key={`tags-${obj.id}`} {...extra} />}
          </Panel>
        </div>

        <div className="req-trace">
          <h2>{t("details.traceability")}</h2>
          <TraceColumn key={`trace-${obj.id}`} projectId={projectId} object={obj} />
        </div>
      </div>

      <div className="board req-more">
        <div className="board-col">
          <LinksCard key={obj.id} obj={obj} projectId={projectId} writable={can(roleIn(user, projectId), "trace")} />
          <ImpactCard key={`impact-${obj.id}`} objectId={obj.id} />
          <CommentsCard key={`comments-${obj.id}`} objectId={obj.id} writable={can(roleIn(user, projectId), "comment")} />
        </div>
        <div className="board-col">
          {extra && <AttachmentsCard key={`files-${obj.id}`} {...extra} />}
          {!part && <>
            <ValidationCard key={obj.id} obj={obj} projectId={projectId} userId={user?.id} canWrite={can(roleIn(user, projectId), "write")} canReview={can(roleIn(user, projectId), "review")}
              onChange={(updated) => setState({ ...state, obj: { ...obj, ...updated } })} />
            <Panel id="ai" title={t("ai.title")}>
              <div className="toolbar">
                <button type="button" {...off}>{t("detail.classify")}</button>
                <button type="button" {...off}>{t("detail.checkQuality")}</button>
                <button type="button" {...off}>{t("detail.rewrite")}</button>
              </div>
              <p className="empty-note">{t("ai.empty")}</p>
              <div className="toolbar">
                <button type="button" className="primary" {...off}>{t("common.accept")}</button>
                <button type="button" {...off}>{t("common.edit")}</button>
                <button type="button" {...off}>{t("common.reject")}</button>
              </div>
            </Panel>
          </>}
        </div>
      </div>

      {editing && (
        <EditObjectModal node={obj} types={types} definitions={definitions.filter((d) => d.key !== "level" && (d.key !== "test_type" || test))}
          onError={() => setState({ error: {} })} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); setSaved(saved + 1); setDetails(null); get(`/objects/${obj.id}/details`).then((d) => d?.criteria && setDetails(d)).catch(() => {}); }} />
      )}
    </section>
  );
}
