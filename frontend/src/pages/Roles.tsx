import { ShieldCheck, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useRoles } from "@/hooks/useRoles";
import { EmptyState, ErrorState, LoadingState, PageHeader, SectionCard } from "@/components/common/PageHeader";

export default function Roles() {
  const { t } = useTranslation();
  const { data: roles, isLoading, isError } = useRoles();
  return <div className="space-y-7"><PageHeader eyebrow={t("roles.eyebrow")} title={t("roles.title")} description={t("roles.description")} />{isLoading && <LoadingState label={t("roles.loading")} />}{isError && <ErrorState message={t("roles.loadError")} />} {!isLoading && !isError && !roles?.length && <EmptyState icon={ShieldCheck} title={t("roles.emptyTitle")} description={t("roles.emptyDesc")} />}<div className="grid gap-5 lg:grid-cols-2">{roles?.map((role) => <SectionCard key={role.nombre} title={role.nombre.replace("_", " ")} description={role.descripcion ?? t("roles.defaultDesc")} action={<span className="inline-flex items-center gap-1 text-xs text-slate-500"><Users className="h-3.5 w-3.5" />{t("roles.usersCount", { count: role.usuarios.length })}</span>}><div className="flex flex-wrap gap-2">{role.permisos.map((permission) => <span key={`${permission.modulo}:${permission.accion}`} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">{permission.modulo} · {permission.accion}</span>)}</div></SectionCard>)}</div></div>;
}
