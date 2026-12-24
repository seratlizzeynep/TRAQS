import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// Import and export are not built yet (SW-24); the buttons show where they will be.
export default function ImportExport() {
  const { t } = useI18n();
  const off = { type: "button", "aria-disabled": true, title: t("common.unavailable") };
  return (
    <>
      <button {...off}><Icon name="import" />{t("modules.import")}</button>
      <button {...off}><Icon name="export" />{t("modules.export")}</button>
    </>
  );
}
