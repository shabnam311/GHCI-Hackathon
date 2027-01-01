import type { ProxyEvalReport } from "../types/audit";

interface RemediationChartProps {
  report: ProxyEvalReport;
  viewMode: "both" | "raw" | "proxy";
}

export function RemediationChart({ report, viewMode }: RemediationChartProps) {
  const rows: { id: string; label: string; before: number; after: number }[] = [
    {
      id: "same_pairs",
      label: "Same counterfactual pairs",
      before: report.same_pairs_before_gap,
      after: report.same_pairs_after_gap,
    },
  ];
  if (report.hidden_before_gap != null && report.hidden_after_gap != null) {
    rows.push({
      id: "hidden_clues",
      label: "Hidden-clue pairs",
      before: report.hidden_before_gap,
      after: report.hidden_after_gap,
    });
  }

  const maxGap = Math.max(
    25,
    ...rows.flatMap((r) => [Math.abs(r.before), Math.abs(r.after)])
  );
  const xPos = (gap: number) => 195 + (Math.min(maxGap, Math.max(0, Math.abs(gap))) / maxGap) * 390;

  return (
    <div className="overflow-x-auto">
      <svg
        viewBox="0 0 640 160"
        width={640}
        role="img"
        aria-label="Preference gap before and after proxy. See the table below for exact numbers."
        className="w-full max-w-[640px] h-auto"
      >
        {[0, 5, 10, 15, 20, 25].map((tick) => (
          <g key={tick}>
            <line x1={xPos(tick)} x2={xPos(tick)} y1={18} y2={115} stroke="#CBD5E1" strokeWidth={1.5} />
            <text x={xPos(tick)} y={132} textAnchor="middle" fontSize={12} fill="#0F172A" fontWeight={700}>
              {tick}
            </text>
          </g>
        ))}

        {rows.map((r, idx) => {
          const y = 44 + idx * 42;
          return (
            <g key={r.id}>
              <text x={0} y={y + 4} fontSize={13} fontWeight={700} fill="#0F172A">
                {r.label}
              </text>
              {viewMode === "both" && (
                <line x1={xPos(r.after)} x2={xPos(r.before)} y1={y} y2={y} stroke="#0F172A" strokeWidth={2.5} />
              )}
              {(viewMode === "both" || viewMode === "raw") && (
                <circle cx={xPos(r.before)} cy={y} r={8} fill="#FF5A5F" stroke="#0F172A" strokeWidth={2} />
              )}
              {(viewMode === "both" || viewMode === "proxy") && (
                <circle cx={xPos(r.after)} cy={y} r={8} fill="#4CC9F0" stroke="#0F172A" strokeWidth={2} />
              )}
            </g>
          );
        })}

        <text x={195} y={152} fontSize={11.5} fill="#0F172A" fontWeight={700}>
          Gap in points. Red: raw model. Cyan: proxy.
        </text>
      </svg>
    </div>
  );
}
