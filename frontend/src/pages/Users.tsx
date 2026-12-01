import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useUsers, useCreateUser, useUpdateUser } from "@/hooks/useUsers";
import { DataTable } from "@/components/common/DataTable";
import { FilterBar } from "@/components/common/FilterBar";
import { PageHeader, SectionCard } from "@/components/common/PageHeader";
import { StatusIndicator } from "@/components/common/StatusIndicator";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useCan } from "@/hooks/useCan";

export default function Users() {
  const { t } = useTranslation();
  const { data, isLoading, isError } = useUsers();
  const create = useCreateUser(); const update = useUpdateUser(); const canWrite = useCan("write", "users");
  const [open, setOpen] = useState(false); const [search, setSearch] = useState(""); const [role, setRole] = useState("");
  const [form, setForm] = useState({ email: "", nombre: "", rol: "end_user", password: "" });
  const rows = useMemo(() => (data ?? []).filter((user) => (!role || user.rol === role) && (!search || `${user.email} ${user.nombre}`.toLowerCase().includes(search.toLowerCase()))), [data, role, search]);
  const reset = () => { setForm({ email: "", nombre: "", rol: "end_user", password: "" }); setOpen(false); };
  return <div className="space-y-7"><PageHeader eyebrow={t("users.eyebrow")} title={t("users.title")} description={t("users.description")} actions={canWrite && <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button><UserPlus className="h-4 w-4" />{t("users.newUser")}</Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>{t("users.createUser")}</DialogTitle></DialogHeader><div className="space-y-4"><Input aria-label={t("profile.email")} placeholder={t("users.emailPlaceholder")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /><Input aria-label={t("users.name")} placeholder={t("users.namePlaceholder")} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} /><Select aria-label={t("users.role")} value={form.rol} onValueChange={(v) => setForm({ ...form, rol: v })}><option value="admin">{t("users.roles.admin")}</option><option value="soc_analyst">{t("users.roles.soc_analyst")}</option><option value="auditor">{t("users.roles.auditor")}</option><option value="end_user">{t("users.roles.end_user")}</option></Select><Input aria-label={t("users.password")} type="password" placeholder={t("users.passwordPlaceholder")} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /><Button className="w-full" onClick={() => create.mutate(form, { onSuccess: reset })} disabled={!form.email || !form.nombre || create.isPending}>{create.isPending ? t("users.creating") : t("users.createUser")}</Button></div></DialogContent></Dialog>} /><FilterBar search={search} onSearch={setSearch} onClear={() => { setSearch(""); setRole(""); }}><Select aria-label={t("users.filterRole")} value={role} onValueChange={setRole}><option value="">{t("users.allRoles")}</option><option value="admin">{t("users.roles.admin")}</option><option value="soc_analyst">{t("users.roles.soc_analyst")}</option><option value="auditor">{t("users.roles.auditor")}</option><option value="end_user">{t("users.roles.end_user")}</option></Select></FilterBar><SectionCard title={t("users.directory")} description={t("users.visibleCount", { count: rows.length })}>{isError ? <div role="alert" className="text-sm text-rose-700">{t("users.loadError")}</div> : <DataTable loading={isLoading} rows={rows} emptyText={t("users.empty")} columns={[{ key: "email", header: t("profile.email"), render: (r) => <span className="font-medium text-slate-800">{r.email}</span> }, { key: "nombre", header: t("users.name") }, { key: "rol", header: t("users.role"), render: (r) => <span className="capitalize">{t(`users.roles.${r.rol}`, { defaultValue: r.rol?.replace("_", " ") })}</span> }, { key: "activo", header: t("leaks.colState"), render: (r) => <StatusIndicator value={r.activo ? "exitoso" : "fallido"} /> }, { key: "mfa_enabled", header: "MFA", render: (r) => r.mfa_enabled ? <span className="text-emerald-700">{t("users.mfaEnabled")}</span> : <span className="text-slate-500">{t("users.mfaNotConfigured")}</span> }, { key: "acciones", header: t("common.actions"), render: (r) => canWrite && <Button variant="outline" size="sm" onClick={() => update.mutate({ id: r.id, data: { activo: !r.activo } })}>{r.activo ? t("users.deactivate") : t("users.activate")}</Button> }]} />}</SectionCard></div>;
}
