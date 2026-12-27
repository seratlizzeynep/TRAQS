import { Link } from "react-router-dom";
import { useI18n } from "../i18n.jsx";
import Icon from "./Icon.jsx";

// A small button beside an identifier that opens the object's details, as the identifier itself does.
export default function OpenDetail({ to, id }) {
  const { t } = useI18n();
  return <Link to={to} className="open-detail" aria-label={`${t("items.openDetail")}: ${id}`} title={t("items.openDetail")}><Icon name="open" /></Link>;
}
