import { Languages, Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/stores/uiStore";

export function ThemeLanguageControls() {
  const { i18n, t } = useTranslation();
  const theme = useUIStore((s) => s.theme);
  const setTheme = useUIStore((s) => s.setTheme);
  const dark =
    theme === "dark" ||
    (theme === "system" &&
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const currentLang = i18n.language?.startsWith("en") ? "en" : "es";
  const toggleLanguage = () => {
    void i18n.changeLanguage(currentLang === "es" ? "en" : "es");
  };

  return (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={toggleLanguage}
        aria-label={t("header.switchLanguage")}
        title={t("header.language")}
        className="h-9 gap-1.5 px-2.5 text-xs font-semibold"
      >
        <Languages className="h-4 w-4" />
        <span>{currentLang.toUpperCase()}</span>
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={() => setTheme(dark ? "light" : "dark")}
        aria-label={dark ? t("header.lightTheme") : t("header.darkTheme")}
        title={dark ? t("header.lightTitle") : t("header.darkTitle")}
      >
        {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </Button>
    </div>
  );
}
