import { PieChart, Pie, Cell, Legend, Tooltip, ResponsiveContainer } from "recharts";
import { useTranslation } from "react-i18next";

const COLORS: Record<string, string> = {
  baja: "#10b981",
  media: "#f59e0b",
  alta: "#f97316",
  critica: "#dc2626",
};

export function SeverityDonut({ data }: { data: { severidad: string; total: number }[] }) {
  const { t } = useTranslation();
  const translated = data.map((d) => ({
    ...d,
    label: t(`severity.${d.severidad}`, { defaultValue: d.severidad }),
  }));
  return (
    <ResponsiveContainer width="100%" height={256}>
      <PieChart>
        <Pie data={translated} dataKey="total" nameKey="label" innerRadius={60} outerRadius={90}>
          {translated.map((d) => (
            <Cell key={d.severidad} fill={COLORS[d.severidad] ?? "#94a3b8"} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: "hsl(var(--background))",
            borderColor: "hsl(var(--border))",
            borderRadius: "0.5rem",
            color: "hsl(var(--foreground))",
          }}
          itemStyle={{ color: "hsl(var(--foreground))" }}
        />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
