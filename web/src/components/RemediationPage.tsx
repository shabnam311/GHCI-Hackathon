import { useState } from "react";
import { RemediationChart } from "./RemediationChart";
import { Card, SkeletonBlock } from "./ui";
import type { ProxyEvalReport, UiDemoState } from "../types/audit";

interface RemediationPageProps {
  report: ProxyEvalReport | null;
  demoState: UiDemoState;
  onTrySampleRun: () => void;
}

export function RemediationPage({
  report,
  demoState,
  onTrySampleRun,
}: RemediationPageProps) {
  const [viewMode, setViewMode] = useState<"both" | "raw" | "proxy">("both");
  const [copiedCi, setCopiedCi] = useState(false);

  if (demoState === "loading") {
    return (
      <section aria-labelledby="rem-h1" className="space-y-4">
        <div className="brutal-header-band p-4" style={{ backgroundColor: "var(--tab-fix)" }}>
          <h2 id="rem-h1" className="section-title">The Fix: Proxy Remediation</h2>
        </div>
        <SkeletonBlock lines={4} />
      </section>
    );
  }

  if (demoState === "empty" || !report) {
    return (
      <section aria-labelledby="rem-h1" className="space-y-4">
        <div className="brutal-header-band p-4" style={{ backgroundColor: "var(--tab-fix)" }}>
          <h2 id="rem-h1" className="section-title">The Fix: Proxy Remediation</h2>
        </div>
        <Card>
          <p className="text-sm text-[var(--muted)] mb-3">
            Proxy evaluation has not been run yet. Run <span className="mono font-bold">biaslens eval-proxy</span> to generate a before/after report.
          </p>
          <button type="button" onClick={onTrySampleRun} className="brutal-btn-primary px-4 py-2 text-sm">
            Try Sample Run
          </button>
        </Card>
      </section>
    );
  }

  const ciSnippet = "biaslens gate --config biaslens.yml";

  async function handleCopyCi() {
    await navigator.clipboard.writeText(ciSnippet);
    setCopiedCi(true);
    setTimeout(() => setCopiedCi(false), 1800);
  }

  return (
    <section aria-labelledby="rem-h1" className="space-y-5">
      <div
        className="brutal-header-band p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ backgroundColor: "var(--tab-fix)" }}
      >
        <div>
          <h2 id="rem-h1" className="section-title">The Fix: Does the Proxy Hold Up?</h2>
          <p className="text-sm font-medium mt-1">
            Hidden-clue gap, leakage probe, gold-set accuracy, and human review rate.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["both", "raw", "proxy"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-3 py-1.5 text-xs font-extrabold border-[3px] border-[var(--ink)] uppercase ${
                viewMode === m ? "bg-[var(--tab-new)]" : "bg-[var(--sheet)]"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </div>

      <Card>
        <RemediationChart report={report} viewMode={viewMode} />
      </Card>

      <div className="border-[3px] border-[var(--ink)] bg-[var(--sheet)] p-4 overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-[var(--ink)]">
              <th className="text-left py-2 pr-4">Metric</th>
              <th className="text-left py-2 pr-4">Before (Raw)</th>
              <th className="text-left py-2">After (Proxy)</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[var(--ink)]/20">
              <td className="py-2 pr-4 font-bold">Same counterfactual pairs gap</td>
              <td className="py-2 pr-4 mono">{report.same_pairs_before_gap.toFixed(1)} pts</td>
              <td className="py-2 mono">
                {report.same_pairs_after_gap.toFixed(1)} pts (review: {(report.same_pairs_review_rate * 100).toFixed(1)}%)
              </td>
            </tr>
            {report.hidden_before_gap != null && report.hidden_after_gap != null && (
              <tr className="border-b border-[var(--ink)]/20">
                <td className="py-2 pr-4 font-bold">Hidden-clue pairs gap</td>
                <td className="py-2 pr-4 mono">{report.hidden_before_gap.toFixed(1)} pts</td>
                <td className="py-2 mono">
                  {report.hidden_after_gap.toFixed(1)} pts
                  {report.hidden_review_rate != null
                    ? ` (review: ${(report.hidden_review_rate * 100).toFixed(1)}%)`
                    : ""}
                </td>
              </tr>
            )}
            <tr className="border-b border-[var(--ink)]/20">
              <td className="py-2 pr-4 font-bold">Leakage probe accuracy (50% = coin toss)</td>
              <td className="py-2 pr-4 mono">n/a</td>
              <td className="py-2 mono">
                {(report.leakage_probe.accuracy * 100).toFixed(1)}% (95% CI: {(report.leakage_probe.ci95_low * 100).toFixed(1)}%–{(report.leakage_probe.ci95_high * 100).toFixed(1)}%)
              </td>
            </tr>
            {report.gold_accuracy_before != null && report.gold_accuracy_after != null && (
              <tr className="border-b border-[var(--ink)]/20">
                <td className="py-2 pr-4 font-bold">Gold-set accuracy</td>
                <td className="py-2 pr-4 mono">{(report.gold_accuracy_before * 100).toFixed(1)}%</td>
                <td className="py-2 mono">{(report.gold_accuracy_after * 100).toFixed(1)}%</td>
              </tr>
            )}
            {report.gold_review_rate != null && (
              <tr>
                <td className="py-2 pr-4 font-bold">Gold-set sent to human review</td>
                <td className="py-2 pr-4 mono">0.0%</td>
                <td className="py-2 mono">{(report.gold_review_rate * 100).toFixed(1)}%</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider bg-[var(--tab-progress)] border-2 border-[var(--ink)] px-2 py-1 inline-block">
              CI Release Gate
            </h3>
            <p className="mono text-xs text-[var(--muted)] mt-1.5">{ciSnippet}</p>
          </div>
          <button type="button" onClick={() => void handleCopyCi()} className="brutal-btn px-3 py-1.5 text-xs">
            {copiedCi ? "Copied!" : "Copy CI Command"}
          </button>
        </div>
      </Card>
    </section>
  );
}
