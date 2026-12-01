import { CheckCircle2, Clock3, CircleAlert, RotateCcw, XCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

const statuses: Record<string, { className: string; icon: React.ElementType }> = {
  exitoso: { className: "bg-emerald-50 text-emerald-700 ring-emerald-200", icon: CheckCircle2 },
  pendiente: { className: "bg-amber-50 text-amber-700 ring-amber-200", icon: Clock3 },
  reintento: { className: "bg-sky-50 text-sky-700 ring-sky-200", icon: RotateCcw },
  fallido: { className: "bg-rose-50 text-rose-700 ring-rose-200", icon: XCircle },
  nuevo: { className: "bg-sky-50 text-sky-700 ring-sky-200", icon: CircleAlert },
  contenido: { className: "bg-emerald-50 text-emerald-700 ring-emerald-200", icon: CheckCircle2 },
  ok: { className: "bg-emerald-50 text-emerald-700 ring-emerald-200", icon: CheckCircle2 },
  denied: { className: "bg-rose-50 text-rose-700 ring-rose-200", icon: XCircle },
  error: { className: "bg-rose-50 text-rose-700 ring-rose-200", icon: XCircle },
};

export function StatusIndicator({ value }: { value: string }) {
  const { t } = useTranslation();
  const status = statuses[value];
  const Icon = status?.icon ?? Clock3;
  const label = status ? t(`status.${value}`, { defaultValue: value }) : value;
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold capitalize ring-1 ring-inset", status?.className ?? "bg-slate-50 text-slate-600 ring-slate-200")}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label}</span>;
}
