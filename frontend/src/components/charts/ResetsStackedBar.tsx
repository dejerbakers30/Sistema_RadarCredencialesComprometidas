import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { useTranslation } from "react-i18next";

export function ResetsStackedBar({ data }: { data: { resultado: string; total: number }[] }) {
  const { t } = useTranslation();
  const translated = data.map((d) => ({
    ...d,
    label: t(`status.${d.resultado}`, { defaultValue: d.resultado }),
  }));
  return (
    <ResponsiveContainer width="100%" height={256}>
      <BarChart data={translated}>
        <XAxis
          dataKey="label"
          fontSize={12}
          tick={{ fill: "hsl(var(--muted-foreground))" }}
          stroke="hsl(var(--border))"
        />
        <YAxis
          fontSize={12}
          allowDecimals={false}
          tick={{ fill: "hsl(var(--muted-foreground))" }}
          stroke="hsl(var(--border))"
        />
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--background))",
            borderColor: "hsl(var(--border))",
            borderRadius: "0.5rem",
            color: "hsl(var(--foreground))",
          }}
          formatter={(value) => [value, t("charts.resets")]}
        />
        <Legend />
        <Bar dataKey="total" name={t("charts.resets")} fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
