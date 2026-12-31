import { useSearchParams } from "react-router-dom";
import { useEffect, useState } from "react";
import { get } from "../api.js";
import { useI18n } from "../i18n.jsx";
import { MindMapView, ProjectMap } from "./MindMap.jsx";

const flatten = (nodes, out = new Map()) => {
  nodes.forEach((n) => { out.set(n.id, n); flatten(n.children, out); });
  return out;
};

// The mind map tab: the whole project, or what surrounds the chosen object.
export default function MapTab({ projectId, tree }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [name, setName] = useState("TRAQS");
  useEffect(() => {
    let current = true;
    get(`/projects/${projectId}`).then((p) => current && p?.name && setName(p.name)).catch(() => {});
    return () => { current = false; };
  }, [projectId]);
  const all = flatten(tree);
  const chosen = all.get(Number(params.get("object")));
  const pick = (id) => setParams(id ? { tab: "map", object: id } : { tab: "map" }, { replace: true });
  return (
    <div className="map-card">
      <label className="map-pick">
        <span>{t("details.centre")}</span>
        <select value={chosen?.id ?? ""} onChange={(e) => pick(e.target.value)}>
          <option value="">{t("details.wholeProject")}</option>
          {[...all.values()].sort((a, b) => a.display_id.localeCompare(b.display_id)).map((n) => <option key={n.id} value={n.id}>{n.display_id} {n.heading}</option>)}
        </select>
      </label>
      {chosen ? <MindMapView key={chosen.id} projectId={projectId} object={chosen} /> : <ProjectMap projectId={projectId} name={name} tree={tree} />}
    </div>
  );
}
