import { useState } from "react";
import { CheckCircle2, Download, Eye, ShieldCheck, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { AuditEntry, exportAuditCsv, useAudit, useVerifyChain } from "@/hooks/useAudit";
import { DataTable } from "@/components/common/DataTable";
import { FilterBar } from "@/components/common/FilterBar";
import { PageHeader, SectionCard } from "@/components/common/PageHeader";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { formatDateTime } from "@/lib/format";

export default function AuditLog() {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [usuario, setUsuario] = useState("");
  const [modulo, setModulo] = useState("");
  const [accion, setAccion] = useState("");
  const [resultado, setResultado] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [page, setPage] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const [selected, setSelected] = useState<AuditEntry | null>(null);
  const limit = 25;

  const queryParams = {
    q: search || undefined,
    usuario: usuario || undefined,
    modulo: modulo || undefined,
    accion: accion || undefined,
    resultado: resultado || undefined,
    desde: desde ? `${desde}T00:00:00Z` : undefined,
    hasta: hasta ? `${hasta}T23:59:59Z` : undefined,
    limit,
    offset: page * limit,
  };

  const { data, isLoading, isError } = useAudit(queryParams);
  const chain = useVerifyChain();

  const clearFilters = () => {
    setSearch("");
    setUsuario("");
    setModulo("");
    setAccion("");
    setResultado("");
    setDesde("");
    setHasta("");
    setPage(0);
  };

  const handleExport = async () => {
    setExporting(true);
    setExportNotice(null);
    try {
      await exportAuditCsv({
        q: search || undefined,
        usuario: usuario || undefined,
        modulo: modulo || undefined,
        accion: accion || undefined,
        resultado: resultado || undefined,
        desde: desde ? `${desde}T00:00:00Z` : undefined,
        hasta: hasta ? `${hasta}T23:59:59Z` : undefined,
      });
      setExportNotice({ ok: true, msg: t("audit.exportSuccess") });
    } catch {
      setExportNotice({ ok: false, msg: t("audit.exportError") });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow={t("audit.eyebrow")}
        title={t("audit.title")}
        description={t("audit.description")}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleExport} disabled={exporting}>
              <Download className="h-4 w-4" />
              {t("common.exportCsv")}
            </Button>
            <Button variant="outline" onClick={() => chain.refetch()} disabled={chain.isFetching}>
              <ShieldCheck className="h-4 w-4" />
              {chain.isFetching ? t("audit.verifying") : t("audit.verifyIntegrity")}
            </Button>
          </div>
        }
      />

      <div
        className={`flex items-center gap-3 rounded-xl border px-5 py-4 ${
          chain.data?.ok
            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
            : "border-rose-200 bg-rose-50 text-rose-800"
        }`}
        role="status"
      >
        {chain.data?.ok ? <CheckCircle2 className="h-5 w-5" /> : <XCircle className="h-5 w-5" />}
        <div>
          <p className="font-semibold">
            {chain.data
              ? chain.data.ok
                ? t("audit.chainValid")
                : t("audit.chainBroken")
              : t("audit.chainPending")}
          </p>
          {chain.data && (
            <p className="text-xs opacity-80">
              {t("audit.chainReviewed", { total: chain.data.total })}
              {!chain.data.ok && ` · ${t("audit.chainIncidents", { count: chain.data.broken.length })}`}
            </p>
          )}
        </div>
      </div>

      <FilterBar
        search={search}
        onSearch={(v) => {
          setSearch(v);
          setPage(0);
        }}
        placeholder={t("audit.searchPlaceholder")}
        onClear={clearFilters}
      >
        <Input
          aria-label={t("audit.filterUser")}
          placeholder={t("audit.filterUser")}
          value={usuario}
          onChange={(e) => {
            setUsuario(e.target.value);
            setPage(0);
          }}
          className="w-40"
        />
        <Input
          aria-label={t("audit.filterModule")}
          placeholder={t("audit.filterModule")}
          value={modulo}
          onChange={(e) => {
            setModulo(e.target.value);
            setPage(0);
          }}
          className="w-36"
        />
        <Input
          aria-label={t("audit.filterAction")}
          placeholder={t("audit.filterAction")}
          value={accion}
          onChange={(e) => {
            setAccion(e.target.value);
            setPage(0);
          }}
          className="w-36"
        />
        <Select
          aria-label={t("audit.filterStatus")}
          value={resultado}
          onValueChange={(v) => {
            setResultado(v);
            setPage(0);
          }}
          className="w-36"
        >
          <option value="">{t("audit.allStatuses")}</option>
          <option value="ok">{t("status.ok")}</option>
          <option value="denied">{t("status.denied")}</option>
          <option value="error">{t("status.error")}</option>
        </Select>
        <Input
          aria-label={t("audit.dateFrom")}
          type="date"
          value={desde}
          onChange={(e) => {
            setDesde(e.target.value);
            setPage(0);
          }}
          className="w-36"
        />
        <Input
          aria-label={t("audit.dateTo")}
          type="date"
          value={hasta}
          onChange={(e) => {
            setHasta(e.target.value);
            setPage(0);
          }}
          className="w-36"
        />
      </FilterBar>

      <SectionCard
        title={t("audit.eventsTitle")}
        description={t("audit.eventsCount", {
          count: data?.length ?? 0,
          total: chain.data?.total ?? data?.length ?? 0,
        })}
      >
        {exportNotice && (
          <div
            role={exportNotice.ok ? "status" : "alert"}
            className={`mb-4 rounded-lg border px-3 py-2 text-xs ${
              exportNotice.ok
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            {exportNotice.msg}
          </div>
        )}
        {isError ? (
          <div role="alert" className="text-sm text-rose-700">
            {t("audit.loadError")}
          </div>
        ) : (
          <DataTable
            loading={isLoading}
            rows={data ?? []}
            emptyText={t("audit.empty")}
            columns={[
              { key: "ts", header: t("audit.colDate"), render: (r) => formatDateTime(r.ts) },
              {
                key: "usuario_email",
                header: t("audit.colUser"),
                render: (r) => r.usuario_email ?? t("common.system"),
              },
              { key: "modulo", header: t("audit.colModule") },
              { key: "accion", header: t("audit.colAction") },
              {
                key: "resultado",
                header: t("audit.colResult"),
                render: (r) => <StatusIndicator value={r.resultado === "ok" ? "exitoso" : "fallido"} />,
              },
              { key: "entidad", header: t("audit.colEntity"), render: (r) => r.entidad ?? "—" },
              {
                key: "hash_actual",
                header: t("audit.colHash"),
                render: (r) => (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
                    onClick={() => setSelected(r)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{r.hash_actual.slice(0, 12)}…</span>
                  </button>
                ),
              },
            ]}
            pagination={{
              page,
              setPage,
              pageSize: limit,
              hasMore: (data?.length ?? 0) === limit,
            }}
          />
        )}
      </SectionCard>

      <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("audit.detailTitle")}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-muted-foreground">{t("audit.eventId")}:</span>{" "}
                  <span>#{selected.id}</span>
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">{t("audit.colDate")}:</span>{" "}
                  <span>{formatDateTime(selected.ts)}</span>
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">{t("audit.colUser")}:</span>{" "}
                  <span>{selected.usuario_email ?? t("common.system")}</span>
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">{t("audit.colModule")} / {t("audit.colAction")}:</span>{" "}
                  <span>{selected.modulo} · {selected.accion}</span>
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">{t("audit.colEntity")}:</span>{" "}
                  <span>{selected.entidad ?? "—"} {selected.entidad_id ? `(${selected.entidad_id})` : ""}</span>
                </div>
                <div>
                  <span className="font-semibold text-muted-foreground">{t("audit.colIp")}:</span>{" "}
                  <span>{selected.ip_origen ?? "—"}</span>
                </div>
              </div>
              {selected.user_agent && (
                <div>
                  <div className="mb-1 font-semibold text-muted-foreground">{t("audit.userAgent")}</div>
                  <div className="break-all rounded bg-muted p-2 font-mono text-[11px]">{selected.user_agent}</div>
                </div>
              )}
              {selected.detalle && (
                <div>
                  <div className="mb-1 font-semibold text-muted-foreground">{t("audit.descriptionLabel")}</div>
                  <pre className="max-h-40 overflow-auto rounded bg-muted p-2.5 font-mono text-[11px]">
                    {JSON.stringify(selected.detalle, null, 2)}
                  </pre>
                </div>
              )}
              {selected.hash_anterior && (
                <div>
                  <div className="mb-1 font-semibold text-muted-foreground">{t("audit.previousHash")}</div>
                  <code className="block break-all rounded bg-muted p-2 text-[11px]">{selected.hash_anterior}</code>
                </div>
              )}
              <div>
                <div className="mb-1 font-semibold text-muted-foreground">{t("audit.currentHash")}</div>
                <code className="block break-all rounded bg-muted p-2 text-[11px]">{selected.hash_actual}</code>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
