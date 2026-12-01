import { useState } from "react";
import { Bell, Mail, MessageSquare } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "@/lib/api";
import { EmptyState, PageHeader, SectionCard } from "@/components/common/PageHeader";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { FilterBar } from "@/components/common/FilterBar";
import { Pagination } from "@/components/common/Pagination";
import { Select } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";

interface Notificacion { id: string; destinatario: string; canal: string; plantilla: string | null; enviado_en: string | null; estado: string; error_detalle: string | null }
interface NotificationPage { items: Notificacion[]; total: number; limit: number; offset: number }

export default function Notifications() {
  const { t } = useTranslation();
  const [estado, setEstado] = useState("");
  const [canal, setCanal] = useState("");
  const [page, setPage] = useState(0);
  const limit = 20;
  const query = useQuery({ queryKey: ["notifications", estado, canal, page], queryFn: async () => (await api.get<NotificationPage>("/notifications", { params: { estado: estado || undefined, canal: canal || undefined, limit, offset: page * limit } })).data });
  return <div className="space-y-7">
    <PageHeader eyebrow={t("notifications.eyebrow")} title={t("notifications.title")} description={t("notifications.description")} />
    <FilterBar onClear={() => { setEstado(""); setCanal(""); setPage(0); }}><Select aria-label={t("notifications.filterState")} value={estado} onValueChange={(v) => { setEstado(v); setPage(0); }}><option value="">{t("notifications.allStates")}</option><option value="enviado">{t("status.enviado")}</option><option value="fallido">{t("status.fallido")}</option><option value="pendiente">{t("status.pendiente")}</option></Select><Select aria-label={t("notifications.filterChannel")} value={canal} onValueChange={(v) => { setCanal(v); setPage(0); }}><option value="">{t("notifications.allChannels")}</option><option value="email">Email</option><option value="slack">Slack</option><option value="teams">Teams</option></Select></FilterBar>
    <SectionCard title={t("notifications.historyTitle")} description={query.data ? t("notifications.count", { count: query.data.total }) : t("notifications.recent")}>{query.isLoading ? <div className="py-8 text-center text-sm text-slate-500">{t("notifications.loading")}</div> : query.isError ? <div role="alert" className="text-sm text-rose-700">{t("notifications.loadError")}</div> : !query.data?.items.length ? <EmptyState icon={Bell} title={t("notifications.emptyTitle")} description={t("notifications.emptyDesc")} /> : <><div className="space-y-3">{query.data.items.map((n) => <article key={n.id} className="flex gap-4 rounded-lg border border-slate-100 p-4 hover:bg-slate-50"><div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-primary">{n.canal === "email" ? <Mail className="h-4 w-4" /> : <MessageSquare className="h-4 w-4" />}</div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold text-slate-800">{n.plantilla ?? t("notifications.defaultTemplate")}</h3><StatusIndicator value={n.estado} /></div><p className="mt-1 text-xs text-slate-500">{n.destinatario} · {n.canal} · {n.enviado_en ? formatDateTime(n.enviado_en) : t("notifications.pendingSend")}</p>{n.error_detalle && <p className="mt-2 text-xs text-rose-700">{n.error_detalle}</p>}</div></article>)}</div><Pagination page={page} setPage={setPage} hasMore={query.data.offset + query.data.items.length < query.data.total} pageSize={limit} total={query.data.total} /></>}</SectionCard>
  </div>;
}
