import { useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { useAuthStore } from "@/stores/authStore";
import { useMfaVerify } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Navigate } from "react-router-dom";
import { ThemeLanguageControls } from "@/components/common/ThemeLanguageControls";

export default function MfaVerify() {
  const { t } = useTranslation();
  const pending = useAuthStore((s) => s.mfaPendingEmail);
  const [email, challengeToken] = (pending ?? "|").split("|", 2);
  const { register, handleSubmit } = useForm<{ code: string }>();
  const mfa = useMfaVerify();

  if (!email) return <Navigate to="/login" replace />;

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-muted/30 px-4">
      <div className="absolute right-4 top-4">
        <ThemeLanguageControls />
      </div>
      <Card className="w-full max-w-md">
        <CardHeader><CardTitle>{t("auth.mfaTitle")}</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit((d) => mfa.mutate({ email, code: d.code, challenge_token: challengeToken }))} className="space-y-4">
            <p className="text-sm text-muted-foreground">
              {t("auth.mfaPrompt")}
            </p>
            <Input
              inputMode="numeric"
              maxLength={6}
              pattern="\d{6}"
              autoFocus
              {...register("code")}
            />
            <Button type="submit" className="w-full" disabled={mfa.isPending}>{t("auth.verify")}</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
