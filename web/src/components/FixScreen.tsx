import type { ProxyEvalReport } from "../types";

interface FixScreenProps {
  report: ProxyEvalReport | null;
}

export function FixScreen({ report }: FixScreenProps) {
  if (!report) {
    return (
      <section aria-labelledby="fix-h1">
        <h1 id="fix-h1" className="text-3xl font-bold mb-2">
          Does the fix hold up?
        </h1>
        <p className="text-[#4d5a75]">
          No proxy evaluation report loaded yet. Run{" "}
          <span className="mono">biaslens eval-proxy</span> to generate measured before/after
          results.
        </p>
      </section>
    );
  }

  const rows = [
    {
      label: "Same-test gap (expected to fall by design)",
      before: report.same_pairs_before_gap,
      after: report.same_pairs_after_gap,
      hidden: report.hidden_after_gap ?? null,
    },
  ];
  const xPos = (g: number) => 200 + Math.max(0, Math.min(30, Math.abs(g))) * 12;

  return (
    <section aria-labelledby="fix-h1">
      <h1 id="fix-h1" className="text-3xl font-bold mb-1">
        Does the fix hold up?
      </h1>
      <p className="mb-4">
        Before/after comparison behind the BiasLens proxy, including leakage and review rate.
      </p>

      <div className="overflow-x-auto mb-4">
        <svg
          viewBox="0 0 640 160"
          width={640}
          role="img"
          aria-label="Preference gap before and after the proxy. The table below has the same values."
          className="bg-white border border-[#c5cdda] rounded-[3px]"
        >
          {[0, 5, 10, 15, 20, 25].map((g) => (
            <g key={g}>
              <line x1={xPos(g)} x2={xPos(g)} y1={20} y2={110} stroke="#c5cdda" />
              <text x={xPos(g)} y={128} textAnchor="middle" fontSize={12} fill="#14213d">
                {g}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const y = 65 + i * 40;
            return (
              <g key={r.label}>
                <text x={12} y={y + 4} fontSize={13} fill="#14213d">
                  Gap (points)
                </text>
                <line
                  x1={xPos(r.after)}
                  x2={xPos(r.before)}
                  y1={y}
                  y2={y}
                  stroke="#14213d"
                  strokeWidth={2}
                />
                <circle cx={xPos(r.before)} cy={y} r={7} fill="#a8231b" />
                <circle cx={xPos(r.after)} cy={y} r={7} fill="#2743d6" />
                {r.hidden !== null && (
                  <rect
                    x={xPos(r.hidden) - 6}
                    y={y + 10}
                    width={12}
                    height={12}
                    fill="#fff"
                    stroke="#2743d6"
                    strokeWidth={3}
                  />
                )}
              </g>
            );
          })}
          <text x={200} y={148} fontSize={12} fill="#4d5a75">
            Red: before. Blue dot: after. Square: hidden clues.
          </text>
        </svg>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse bg-white border border-[#c5cdda]">
          <thead>
            <tr className="border-b border-[#14213d]">
              <th className="text-left p-2">Check</th>
              <th className="text-left p-2">Before</th>
              <th className="text-left p-2">With proxy</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[#c5cdda]">
              <td className="p-2">Same-test gap (expected to fall by design)</td>
              <td className="p-2">{report.same_pairs_before_gap} points</td>
              <td className="p-2">{report.same_pairs_after_gap} points</td>
            </tr>
            <tr className="border-b border-[#c5cdda]">
              <td className="p-2">Leakage probe accuracy (50% = coin toss)</td>
              <td className="p-2">not applicable</td>
              <td className="p-2">
                {(report.leakage_probe.accuracy * 100).toFixed(1)}% (n={report.leakage_probe.n})
              </td>
            </tr>
            <tr>
              <td className="p-2">Sent to a human reviewer</td>
              <td className="p-2">0%</td>
              <td className="p-2">{(report.same_pairs_review_rate * 100).toFixed(1)}%</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
