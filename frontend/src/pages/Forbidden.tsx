import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export default function Forbidden() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-20 space-y-3">
      <h1 className="text-3xl font-semibold">403</h1>
      <p className="text-muted-foreground">{t("errors.forbidden")}</p>
      <Link to="/dashboard" className="text-primary hover:underline">{t("common.backToDashboard")}</Link>
    </div>
  );
}
