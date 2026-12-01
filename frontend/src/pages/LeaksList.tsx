import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLeaks } from "@/hooks/useLeaks";
import { DataTable } from "@/components/common/DataTable";
import { SeverityBadge } from "@/components/common/SeverityBadge";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { FilterBar } from "@/components/common/FilterBar";
import { PageHeader, SectionCard } from "@/components/common/PageHeader";
import { Select } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";

export default function LeaksList() {
  const { t } = useTranslation();
  const [estado, setEstado] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [email, setEmail] = useState("");
  const [page, setPage] = useState(0);
  const limit = 25;
  useEffect(() => { const timer = window.setTimeout(() => { setEmail(emailInput); setPage(0); }, 350); return () => window.clearTimeout(timer); }, [emailInput]);
  const { data, isLoading, isError } = useLeaks({ estado: estado || undefined, email: email || undefined, limit, offset: page * limit });
  const clear = () => { setEmailInput(""); setEmail(""); setEstado(""); setPage(0); };
  return <div className="space-y-7">
    <PageHeader eyebrow={t("leaks.eyebrow")} title={t("leaks.title")} description={t("leaks.description")} />
    <FilterBar search={emailInput} onSearch={setEmailInput} onClear={clear}>
      <Select aria-label={t("leaks.filterState")} value={estado} onValueChange={(v) => { setEstado(v); setPage(0); }} className="min-w-44"><option value="">{t("leaks.allStates")}</option><option value="nuevo">{t("status.nuevo")}</option><option value="contenido">{t("status.contenido")}</option><option value="resuelto">{t("status.resuelto")}</option><option value="falso_positivo">{t("status.falso_positivo")}</option></Select>
    </FilterBar>
    <SectionCard title={t("leaks.tableTitle")} description={t("leaks.pageCount", { count: data?.length ?? 0 })}>
      {isError ? <div role="alert" className="text-sm text-rose-700">{t("leaks.loadError")}</div> : <DataTable loading={isLoading} rows={data ?? []} emptyText={t("leaks.empty")} columns={[
        { key: "email_corporativo", header: t("leaks.colUser"), render: (r) => <Link to={`/leaks/${r.id}`} className="font-semibold text-primary hover:underline">{r.email_corporativo}</Link> },
        { key: "breach_origen", header: t("leaks.colBreach"), render: (r) => <span className="font-medium text-slate-700">{r.breach_origen}</span> },
        { key: "datos_expuestos", header: t("leaks.colData"), render: (r) => r.datos_expuestos?.slice(0, 2).join(", ") || t("common.notSpecified") },
        { key: "fecha_breach", header: t("leaks.colBreachDate"), render: (r) => r.fecha_breach ?? "—" },
        { key: "severidad", header: t("leaks.colSeverity"), render: (r) => <SeverityBadge value={r.severidad} /> },
        { key: "estado", header: t("leaks.colState"), render: (r) => <StatusIndicator value={r.estado} /> },
        { key: "fecha_deteccion", header: t("leaks.colDetected"), render: (r) => formatDateTime(r.fecha_deteccion) },
      ]} pagination={{ page, setPage, pageSize: limit, hasMore: (data?.length ?? 0) === limit }} />}
    </SectionCard>
  </div>;
}
