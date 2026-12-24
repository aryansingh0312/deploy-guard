
"use client";

import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    ResponsiveContainer,
    Legend,
} from "recharts";

import type { CIActivityPoint } from "@/types/dashboard";

interface CIActivityChartProps {
    data: CIActivityPoint[];
}

function formatDate(value: string) {
    return new Date(`${value}T00:00:00Z`).toLocaleDateString(
        "en-US",
        {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
        }
    );
}

export function CIActivityChart({
    data,
}: CIActivityChartProps) {
    const hasActivity = data.some(
        (day) => day.passed + day.failed + day.other > 0
    );

    return (
        <section className="rounded-xl border bg-card p-5 sm:p-6">
            <div className="mb-6">
                <h2 className="font-heading text-lg font-semibold">
                    CI activity
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                    Recorded outcomes by start date over seven days (UTC). If the start is unknown, we use the run creation date.
                </p>
            </div>

            {hasActivity && <div className="h-[300px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data}>
                        <CartesianGrid
                            stroke="var(--border)"
                            strokeDasharray="3 3"
                            vertical={false}
                        />

                        <XAxis
                            dataKey="date"
                            tickFormatter={formatDate}
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                        />

                        <YAxis
                            allowDecimals={false}
                            domain={[0, (max: number) => Math.max(1, max)]}
                            stroke="var(--muted-foreground)"
                            fontSize={12}
                            tickLine={false}
                            axisLine={false}
                        />

                        <Tooltip
                            labelFormatter={(label) =>
                                formatDate(String(label))
                            }
                            cursor={{
                                fill: "var(--muted)",
                                opacity: 0.3,
                            }}
                            contentStyle={{
                                background: "var(--popover)",
                                border: "1px solid var(--border)",
                                borderRadius: "10px",
                                color: "var(--popover-foreground)",
                            }}
                        />

                        <Legend />

                        <Bar
                            dataKey="passed"
                            name="Passed"
                            fill="#10b981"
                            radius={[4, 4, 0, 0]}
                        />

                        <Bar
                            dataKey="failed"
                            name="Failed"
                            fill="#f43f5e"
                            radius={[4, 4, 0, 0]}
                        />

                        <Bar
                            dataKey="other"
                            name="Other"
                            fill="#71717a"
                            radius={[4, 4, 0, 0]}
                        />
                    </BarChart>
                </ResponsiveContainer>
            </div>}

            {hasActivity && (
                <details className="mt-3 text-sm">
                    <summary className="cursor-pointer py-2 text-muted-foreground focus-visible:outline-ring">Daily counts</summary>
                    <table className="mt-2 w-full text-right text-xs tabular-nums sm:text-sm">
                        <caption className="sr-only">Daily recorded workflow outcomes in UTC</caption>
                        <thead>
                            <tr><th scope="col" className="text-left">Date</th><th scope="col">Passed</th><th scope="col">Failed</th><th scope="col">Other</th></tr>
                        </thead>
                        <tbody>
                            {data.map(day => (
                                <tr key={day.date} className="border-t">
                                    <th scope="row" className="py-1.5 text-left">{formatDate(day.date)}</th>
                                    <td>{day.passed}</td><td>{day.failed}</td><td>{day.other}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </details>
            )}
            {!hasActivity && (
                <p className="mt-3 text-center text-xs text-muted-foreground">
                    No completed attempts with a recorded outcome in this seven-day window.
                </p>
            )}
        </section>
    );
}
