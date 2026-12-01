import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export default function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="text-center py-20 space-y-3">
      <h1 className="text-3xl font-semibold">404</h1>
      <p className="text-muted-foreground">{t("errors.notFound")}</p>
      <Link to="/dashboard" className="text-primary hover:underline">{t("common.backToDashboard")}</Link>
    </div>
  );
}
