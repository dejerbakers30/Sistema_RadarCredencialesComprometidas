import { AlertTriangle, CheckCircle2, Clock3, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useDashboardSummary, useKpis } from "@/hooks/useLeaks";
import { KpiCard } from "@/components/common/KpiCard";
import { TrendLine } from "@/components/charts/TrendLine";
import { SeverityDonut } from "@/components/charts/SeverityDonut";
import { TopBreachesBar } from "@/components/charts/TopBreachesBar";
import { ResetsStackedBar } from "@/components/charts/ResetsStackedBar";
import { EmptyState, ErrorState, LoadingState, PageHeader, SectionCard } from "@/components/common/PageHeader";

export default function Dashboard() {
  const { t } = useTranslation();
  const kpis = useKpis();
  const summary = useDashboardSummary(30);
  const loading = kpis.isLoading || summary.isLoading;

  return <div className="space-y-7">
    <PageHeader eyebrow={t("dashboard.eyebrow")} title={t("dashboard.title")} description={t("dashboard.description")} />
    {kpis.isError || summary.isError ? <ErrorState message={t("dashboard.loadError")} /> : null}
    {loading ? <LoadingState label={t("dashboard.loading")} /> : <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title={t("dashboard.kpiTotal")} value={kpis.data?.total ?? "—"} helper={t("dashboard.kpiTotalHelp")} icon={AlertTriangle} />
        <KpiCard title={t("dashboard.kpiPending")} value={kpis.data?.nuevos ?? "—"} helper={t("dashboard.kpiPendingHelp")} tone="warning" icon={Clock3} />
        <KpiCard title={t("dashboard.kpiContained")} value={kpis.data?.contenidos ?? "—"} helper={t("dashboard.kpiContainedHelp")} tone="success" icon={CheckCircle2} />
        <KpiCard title={t("dashboard.kpiMttc")} value={kpis.data?.mttc_min ? `${kpis.data.mttc_min.toFixed(1)} min` : "—"} helper={t("dashboard.kpiMttcHelp")} tone="info" icon={ShieldCheck} />
      </div>
      {summary.data && <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard title={t("dashboard.trendTitle")} description={t("dashboard.trendDesc")}><ChartOrEmpty hasData={summary.data.tendencia_diaria.length > 0}><TrendLine data={summary.data.tendencia_diaria} /></ChartOrEmpty></SectionCard>
        <SectionCard title={t("dashboard.severityTitle")} description={t("dashboard.severityDesc")}><ChartOrEmpty hasData={summary.data.por_severidad.length > 0}><SeverityDonut data={summary.data.por_severidad} /></ChartOrEmpty></SectionCard>
        <SectionCard title={t("dashboard.breachesTitle")} description={t("dashboard.breachesDesc")}><ChartOrEmpty hasData={summary.data.top_breaches.length > 0}><TopBreachesBar data={summary.data.top_breaches} /></ChartOrEmpty></SectionCard>
        <SectionCard title={t("dashboard.resetsTitle")} description={t("dashboard.resetsDesc")}><ChartOrEmpty hasData={summary.data.resets_estado.length > 0}><ResetsStackedBar data={summary.data.resets_estado} /></ChartOrEmpty></SectionCard>
      </div>}
      <SectionCard title={t("dashboard.recurrentTitle")} description={t("dashboard.recurrentDesc")}><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-400"><tr><th className="pb-3 font-semibold">{t("dashboard.userCol")}</th><th className="pb-3 text-right font-semibold">{t("dashboard.leaksCol")}</th></tr></thead><tbody className="divide-y divide-slate-100">{summary.data?.reincidentes.map((r) => <tr key={r.email}><td className="py-3 font-medium text-slate-700">{r.email}</td><td className="py-3 text-right text-slate-500">{r.total}</td></tr>)}</tbody></table></div>{summary.data?.reincidentes.length === 0 && <EmptyState title={t("dashboard.noRecurrentTitle")} description={t("dashboard.noRecurrentDesc")} />}</SectionCard>
    </>}
  </div>;
}

function ChartOrEmpty({ hasData, children }: { hasData: boolean; children: React.ReactNode }) {
  const { t } = useTranslation();
  return hasData ? <div className="h-64 w-full">{children}</div> : <EmptyState title={t("dashboard.noChartTitle")} description={t("dashboard.noChartDesc")} />;
}
