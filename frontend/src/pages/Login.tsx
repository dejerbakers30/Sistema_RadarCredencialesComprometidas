import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useLogin, extractErrorMessage } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeLanguageControls } from "@/components/common/ThemeLanguageControls";

export default function Login() {
  const { t } = useTranslation();
  const schema = z.object({
    email: z.string().trim().min(1, t("auth.emailRequired")).email(t("auth.emailInvalid")),
    password: z.string().min(1, t("auth.passwordRequired")).min(8, t("auth.passwordMin")),
  });
  type FormData = z.infer<typeof schema>;

  const { register, handleSubmit, formState } = useForm<FormData>({
    resolver: zodResolver(schema),
  });
  const login = useLogin();
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-50 px-4 py-8">
      <div className="absolute right-4 top-4">
        <ThemeLanguageControls />
      </div>
      <Card className="w-full max-w-md overflow-hidden rounded-2xl border-slate-200 shadow-xl shadow-slate-200/60 dark:shadow-none">
        <CardHeader className="border-b-0 bg-slate-950 px-7 py-8 text-white">
          <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-xl bg-primary font-bold text-white">RC</div>
          <CardTitle className="text-xl text-white">{t("app.fullName")}</CardTitle>
          <p className="mt-2 text-sm text-slate-300">{t("app.subtitle")}</p>
        </CardHeader>
        <CardContent className="px-7 py-7">
          <form
            onSubmit={handleSubmit((d) => login.mutate(d))}
            className="space-y-4"
            aria-label={t("auth.formLabel")}
          >
            <div>
              <label htmlFor="email" className="text-sm font-medium">{t("auth.email")}</label>
              <Input
                id="email"
                type="text"
                inputMode="email"
                autoComplete="username"
                aria-invalid={Boolean(formState.errors.email)}
                aria-describedby="email-error"
                {...register("email")}
              />
              {formState.errors.email && (
                <p id="email-error" role="alert" className="text-destructive text-xs mt-1">
                  {formState.errors.email.message}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="password" className="text-sm font-medium">{t("auth.password")}</label>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  className="pr-10"
                  aria-invalid={Boolean(formState.errors.password)}
                  aria-describedby="password-error"
                  {...register("password")}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t("auth.hidePassword", { defaultValue: "Ocultar clave" }) : t("auth.showPassword", { defaultValue: "Mostrar clave" })}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {formState.errors.password && (
                <p id="password-error" role="alert" className="text-destructive text-xs mt-1">
                  {formState.errors.password.message}
                </p>
              )}
            </div>
            {login.isError && (
              <p role="alert" className="text-destructive text-sm">
                {extractErrorMessage(login.error)}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={login.isPending}>
              {login.isPending ? t("auth.loggingIn") : t("auth.login")}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
