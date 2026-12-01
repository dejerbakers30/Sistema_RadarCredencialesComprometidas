import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { format, parseISO } from "date-fns";
import { useTranslation } from "react-i18next";

export function TrendLine({ data }: { data: { fecha: string; total: number }[] }) {
  const { t } = useTranslation();
  return (
    <ResponsiveContainer width="100%" height={256}>
      <LineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis
          dataKey="fecha"
          tickFormatter={(v) => format(parseISO(v), "dd/MM")}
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
          labelFormatter={(v) => format(parseISO(v as string), "dd/MM/yyyy")}
          formatter={(value) => [value, t("charts.leaks")]}
        />
        <Line type="monotone" dataKey="total" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
