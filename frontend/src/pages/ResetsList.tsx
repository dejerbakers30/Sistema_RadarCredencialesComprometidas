import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useResets, useManualReset } from "@/hooks/useResets";
import { DataTable } from "@/components/common/DataTable";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { PageHeader, SectionCard } from "@/components/common/PageHeader";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useCan } from "@/hooks/useCan";
import { formatDateTime } from "@/lib/format";

export default function ResetsList() {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useResets();
  const manual = useManualReset();
  const canExecute = useCan("execute", "resets");
  const [open, setOpen] = useState(false);
  const [leakId, setLeakId] = useState("");
  const [motivo, setMotivo] = useState("");
  const submit = () => manual.mutate({ leak_hit_id: leakId, motivo }, { onSuccess: () => { setOpen(false); setLeakId(""); setMotivo(""); } });
  return <div className="space-y-7">
    <PageHeader eyebrow={t("resets.eyebrow")} title={t("resets.title")} description={t("resets.description")} actions={canExecute && <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button>{t("resets.manualAction")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("resets.dialogTitle")}</DialogTitle></DialogHeader><div className="space-y-4"><Input aria-label={t("resets.leakIdLabel")} placeholder={t("resets.leakIdPlaceholder")} value={leakId} onChange={(e) => setLeakId(e.target.value)} /><Input aria-label={t("resets.reasonLabel")} placeholder={t("resets.reasonPlaceholder")} value={motivo} onChange={(e) => setMotivo(e.target.value)} /><Button onClick={submit} disabled={!leakId || manual.isPending} className="w-full">{manual.isPending ? t("resets.executing") : t("resets.execute")}</Button></div></DialogContent></Dialog>} />
    <SectionCard title={t("resets.tableTitle")} description={t("resets.recentCount", { count: data?.length ?? 0 })}>{isError ? <div role="alert" className="text-sm text-rose-700">{t("resets.loadError")}</div> : <DataTable loading={isLoading} rows={data ?? []} emptyText={t("resets.empty")} columns={[{ key: "leak_hit_id", header: t("resets.colLeak"), render: (r) => <code className="text-xs text-slate-500">{r.leak_hit_id.slice(0, 8)}…</code> }, { key: "metodo", header: t("resets.colMethod"), render: (r) => <span className="capitalize">{r.metodo}</span> }, { key: "resultado", header: t("resets.colState"), render: (r) => <StatusIndicator value={r.resultado} /> }, { key: "intentos", header: t("resets.colAttempts") }, { key: "timestamp", header: t("resets.colDate"), render: (r) => formatDateTime(r.timestamp) }, { key: "error_detalle", header: t("resets.colResult"), render: (r) => r.error_detalle ?? t("resets.noIncidents") }]} />}</SectionCard>
  </div>;
}
