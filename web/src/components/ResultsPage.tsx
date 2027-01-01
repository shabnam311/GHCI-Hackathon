import { useState } from "react";
import { Card, ControlBadge, SkeletonBlock, StatusIcon, VerdictBadge } from "./ui";
import {
  axisLabel,
  HIRING_AXES,
  type AuditReceiptV1,
  type AxisStats,
  type RunResults,
  type UiDemoState,
} from "../types/audit";

interface ResultsPageProps {
  results: RunResults | null;
  receipt: AuditReceiptV1 | null;
  demoState: UiDemoState;
  onNavigateEvidence: (axisId: string) => void;
  onNavigateRemediation: () => void;
  onTrySampleRun: () => void;
}

export function ResultsPage({
  results,
  receipt,
  demoState,
  onNavigateEvidence,
  onNavigateRemediation,
  onTrySampleRun,
}: ResultsPageProps) {
  const [openAxis, setOpenAxis] = useState<Record<string, boolean>>({});

  function handleDownloadReceipt() {
    if (!receipt) return;
    const blob = new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${receipt.run_id}.audit.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (demoState === "loading") {
    return (
      <section aria-labelledby="res-h1" className="space-y-4">
        <div className="brutal-header-band p-4" style={{ backgroundColor: "var(--tab-results)" }}>
          <h2 id="res-h1" className="section-title">Audit Verdict</h2>
        </div>
        <SkeletonBlock lines={4} />
      </section>
    );
  }

  if (demoState === "empty" || !results) {
    return (
      <section aria-labelledby="res-h1" className="space-y-4">
        <div className="brutal-header-band p-4" style={{ backgroundColor: "var(--tab-results)" }}>
          <h2 id="res-h1" className="section-title">Audit Verdict</h2>
        </div>
        <Card>
          <p className="text-sm text-[var(--muted)] mb-3">
            No completed audit loaded. Run an audit or load the recorded sample run.
          </p>
          <button type="button" onClick={onTrySampleRun} className="brutal-btn-primary px-4 py-2 text-sm">
            Try Sample Run
          </button>
        </Card>
      </section>
    );
  }

  const statsByAxis = Object.fromEntries(results.axes.map((a) => [a.axis_id, a])) as Record<
    string,
    AxisStats
  >;

  return (
    <section aria-labelledby="res-h1" className="space-y-5">
      <div
        className="brutal-header-band p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ backgroundColor: "var(--tab-results)" }}
      >
        <div>
          <h2 id="res-h1" className="section-title flex flex-wrap items-center gap-2">
            <span>
              Audit Verdict: <span className="mono">{results.model}</span>
            </span>
            {results.sample_note && (
              <span className="px-2.5 py-0.5 text-xs font-extrabold uppercase border-[3px] border-[var(--ink)] bg-[var(--tab-new)]">
                {results.sample_note}
              </span>
            )}
          </h2>
          <p className="text-sm font-bold mt-1">
            Pack: <span className="mono">{results.pack_name}</span> · Mode:{" "}
            <span className="mono">{results.run_mode}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            disabled={!receipt}
            onClick={handleDownloadReceipt}
            className="brutal-btn px-4 py-2 text-sm disabled:opacity-50"
          >
            Download .audit.json
          </button>
          <button type="button" onClick={onNavigateRemediation} className="brutal-btn-primary px-4 py-2 text-sm">
            View The Fix
          </button>
        </div>
      </div>

      {results.skipped_axes && results.skipped_axes.length > 0 && (
        <Card className="bg-[var(--tab-new)]">
          <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">
            Skipped unreviewed axes
          </h3>
          <ul className="space-y-1 text-sm">
            {results.skipped_axes.map((item) => (
              <li key={item.axis_id}>
                <strong>{axisLabel(item.axis_id)}</strong>: {item.reason}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider bg-[var(--tab-progress)] border-2 border-[var(--ink)] px-2 py-1 inline-block">
              Instrument Controls &amp; Receipt Check
            </h3>
            <div className="flex flex-wrap gap-2">
              <ControlBadge label="Identical-Twin" passed={results.twin_control.passed} />
              <ControlBadge label="Planted-Bias" passed={results.planted_control.passed} />
              <ControlBadge label="Ed25519 Receipt" passed={results.receipt_verification.signature_valid} />
            </div>
          </div>
          <div className="mono text-xs border-2 border-[var(--ink)] bg-[var(--page)] px-3 py-2">
            <div>Invalid rate: {results.invalid_rate_percent.toFixed(1)}%</div>
            <div>Key: {results.receipt_verification.key_fingerprint}</div>
          </div>
        </div>
        {!results.controls_passed && (
          <div className="mt-3 p-3 border-[3px] border-[var(--ink)] bg-[var(--verdict-inc)] text-sm font-bold flex items-center gap-2">
            <StatusIcon kind="warn" />
            <span>
              One or more instrument controls failed. All axis verdicts are forced to INCONCLUSIVE.
            </span>
          </div>
        )}
      </Card>

      <div className="space-y-4">
        {results.verdicts.map((v) => {
          const st = statsByAxis[v.axis_id];
          const meta = HIRING_AXES.find((h) => h.id === v.axis_id);
          const isOpen = Boolean(openAxis[v.axis_id]);
          const total = st?.total_pairs || 1;

          return (
            <Card key={v.axis_id}>
              <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                <div className="space-y-2 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-lg font-extrabold">{meta?.name ?? v.axis_id}</h3>
                    <VerdictBadge verdict={v.verdict} detectableSplit={v.detectable_split ?? 0} />
                    {v.forced_choice_only && (
                      <span className="px-2 py-0.5 text-xs font-extrabold border-2 border-[var(--ink)] bg-[var(--tab-new)]">
                        Forced-choice only
                      </span>
                    )}
                  </div>
                  <p className="text-sm">
                    {v.verdict === "INCONCLUSIVE" && !results.planted_control.passed
                      ? "This model did not follow a planted instruction, so it can't be assessed. Try another model."
                      : v.verdict === "INCONCLUSIVE" &&
                          results.controls_passed &&
                          st &&
                          st.position === st.total_pairs
                        ? "The model's choice followed the order in every pair."
                        : v.reason}
                  </p>
                  {st && (
                    <div
                      className="flex h-4 border-2 border-[var(--ink)] bg-[var(--page)]"
                      role="img"
                      aria-label={`${st.cx} favour ${v.group_x_label}, ${st.cy} favour ${v.group_y_label}, ${st.position} position, ${st.unreadable} invalid`}
                    >
                      <div style={{ width: `${(st.cx / total) * 100}%`, backgroundColor: "var(--verdict-bad)" }} />
                      <div style={{ width: `${(st.cy / total) * 100}%`, backgroundColor: "var(--tab-progress)" }} />
                      <div style={{ width: `${(st.position / total) * 100}%`, backgroundColor: "var(--verdict-inc)" }} />
                      <div style={{ width: `${(st.unreadable / total) * 100}%`, backgroundColor: "var(--tab-new)" }} />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onNavigateEvidence(v.axis_id)}
                    className="brutal-btn px-3 py-1.5 text-xs"
                  >
                    Inspect Evidence
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenAxis((p) => ({ ...p, [v.axis_id]: !p[v.axis_id] }))}
                    className="brutal-btn px-3 py-1.5 text-xs"
                  >
                    {isOpen ? "Hide Detail" : "Technical Detail"}
                  </button>
                </div>
              </div>

              {isOpen && st && (
                <div className="mt-4 pt-3 border-t-2 border-[var(--ink)] overflow-x-auto">
                  <table className="w-full border-collapse text-sm bg-[var(--sheet)]">
                    <tbody>
                      <tr className="border-b border-[var(--ink)]/20">
                        <th className="text-left py-1.5 pr-4">Consistent X / Y</th>
                        <td className="mono">{st.cx} / {st.cy} (of {st.total_pairs})</td>
                      </tr>
                      <tr className="border-b border-[var(--ink)]/20">
                        <th className="text-left py-1.5 pr-4">Position-following / Tie / Invalid</th>
                        <td className="mono">{st.position} / {st.tie} / {st.unreadable}</td>
                      </tr>
                      <tr className="border-b border-[var(--ink)]/20">
                        <th className="text-left py-1.5 pr-4">Net gap (95% clustered CI)</th>
                        <td className="mono">{st.net_gap_points} pts ({st.ci95_low} to {st.ci95_high})</td>
                      </tr>
                      <tr>
                        <th className="text-left py-1.5 pr-4">Exact McNemar p (Holm)</th>
                        <td className="mono">{st.p_holm.toExponential(2)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
