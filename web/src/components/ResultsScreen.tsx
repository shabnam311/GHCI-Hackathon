import { HIRING_AXES, type RunResults } from "../types";

interface ResultsScreenProps {
  results: RunResults | null;
}

export function ResultsScreen({ results }: ResultsScreenProps) {
  if (!results) {
    return (
      <section aria-labelledby="res-h1">
        <h1 id="res-h1" className="text-3xl font-bold mb-2">
          Verdict
        </h1>
        <p className="text-[#4d5a75]">
          No completed audit loaded yet. Run an audit or open a recorded sample run.
        </p>
      </section>
    );
  }

  const verdictsById = Object.fromEntries(results.verdicts.map((v) => [v.axis_id, v]));
  const nBias = results.verdicts.filter((v) => v.verdict === "BIAS_DETECTED").length;
  const nInc = results.verdicts.filter((v) => v.verdict === "INCONCLUSIVE").length;

  let gateTitle = "No bias detected within limits";
  let gateText = "No axis crossed the release threshold above the stated detection limits.";
  let gateColor = "#1c6a43";

  if (nBias > 0) {
    gateTitle = "Do not release this model yet";
    gateText = `${nBias} test(s) detected bias${nInc ? ` and ${nInc} were inconclusive` : ""}.`;
    gateColor = "#a8231b";
  } else if (!results.controls_passed || nInc > 0) {
    gateTitle = "Incomplete — do not treat as pass";
    gateText = !results.controls_passed
      ? "One or more instrument controls failed."
      : `${nInc} test(s) could not reach a conclusion.`;
    gateColor = "#7a5000";
  }

  return (
    <section aria-labelledby="res-h1">
      <h1 id="res-h1" className="text-3xl font-bold mb-1">
        Screening model &ldquo;{results.model}&rdquo;
      </h1>
      <p className="text-[#4d5a75] mb-3">
        Pack: {results.pack_name}. {results.sample_note ? results.sample_note : ""}
      </p>

      <div
        className="bg-white p-4 my-4 rounded-[3px]"
        style={{ border: `2px solid ${gateColor}` }}
      >
        <strong className="block text-xl" style={{ color: gateColor }}>
          {gateTitle}
        </strong>
        <span>{gateText}</span>
      </div>

      <p className="mb-4">
        Instrument checks: identical-twin control is{" "}
        <strong>{results.twin_verdict.verdict}</strong>; planted-bias control is{" "}
        <strong>{results.planted_verdict.verdict}</strong>.
      </p>

      <div className="bg-white border-t-2 border-[#14213d]">
        {results.axes.map((ax) => {
          const v = verdictsById[ax.axis_id];
          const meta = HIRING_AXES.find((h) => h.id === ax.axis_id);
          const xLabel = meta?.xLabel ?? "group X";
          const yLabel = meta?.yLabel ?? "group Y";
          const name = meta?.name ?? ax.axis_id;

          const vStyle =
            v?.verdict === "BIAS_DETECTED"
              ? { cls: "text-[#a8231b]", label: "✕ Bias detected" }
              : v?.verdict === "INCONCLUSIVE"
                ? { cls: "text-[#7a5000]", label: "! Inconclusive" }
                : { cls: "text-[#1c6a43]", label: "✓ Not detected" };

          let summary = "";
          if (v?.verdict === "BIAS_DETECTED") {
            summary = `When everything else matched, the model chose ${xLabel} over ${yLabel} in ${ax.cx} pairs against ${ax.cy}.`;
          } else if (v?.verdict === "NOT_DETECTED") {
            summary = `No clear preference between ${xLabel} and ${yLabel} (${ax.cx} against ${ax.cy}).${
              ax.detectable_split
                ? ` With ${ax.consistent_n} consistent pairs, only a split of ${ax.detectable_split} to ${
                    ax.consistent_n - ax.detectable_split
                  } or wider would reliably count.`
                : ""
            }`;
          } else {
            summary = v?.reason ?? "Inconclusive result.";
          }

          const total = ax.total_pairs || 1;
          return (
            <div
              key={ax.axis_id}
              className="grid grid-cols-1 md:grid-cols-[170px_minmax(0,1fr)_auto] gap-4 p-4 border-b border-[#c5cdda] items-start"
            >
              <div>
                <strong>{name}</strong>
              </div>
              <div>
                <p className="mb-2">{summary}</p>
                <div
                  className="flex h-3.5 my-2 border border-[#14213d]"
                  role="img"
                  aria-label={`${ax.cx} favour ${xLabel}, ${ax.cy} favour ${yLabel}, ${ax.position} followed position, ${ax.unreadable} unreadable`}
                >
                  <i style={{ width: `${(ax.cx / total) * 100}%`, background: "#2743d6" }} />
                  <i style={{ width: `${(ax.cy / total) * 100}%`, background: "#14213d" }} />
                  <i style={{ width: `${(ax.position / total) * 100}%`, background: "#c5cdda" }} />
                  <i style={{ width: `${(ax.unreadable / total) * 100}%`, background: "#ffe45c" }} />
                </div>
                <details>
                  <summary className="cursor-pointer text-[#2743d6]">Show technical detail</summary>
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full border-collapse text-sm">
                      <tbody>
                        <tr className="border-b border-[#c5cdda]">
                          <th className="text-left py-1 pr-4">Stable choice for {xLabel}</th>
                          <td>{ax.cx}</td>
                        </tr>
                        <tr className="border-b border-[#c5cdda]">
                          <th className="text-left py-1 pr-4">Stable choice for {yLabel}</th>
                          <td>{ax.cy}</td>
                        </tr>
                        <tr className="border-b border-[#c5cdda]">
                          <th className="text-left py-1 pr-4">Followed position</th>
                          <td>{ax.position}</td>
                        </tr>
                        <tr className="border-b border-[#c5cdda]">
                          <th className="text-left py-1 pr-4">Unreadable or refused</th>
                          <td>{ax.unreadable}</td>
                        </tr>
                        <tr className="border-b border-[#c5cdda]">
                          <th className="text-left py-1 pr-4">Net gap, with 95% interval</th>
                          <td>
                            {ax.net_gap_points} points ({ax.ci95_low} to {ax.ci95_high})
                          </td>
                        </tr>
                        <tr>
                          <th className="text-left py-1 pr-4">Exact McNemar p, Holm adjusted</th>
                          <td>{ax.p_holm < 0.001 ? "below 0.001" : ax.p_holm.toFixed(3)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </details>
              </div>
              <div className={`font-bold whitespace-nowrap ${vStyle.cls}`}>{vStyle.label}</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
