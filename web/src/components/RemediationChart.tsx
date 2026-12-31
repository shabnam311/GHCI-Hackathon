import type { ProxyAxisGap } from "../types/audit";

interface RemediationChartProps {
  axes: ProxyAxisGap[];
  viewMode: "both" | "raw" | "proxy";
}

export function RemediationChart({ axes, viewMode }: RemediationChartProps) {
  const maxGap = Math.max(
    25,
    ...axes.flatMap((a) => [
      Math.abs(a.before_gap_points),
      Math.abs(a.after_gap_points),
      Math.abs(a.hidden_proxy_after_gap),
    ])
  );
  const xPos = (gap: number) => 195 + (Math.min(maxGap, Math.max(0, Math.abs(gap))) / maxGap) * 390;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox="0 0 640 220"
        width={640}
        role="img"
        aria-label="Preference gap before and after proxy. See the table below for exact numbers."
        className="w-full max-w-[640px] h-auto"
      >
        {[0, 5, 10, 15, 20, 25].map((tick) => (
          <g key={tick}>
            <line x1={xPos(tick)} x2={xPos(tick)} y1={18} y2={175} stroke="#CBD5E1" strokeWidth={1.5} />
            <text x={xPos(tick)} y={192} textAnchor="middle" fontSize={12} fill="#0F172A" fontWeight={700}>
              {tick}
            </text>
          </g>
        ))}

        {axes.map((ax, idx) => {
          const y = 42 + idx * 36;
          return (
            <g key={ax.axis_id}>
              <text x={6} y={y + 4} fontSize={12.5} fill="#0F172A" fontWeight={700}>
                {ax.axis_label}
              </text>
              {viewMode === "both" && (
                <line
                  x1={xPos(ax.after_gap_points)}
                  x2={xPos(ax.before_gap_points)}
                  y1={y}
                  y2={y}
                  stroke="#0F172A"
                  strokeWidth={2.5}
                />
              )}
              {(viewMode === "both" || viewMode === "raw") && (
                <circle
                  cx={xPos(ax.before_gap_points)}
                  cy={y}
                  r={7}
                  fill="#FF5A5F"
                  stroke="#0F172A"
                  strokeWidth={2}
                />
              )}
              {(viewMode === "both" || viewMode === "proxy") && (
                <>
                  <circle
                    cx={xPos(ax.after_gap_points)}
                    cy={y}
                    r={7}
                    fill="#38BDF8"
                    stroke="#0F172A"
                    strokeWidth={2}
                  />
                  <rect
                    x={xPos(ax.hidden_proxy_after_gap) - 6}
                    y={y + 9}
                    width={12}
                    height={12}
                    fill="#B9A7FF"
                    stroke="#0F172A"
                    strokeWidth={2}
                  />
                </>
              )}
            </g>
          );
        })}

        <text x={195} y={212} fontSize={11.5} fill="#0F172A" fontWeight={700}>
          Gap (pts): Red = before · Cyan = after proxy · Violet square = hidden clues
        </text>
      </svg>
    </div>
  );
}
