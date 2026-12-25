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
      <svg viewBox="0 0 64 64" fill="none" stroke="#ecdcc0" strokeWidth="1.2" aria-hidden="true">
        <circle cx="32" cy="32" r="18" strokeDasharray="2 2.4" opacity=".75" />
        <circle cx="32" cy="32" r="13" />
        <path d="M32 19l11 6.5v13L32 45l-11-6.5v-13z" opacity=".7" />
        <path d="M26 26h12M32 26v13" strokeWidth="2" />
      </svg>
    </div>
  );
}
