import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface AuditEntry {
  id: number;
  ts: string;
  tz: string;
  usuario_email: string | null;
  modulo: string;
  accion: string;
  entidad: string | null;
  entidad_id: string | null;
  resultado: string;
  ip_origen?: string | null;
  user_agent?: string | null;
  detalle: Record<string, unknown> | null;
  hash_anterior?: string | null;
  hash_actual: string;
}

export interface ChainStatus {
  total: number;
  broken: number[];
  ok: boolean;
}

export interface AuditQueryParams {
  modulo?: string;
  usuario?: string;
  accion?: string;
  resultado?: string;
  q?: string;
  desde?: string;
  hasta?: string;
  limit?: number;
  offset?: number;
}

export function useAudit(params: AuditQueryParams) {
  return useQuery({
    queryKey: ["audit", params],
    queryFn: async () => (await api.get<AuditEntry[]>("/audit", { params })).data,
  });
}

export function useVerifyChain() {
  return useQuery({
    queryKey: ["audit", "verify"],
    queryFn: async () => (await api.get<ChainStatus>("/audit/verify")).data,
  });
}

export async function exportAuditCsv(params: AuditQueryParams): Promise<void> {
  const { data } = await api.get("/audit/export", {
    params,
    responseType: "blob",
  });
  const url = URL.createObjectURL(new Blob([data], { type: "text/csv;charset=utf-8;" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `audit_log_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
