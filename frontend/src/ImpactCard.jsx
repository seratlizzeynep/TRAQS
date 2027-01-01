import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { get } from "./api.js";
import Panel from "./components/Panel.jsx";
import { useI18n } from "./i18n.jsx";
import { STATUS } from "./validation.jsx";

// Impact analysis of one object (SW-12): everything below it (requirements, design items, test cases)
// that a change to it affects, with type and status. Also used by the change request form.
export default function ImpactCard({ projectId, objectId }) {
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setData(null);
    get(`/objects/${objectId}/impact`).then((d) => current && setData(d)).catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [objectId]);

  return (
    <Panel id="impact" title={t("impact.title")} badge={data?.total ? <span className="badge">{data.total}</span> : null}>
      {failed ? <p role="alert" className="error">{t("common.error")}</p> : data === null ? <span className="muted">{t("common.loading")}</span> : data.total === 0 ? (
        <span className="muted">{t("impact.none")}</span>
      ) : (
        <>
          <p>
            <strong>{data.total}</strong> {t("impact.summary")}:{" "}
            {Object.entries(data.by_level).map(([level, n]) => <span key={level} className="badge purple" style={{ marginRight: ".3rem" }}>{level} · {n}</span>)}
          </p>
          <div className="table-wrap"><table className="grid">
            <thead><tr><th>{t("impact.level")}</th><th>{t("impact.item")}</th><th>{t("impact.status")}</th><th>{t("impact.depth")}</th></tr></thead>
            <tbody>
              {data.items.map((i) => {
                const [key, color] = STATUS[i.status] ?? STATUS.not_reviewed;
                return (
                  <tr key={i.id}>
                    <td>{i.level ?? "—"}</td>
                    <td><Link to={`/projects/${projectId}/objects/${i.id}`}>{i.display_id}</Link> <strong>{i.heading}</strong>{i.suspect && <> <span className="badge red">{t("impact.suspect")}</span></>}</td>
                    <td><span className={`badge ${color}`}>{t(`status.${key}`)}</span></td>
                    <td>{i.depth}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        </>
      )}
    </Panel>
  );
}
