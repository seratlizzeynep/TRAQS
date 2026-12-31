import { useEffect, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { get } from "../api.js";
import { ValueDisplay } from "../attributes/inputs.jsx";
import { attrName } from "../attributes/labels.js";
import { useAttributes } from "../attributes/useAttributes.js";
import CommentsCard from "../components/CommentsCard.jsx";
import Panel from "../components/Panel.jsx";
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
  const { t } = useI18n();
  const { projectId, objectId } = useParams();
  const navigate = useNavigate();
  const { key } = useLocation(); // "default" when the page was opened directly, with nothing to go back to
  const { user } = useAuth();
  const { types, definitions } = useAttributes(projectId);
  const [state, setState] = useState({ loading: true });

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
  }, [objectId]);

  if (state.loading) return <p>{t("common.loading")}</p>;
  if (state.error) return <p role="alert" className="error">{t(state.error.status === 404 ? "detail.notFound" : "common.error")}</p>;
  const { obj } = state;
  const off = { disabled: true, title: t("common.unavailable") };
  // a part has no requirement attributes, approval or text assistant: those belong to requirements and tests
  const part = isPartObject(obj);

  return (
    <section>
      <button type="button" className="back-link"
        onClick={() => (key !== "default" ? navigate(-1) : navigate(`/projects/${projectId}/${part ? "modules" : obj.attributes?.level === "TC" ? "tests" : "requirements"}`))}>
        ← {t("common.back")}
      </button>
      <h1 className="screen-title">
        <span>{obj.display_id}</span>
        {obj.heading && <span className="title-name">{obj.heading}</span>}
        {!part && <StatusBadge obj={obj} />}
      </h1>
      <div className="board">
        <div className="board-col">
          {!part && obj.text && (
            <Panel id="text" title={t("detail.text")}>
              <div>{obj.text}</div>
            </Panel>
          )}
          <LinksCard key={obj.id} obj={obj} projectId={projectId} writable={can(roleIn(user, projectId), "trace")} />
          <ImpactCard key={`impact-${obj.id}`} objectId={obj.id} />
        </div>
        <div className="board-col">
          {obj.attributes?.level === "TC" && (
            <TestResultCard key={`result-${obj.id}`} obj={obj} writable={can(roleIn(user, projectId), "test")}
              onChange={(updated) => setState({ ...state, obj: { ...obj, ...updated } })} />
          )}
          <CommentsCard key={`comments-${obj.id}`} objectId={obj.id} writable={can(roleIn(user, projectId), "comment")} />
          {!part && <>
          <Panel id="attributes" title={t("detail.attributes")}>
            {definitions.length === 0 ? <span className="muted">{t("detail.noAttributes")}</span> : (
              <div className="attr-tiles">
                {definitions.filter((d) => d.key !== "level" && (d.key !== "test_type" || obj.attributes?.level === "TC")).map((d) => (
                  <div key={d.id} className="attr-tile">{attrName(d, t)}: <b><ValueDisplay def={d} types={types} value={obj.attributes?.[d.key]} /></b></div>
                ))}
              </div>
            )}
          </Panel>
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
    </section>
  );
}
