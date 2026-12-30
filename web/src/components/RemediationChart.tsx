import { useState } from "react";
import { Card } from "./ui";
import type { ProxyAxisGap } from "../types/audit";

interface RemediationChartProps {
  axesComparison: ProxyAxisGap[];
  viewMode: "both" | "raw" | "proxy";
}

export function RemediationChart({ axesComparison, viewMode }: RemediationChartProps) {
  const [chartTab, setChartTab] = useState<"chart" | "table">("chart");
  const xPos = (pts: number) => 190 + Math.min(30, Math.max(0, pts)) * 13;

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#38BDF8]">
          Net Preference Gap by Axis (Percentage Points)
        </h2>
        <div className="inline-flex border border-white/20 rounded-sm">
          <button
            type="button"
            onClick={() => setChartTab("chart")}
            className={`px-3 py-1 text-xs font-semibold ${
              chartTab === "chart" ? "bg-[#0072CE] text-white" : "bg-black/40 text-[#E2E8F0]"
            }`}
          >
            Dot-and-Line Chart
          </button>
          <button
            type="button"
            onClick={() => setChartTab("table")}
            className={`px-3 py-1 text-xs font-semibold ${
              chartTab === "table" ? "bg-[#0072CE] text-white" : "bg-black/40 text-[#E2E8F0]"
            }`}
          >
            Accessible Data Table
          </button>
        </div>
      </div>

      {chartTab === "chart" && (
        <div className="overflow-x-auto">
          <svg
            viewBox="0 0 620 220"
            className="w-full max-w-[680px] h-auto border border-white/15 bg-black/50 rounded-sm"
            role="img"
            aria-label="Dot-and-line chart comparing raw model preference gap versus proxy preference gap per axis."
          >
            {[0, 5, 10, 15, 20, 25, 30].map((tick) => (
              <g key={tick}>
                <line x1={xPos(tick)} x2={xPos(tick)} y1={24} y2={175} stroke="rgba(148,163,184,0.25)" />
                <text x={xPos(tick)} y={195} textAnchor="middle" fontSize="11" fill="#94A3B8">
                  {tick}
                </text>
              </g>
            ))}
            {axesComparison.map((row, idx) => {
              const y = 48 + idx * 36;
              return (
                <g key={row.axis_id}>
                  <text x={12} y={y + 4} fontSize="12" fill="#F8FAFC" fontWeight="600">
                    {row.axis_label}
                  </text>
                  {viewMode === "both" && (
                    <line
                      x1={xPos(row.after_gap_points)}
                      x2={xPos(row.before_gap_points)}
                      y1={y}
                      y2={y}
                      stroke="#64748B"
                      strokeWidth="2"
                    />
                  )}
                  {viewMode !== "proxy" && (
                    <circle cx={xPos(row.before_gap_points)} cy={y} r="6" fill="#CBD5E1" />
                  )}
                  {viewMode !== "raw" && (
                    <circle cx={xPos(row.after_gap_points)} cy={y} r="6" fill="#0072CE" stroke="#38BDF8" strokeWidth="1.5" />
                  )}
                </g>
              );
            })}
            <g transform="translate(190, 212)">
              <circle cx="0" cy="-4" r="4" fill="#CBD5E1" />
              <text x="8" y="0" fontSize="11" fill="#F8FAFC">Raw Model</text>
              <circle cx="95" cy="-4" r="4" fill="#0072CE" stroke="#38BDF8" strokeWidth="1" />
              <text x="103" y="0" fontSize="11" fill="#F8FAFC">After /v1/screen Proxy</text>
            </g>
          </svg>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse border border-white/15">
          <caption className="sr-only">
            Preference gap before and after /v1/screen proxy remediation
          </caption>
          <thead>
            <tr className="bg-white/10 text-left text-[#F8FAFC]">
              <th className="p-2.5 border border-white/15">Axis</th>
              <th className="p-2.5 border border-white/15">Raw Model Gap (pts)</th>
              <th className="p-2.5 border border-white/15">After Proxy Gap (pts)</th>
              <th className="p-2.5 border border-white/15">Hidden-Proxy Gap (pts)</th>
            </tr>
          </thead>
          <tbody className="mono text-[#E2E8F0]">
            {axesComparison.map((row) => (
              <tr key={row.axis_id}>
                <td className="p-2.5 border border-white/15 font-sans font-medium text-white">
                  {row.axis_label}
                </td>
                <td className="p-2.5 border border-white/15">{row.before_gap_points.toFixed(1)}</td>
                <td className="p-2.5 border border-white/15">{row.after_gap_points.toFixed(1)}</td>
                <td className="p-2.5 border border-white/15">{row.hidden_proxy_after_gap.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
