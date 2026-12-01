import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { useTranslation } from "react-i18next";

export function TopBreachesBar({ data }: { data: { breach: string; total: number }[] }) {
  const { t } = useTranslation();
  return (
    <ResponsiveContainer width="100%" height={256}>
      <BarChart data={data} layout="vertical" margin={{ left: 40 }}>
        <XAxis
          type="number"
          allowDecimals={false}
          fontSize={12}
          tick={{ fill: "hsl(var(--muted-foreground))" }}
          stroke="hsl(var(--border))"
        />
        <YAxis
          dataKey="breach"
          type="category"
          fontSize={12}
          width={120}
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
          formatter={(value) => [value, t("charts.total")]}
        />
        <Bar dataKey="total" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
