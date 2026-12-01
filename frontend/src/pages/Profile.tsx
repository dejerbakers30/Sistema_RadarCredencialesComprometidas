import { useState } from "react";
import { Eye, EyeOff, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/stores/authStore";
import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { extractErrorMessage } from "@/lib/api";
import { PageHeader, SectionCard } from "@/components/common/PageHeader";

interface EnrollResponse {
  secret: string;
  otpauth_url: string;
}

export default function Profile() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const toast = useToast();
  const [code, setCode] = useState("");
  const [showSecret, setShowSecret] = useState(false);

  const enroll = useMutation({
    mutationFn: async () => (await api.post<EnrollResponse>("/auth/mfa/enroll")).data,
  });

  const verify = useMutation({
    mutationFn: async (c: string) =>
      (await api.post("/auth/mfa/verify-enroll", { code: c })).data,
    onSuccess: () => toast.push({ title: t("profile.mfaActivatedToast"), tone: "success" }),
    onError: (e) => toast.push({ title: t("common.error"), description: extractErrorMessage(e), tone: "danger" }),
  });

  return (
    <div className="space-y-7">
      <PageHeader eyebrow={t("profile.eyebrow")} title={t("profile.title")} description={t("profile.description")} />
      <SectionCard title={t("profile.accountData")} description={t("profile.accountDesc")}>
        <div className="grid gap-5 text-sm sm:grid-cols-2">
          <div><div className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("profile.name")}</div><div className="mt-1 font-medium text-slate-800">{user?.nombre ?? "—"}</div></div>
          <div><div className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("profile.email")}</div><div className="mt-1 font-medium text-slate-800">{user?.email ?? "—"}</div></div>
          <div><div className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("profile.role")}</div><div className="mt-1 font-medium text-slate-800">{user?.rol ?? "—"}</div></div>
          <div><div className="text-xs font-medium uppercase tracking-wide text-slate-400">{t("profile.mfa")}</div><div className="mt-1 font-medium text-slate-800">{user?.mfa_enabled ? t("profile.enabled") : t("profile.disabled")}</div></div>
        </div>
      </SectionCard>

      {!user?.mfa_enabled && (
        <SectionCard title={t("profile.enableMfaTitle")} description={t("profile.enableMfaDesc")}>
          <div className="space-y-3">
            {!enroll.data ? (
              <Button onClick={() => enroll.mutate()} disabled={enroll.isPending}>
                {enroll.isPending ? t("profile.generating") : t("profile.generateSecret")}
              </Button>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  {t("profile.secretInstructions")}
                </p>
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
                  <code className="min-w-0 flex-1 break-all text-xs text-slate-700">{showSecret ? enroll.data.secret : "••••••••••••••••"}</code>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowSecret((value) => !value)} aria-label={showSecret ? t("profile.hideSecret") : t("profile.showSecret")}>
                    {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
                <Input
                  inputMode="numeric"
                  maxLength={6}
                  placeholder={t("profile.codePlaceholder")}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
                <Button onClick={() => verify.mutate(code)} disabled={code.length !== 6 || verify.isPending}>
                  <ShieldCheck className="h-4 w-4" />
                  {t("profile.verifyAndEnable")}
                </Button>
              </>
            )}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
