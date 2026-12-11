
"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ciActivity } from "@/data/mock-overview";

export function CIActivityChart() {
  return (
    <section className="min-w-0 rounded-xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">
            CI activity
          </h2>

          <p className="mt-1 text-xs text-muted-foreground">
            Example pipeline activity over seven days
          </p>
        </div>

        <div className="flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-success" />
            Passed
          </span>

          <span className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-danger" />
            Failed
          </span>
        </div>
      </div>

      <div className="mt-8 h-64 w-full">
        <ResponsiveContainer
          width="100%"
          height="100%"
        >
          <BarChart data={ciActivity}>
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="4 4"
            />

            <XAxis
              dataKey="date"
              axisLine={false}
              tickLine={false}
              tick={{
                fill: "var(--muted-foreground)",
                fontSize: 11,
              }}
            />

            <YAxis
              width={30}
              allowDecimals={false}
              axisLine={false}
              tickLine={false}
              tick={{
                fill: "var(--muted-foreground)",
                fontSize: 11,
              }}
            />

            <Tooltip
              cursor={{
                fill: "var(--muted)",
                opacity: 0.3,
              }}
              contentStyle={{
                background: "var(--card)",
                border: "1px solid var(--border)",
                borderRadius: "10px",
                color: "var(--foreground)",
              }}
              itemStyle={{
                color: "var(--foreground)",
              }}
            />

            <Bar
              dataKey="passed"
              name="Passed"
              fill="var(--success)"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />

            <Bar
              dataKey="failed"
              name="Failed"
              fill="var(--danger)"
              radius={[4, 4, 0, 0]}
              maxBarSize={24}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
