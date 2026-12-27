"use client";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
type Props = {
  series: {
    day: string;
    tickets: number;
    conversations: number;
  }[];
  categories: {
    name: string;
    value: number;
  }[];
  resolution: {
    name: string;
    value: number;
  }[];
};
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const short = (d: string) => {
  const [, m, dd] = d.split("-");
  return `${Number(dd)} ${MONTHS[Number(m) - 1]}`;
};
const tip = {
  contentStyle: {
    background: "var(--card)",
    border: "1px solid var(--border)",
    borderRadius: 8,
    color: "var(--foreground)",
    fontSize: 13,
  },
  labelStyle: { color: "var(--foreground)" },
};
const tick = { fill: "#94a3b8", fontSize: 12 };
function Empty() {
  return <p className="grid h-full place-items-center text-sm text-muted-foreground">No data in this range.</p>;
}
export function AnalyticsCharts({ series, categories, resolution }: Props) {
  const hasResolution = resolution.some((r) => r.value > 0);
  const hasCategories = categories.some((c) => c.value > 0);
  const colors = ["#6366f1", "#22d3ee"];
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="lg:col-span-2">
        <h3 className="mb-3 font-semibold">Conversations and tickets per day</h3>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={series} margin={{ top: 5, right: 16, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" />
              <XAxis dataKey="day" tickFormatter={short} tick={tick} />
              <YAxis allowDecimals={false} tick={tick} />
              <Tooltip {...tip} labelFormatter={(l) => short(String(l))} />
              <Legend />
              <Line
                type="monotone"
                dataKey="conversations"
                name="Conversations"
                stroke="#6366f1"
                strokeWidth={2}
                dot={false}
              />
              <Line type="monotone" dataKey="tickets" name="Tickets" stroke="#22d3ee" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-semibold">Tickets by category</h3>
        <div className="h-64">
          {hasCategories ? (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categories} margin={{ top: 5, right: 16, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b855" />
                <XAxis dataKey="name" tick={tick} interval={0} angle={-20} textAnchor="end" height={50} />
                <YAxis allowDecimals={false} tick={tick} />
                <Tooltip {...tip} />
                <Bar dataKey="value" name="Tickets" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <Empty />
          )}
        </div>
      </div>

      <div>
        <h3 className="mb-3 font-semibold">AI vs human resolution</h3>
        <div className="h-64">
          {hasResolution ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={resolution}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={90}
                  paddingAngle={3}
                >
                  {resolution.map((_, i) => (
                    <Cell key={i} fill={colors[i % colors.length]} />
                  ))}
                </Pie>
                <Tooltip {...tip} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <Empty />
          )}
        </div>
      </div>
    </div>
  );
}
