import { useI18n } from "../i18n.jsx";
import { ACTION_GROUPS, SOON } from "../permissions.js";

// The permissions by group, to be ticked. `locked` ones are held anyway (they come from the role);
// those whose screen is not built yet cannot be ticked.
export default function PermissionList({ legend, hint, checked, locked = () => false, onToggle }) {
  const { t } = useI18n();
  return (
    <fieldset className="perm-list">
      <legend>{legend}</legend>
      {hint && <p className="muted">{hint}</p>}
      {ACTION_GROUPS.map((g) => (
        <div key={g.key} className="perm-group" role="group" aria-label={t(`perm.group.${g.key}`)}>
          <strong>{t(`perm.group.${g.key}`)}</strong>
          <div>
            {g.actions.map((a) => {
              const soon = SOON.includes(a);
              return (
                <label key={a} className={locked(a) ? "check from-role" : "check"} title={t(`perm.${a}.long`)}>
                  <input type="checkbox" checked={locked(a) || checked.includes(a)} disabled={soon || locked(a)} onChange={() => onToggle(a)} />
                  <span>{t(`perm.${a}`)}</span>
                  {soon && <em>{t("perm.soon")}</em>}
                </label>
              );
            })}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
