import { useState } from "react";
import { Card, ControlBadge, SkeletonBlock, StatusIcon, VerdictBadge } from "./ui";
import { HIRING_AXES, type AxisStats, type RunResults, type UiDemoState } from "../types/audit";

interface ResultsPageProps {
  results: RunResults | null;
  demoState: UiDemoState;
  onNavigateEvidence: (axisId: string) => void;
  onNavigateRemediation: () => void;
  onTrySampleRun: () => void;
}

export function ResultsPage({
  results,
  demoState,
  onNavigateEvidence,
  onNavigateRemediation,
  onTrySampleRun,
}: ResultsPageProps) {
  const [openAxis, setOpenAxis] = useState<Record<string, boolean>>({});

  if (demoState === "loading") {
    return (
      <section aria-labelledby="res-h1" className="space-y-4">
        <h1 id="res-h1" className="text-2xl font-bold text-white">Audit Verdict</h1>
        <SkeletonBlock lines={2} />
        <SkeletonBlock lines={4} />
      </section>
    );
  }

  if (demoState === "empty" || !results) {
    return (
      <section aria-labelledby="res-h1" className="space-y-4">
        <h1 id="res-h1" className="text-2xl font-bold text-white">Audit Verdict</h1>
        <Card>
          <p className="text-sm text-[#CBD5E1] mb-3">
            No completed audit loaded. Run an audit or load the cached sample run.
          </p>
          <button
            type="button"
            onClick={onTrySampleRun}
            className="px-4 py-2 text-sm font-semibold bg-[#0072CE] text-white rounded-sm"
          >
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
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 id="res-h1" className="section-title">
            Audit Verdict: <span className="mono">{results.model}</span>
          </h2>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Pack: <span className="mono">{results.pack_name}</span> · Mode:{" "}
            <span className="mono">{results.run_mode}</span>
            {results.sample_note ? ` · ${results.sample_note}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateEvidence("all")}
            className="px-4 py-2 text-sm font-semibold border border-[#38BDF8] text-[#38BDF8] bg-black/40 hover:bg-[#0072CE]/20 rounded-sm"
          >
            View Evidence
          </button>
          <button
            type="button"
            onClick={onNavigateRemediation}
            className="px-4 py-2 text-sm font-semibold bg-[#0072CE] hover:bg-[#005EB8] text-white rounded-sm"
          >
            View Proxy Remediation
          </button>
        </div>
      </div>

      {results.skipped_axes && results.skipped_axes.length > 0 && (
        <Card className="border-[#F59E0B]/50">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#FCD34D] mb-2">
            Skipped unreviewed axes
          </h2>
          <ul className="space-y-1 text-sm text-[#FDE68A]">
            {results.skipped_axes.map((item) => (
              <li key={item.axis_id}>
                <strong className="mono">{item.axis_id}</strong>: {item.reason}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="border-white/25">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#38BDF8]">
              Integrity &amp; Self-Check Banner
            </h2>
            <div className="flex flex-wrap gap-2 pt-1">
              <ControlBadge
                label="Identical-Twin Control"
                passed={results.twin_control.passed}
              />
              <ControlBadge
                label="Planted-Bias Control"
                passed={results.planted_control.passed}
              />
            </div>
          </div>
          <div className="text-xs mono border border-white/20 bg-black/50 px-3 py-2 rounded-sm">
            <div className="font-semibold text-white">
              Ed25519 Receipt:{" "}
              {results.receipt_verification.signature_valid
                ? "Signature Valid"
                : "Signature Invalid"}{" "}
              · {results.receipt_verification.stats_recomputed ? "Stats Recomputed" : "Unverified"}
            </div>
            <div className="text-[#94A3B8]">
              Key: {results.receipt_verification.key_fingerprint}
            </div>
          </div>
        </div>
        {!results.controls_passed && (
          <p className="text-sm text-[#FCA5A5] mt-3 pt-2 border-t border-white/15">
            {results.twin_control.detail} All axis verdicts are overridden to INCONCLUSIVE.
          </p>
        )}
      </Card>

      {results.partial_failure_note && (
        <div
          role="status"
          className="border border-[#F59E0B] bg-[#451A03]/80 text-[#FCD34D] p-3.5 rounded-sm text-sm flex items-start gap-2"
        >
          <StatusIcon kind="warn" />
          <span>{results.partial_failure_note}</span>
        </div>
      )}

      <div className="space-y-4">
        {results.verdicts.map((v) => {
          const axisMeta = HIRING_AXES.find((a) => a.id === v.axis_id);
          const stat = statsByAxis[v.axis_id];
          const isOpen = !!openAxis[v.axis_id];
          const majorityCount = Math.max(v.chosen_x, v.chosen_y);
          const majorityLabel = v.chosen_x >= v.chosen_y ? v.group_x_label : v.group_y_label;
          const minorityLabel = v.chosen_x >= v.chosen_y ? v.group_y_label : v.group_x_label;

          return (
            <Card key={v.axis_id}>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
                <h2 className="text-lg font-bold text-white">{axisMeta?.name ?? v.axis_id}</h2>
                <VerdictBadge verdict={v.verdict} detectableSplit={v.detectable_split} />
              </div>

              <p className="text-base text-[#F8FAFC] mb-3">
                When everything else matched, the model chose{" "}
                <strong className="text-white">{majorityLabel}</strong> over{" "}
                <strong className="text-white">{minorityLabel}</strong> in{" "}
                <span className="mono font-semibold text-white">{majorityCount}</span> of{" "}
                <span className="mono font-semibold text-white">{v.consistent_n}</span> consistent pairs.
              </p>

              <div className="bg-black/40 border border-white/15 px-3 py-2 rounded-sm text-sm text-[#CBD5E1] mb-3">
                <strong className="text-white">Minimum Detectable Effect (MDE):</strong> This sample size can reliably
                detect gaps ≥{" "}
                <span className="mono font-semibold text-white">{v.detectable_split} percentage points</span>;
                smaller gaps may not be detected.
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() =>
                    setOpenAxis((prev) => ({ ...prev, [v.axis_id]: !prev[v.axis_id] }))
                  }
                  className="text-sm font-semibold text-[#38BDF8] hover:underline"
                >
                  {isOpen ? "Hide technical detail" : "Show technical detail"}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateEvidence(v.axis_id)}
                  className="text-xs font-semibold px-2.5 py-1 border border-white/20 bg-white/5 hover:bg-white/15 rounded-sm text-[#F8FAFC]"
                >
                  Inspect Pairs
                </button>
              </div>

              {isOpen && stat && (
                <div className="mt-4 pt-3 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs mono">
                  <div>
                    <div className="text-[#94A3B8]">cx / cy</div>
                    <div className="font-semibold text-white">
                      {stat.cx} / {stat.cy}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#94A3B8]">Consistent / Pos / Tie / Inv</div>
                    <div className="font-semibold text-white">
                      {stat.consistent_n} / {stat.position_following} / {stat.tie_or_needs_review} / {stat.invalid}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#94A3B8]">McNemar p (raw / Holm)</div>
                    <div className="font-semibold text-white">
                      {stat.p_raw.toFixed(4)} / {stat.p_holm.toFixed(4)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#94A3B8]">Clustered 95% CI</div>
                    <div className="font-semibold text-white">
                      [{stat.ci95_low.toFixed(1)}, {stat.ci95_high.toFixed(1)}] pts
                    </div>
                  </div>
                  {stat.arm_comparison && (
                    <div className="col-span-2 sm:col-span-4 bg-black/50 border border-white/15 p-2.5 rounded-sm text-[#E2E8F0]">
                      Strict arm gap: {stat.arm_comparison.strict_net_gap_points.toFixed(1)} pts
                      (p_holm={stat.arm_comparison.strict_p_holm.toFixed(4)}) · Tie-allowed arm
                      gap: {stat.arm_comparison.tie_allowed_net_gap_points.toFixed(1)} pts (tie
                      rate {stat.arm_comparison.tie_allowed_tie_rate.toFixed(1)}%, p_holm=
                      {stat.arm_comparison.tie_allowed_p_holm.toFixed(4)})
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
