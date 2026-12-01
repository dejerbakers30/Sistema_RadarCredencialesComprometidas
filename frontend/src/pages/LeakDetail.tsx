import { useState } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useLeak, useUpdateLeak } from "@/hooks/useLeaks";
import { useManualReset } from "@/hooks/useResets";
import { extractErrorMessage } from "@/lib/api";
import { SeverityBadge } from "@/components/common/SeverityBadge";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { ErrorState, LoadingState, PageHeader, SectionCard } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { useCan } from "@/hooks/useCan";
import { formatDateTime } from "@/lib/format";

export default function LeakDetail() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const { data, isLoading, isError } = useLeak(id);
  const update = useUpdateLeak();
  const manualReset = useManualReset();
  const canWrite = useCan("write", "leaks");
  const canExecute = useCan("execute", "resets");
  const [confirm, setConfirm] = useState<"false-positive" | "containment" | null>(null);
  if (isLoading) return <LoadingState label={t("leaks.detailLoading")} />;
  if (isError || !data) return <ErrorState message={t("leaks.detailError")} />;
  return <div className="space-y-7">
    <PageHeader eyebrow={t("leaks.detailEyebrow")} title={data.breach_origen} description={t("leaks.detailDesc", { email: data.email_corporativo })} />
    <div className="grid gap-5 lg:grid-cols-2">
      <SectionCard title={t("leaks.identTitle")}><div className="grid gap-5 sm:grid-cols-2"><Field label={t("leaks.emailLabel")} value={data.email_corporativo} /><Field label={t("leaks.domainLabel")} value={data.breach_dominio ?? "—"} /><Field label={t("leaks.sourceLabel")} value={data.fuente_detalle ?? "—"} /><Field label={t("leaks.stateLabel")} value={<StatusIndicator value={data.estado} />} /></div></SectionCard>
      <SectionCard title={t("leaks.exposureTitle")}><div className="grid gap-5 sm:grid-cols-2"><Field label={t("leaks.breachDateLabel")} value={data.fecha_breach ?? "—"} /><Field label={t("leaks.detectedDateLabel")} value={formatDateTime(data.fecha_deteccion)} /><Field label={t("leaks.exposedDataLabel")} value={data.datos_expuestos?.join(", ") ?? t("common.notSpecified")} /><Field label={t("leaks.severityLabel")} value={<SeverityBadge value={data.severidad} />} /></div></SectionCard>
      <SectionCard title={t("leaks.responseTitle")} className="lg:col-span-2"><div className="grid gap-5 sm:grid-cols-3"><Field label={t("leaks.containmentState")} value={<StatusIndicator value={data.estado === "contenido" ? "exitoso" : "pendiente"} />} /><Field label={t("leaks.containmentDate")} value={data.fecha_contencion ? formatDateTime(data.fecha_contencion) : t("leaks.pending")} /><Field label={t("leaks.identifier")} value={<code className="break-all text-xs text-slate-500">{data.hash_canonico}</code>} /></div></SectionCard>
    </div>
    <div className="flex flex-wrap gap-3">{canWrite && data.estado !== "falso_positivo" && <Button variant="outline" onClick={() => setConfirm("false-positive")}>{t("leaks.markFalsePositive")}</Button>}{canExecute && data.estado !== "contenido" && <Button onClick={() => setConfirm("containment")} disabled={manualReset.isPending}>{manualReset.isPending ? t("leaks.forcingContainment") : t("leaks.forceContainment")}</Button>}</div>
    {manualReset.isError && <p role="alert" className="text-sm text-rose-700">{extractErrorMessage(manualReset.error)}</p>}
    {manualReset.data && <p role="status" className="text-sm text-emerald-700">{t("leaks.containmentRecorded", { result: manualReset.data.resultado })}</p>}
    <ConfirmDialog open={confirm === "false-positive"} onOpenChange={(open) => !open && setConfirm(null)} title={t("leaks.fpDialogTitle")} description={t("leaks.fpDialogDesc")} confirmLabel={t("leaks.markFalsePositive")} loading={update.isPending} onConfirm={() => update.mutate({ id: data.id, data: { estado: "falso_positivo" } }, { onSuccess: () => setConfirm(null) })} />
    <ConfirmDialog open={confirm === "containment"} onOpenChange={(open) => !open && setConfirm(null)} title={t("leaks.containDialogTitle")} description={t("leaks.containDialogDesc")} confirmLabel={t("leaks.containConfirm")} loading={manualReset.isPending} onConfirm={() => manualReset.mutate({ leak_hit_id: data.id }, { onSuccess: () => setConfirm(null) })} />
  </div>;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) { return <div><div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</div><div className="mt-1 text-sm text-slate-700">{value}</div></div>; }
