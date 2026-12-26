import { useI18n } from "../i18n.jsx";

// The name and emblem of the application, between the top bar and the screen itself.
export default function AppBanner() {
  const { t } = useI18n();
  return (
    <div className="app-banner">
      <div>
        <strong>TRAQS</strong>
        <span>{t("banner.tagline")}</span>
      </div>
      <span className="emblem"><img src="/brand.jpg" alt="" draggable="false" /></span>
    </div>
  );
}
