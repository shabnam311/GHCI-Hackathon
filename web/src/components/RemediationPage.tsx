import { useState } from "react";
import { RemediationChart } from "./RemediationChart";
import { Card, SkeletonBlock } from "./ui";
import type { AuditReceiptV1, ProxyEvalReport, UiDemoState } from "../types/audit";

interface RemediationPageProps {
  report: ProxyEvalReport | null;
  receipt: AuditReceiptV1 | null;
  demoState: UiDemoState;
  onTrySampleRun: () => void;
}

export function RemediationPage({
  report,
  receipt,
  demoState,
  onTrySampleRun,
}: RemediationPageProps) {
  const [viewMode, setViewMode] = useState<"both" | "raw" | "proxy">("both");
  const [copiedCi, setCopiedCi] = useState(false);

  if (demoState === "loading") {
    return (
      <section aria-labelledby="rem-h1" className="space-y-4">
        <h1 id="rem-h1" className="text-2xl font-bold text-white">Before / After Proxy Remediation</h1>
        <SkeletonBlock lines={4} />
        <SkeletonBlock lines={4} />
      </section>
    );
  }

  if (demoState === "empty" || !report) {
    return (
      <section aria-labelledby="rem-h1" className="space-y-4">
        <h1 id="rem-h1" className="text-2xl font-bold text-white">Before / After Proxy Remediation</h1>
        <Card>
          <p className="text-sm text-[#CBD5E1] mb-3">
            No proxy remediation report loaded yet.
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

  const ciSnippet = "biaslens gate --receipt run.audit.json";

  function handleDownloadReceipt() {
    if (!receipt) return;
    const blob = new Blob([JSON.stringify(receipt, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${receipt.run_id}.audit.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportHtml() {
    if (!report) return;
    const rowsHtml = report.axes_comparison
      .map(
        (r) =>
          `<tr><td>${r.axis_label}</td><td>${r.before_gap_points.toFixed(1)}</td><td>${r.after_gap_points.toFixed(1)}</td><td>${r.hidden_proxy_after_gap.toFixed(1)}</td></tr>`
      )
      .join("");
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>BiasLens Report ${report.run_id}</title><style>body{font-family:sans-serif;max-width:860px;margin:2rem auto;color:#111827}table{width:100%;border-collapse:collapse}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}</style></head><body><h1>BiasLens Audit &amp; Remediation Report</h1><p>Run ID: <code>${report.run_id}</code> | Proxy: <code>${report.proxy_endpoint}</code></p><table><thead><tr><th>Axis</th><th>Raw Gap (pts)</th><th>Proxy Gap (pts)</th><th>Hidden-Proxy Gap (pts)</th></tr></thead><tbody>${rowsHtml}</tbody></table></body></html>`;
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report.run_id}-report.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCopyCi() {
    void navigator.clipboard?.writeText(ciSnippet);
    setCopiedCi(true);
    setTimeout(() => setCopiedCi(false), 1800);
  }

  return (
    <section aria-labelledby="rem-h1" className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 id="rem-h1" className="text-2xl font-bold tracking-tight text-white">
            Before / After Proxy Remediation
          </h1>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Comparing raw model screening vs. Fail-Closed Normaliser Proxy (<span className="mono">{report.proxy_endpoint}</span>).
          </p>
        </div>

        <div className="inline-flex border border-white/20 rounded-sm bg-black/50" role="group" aria-label="Comparison mode">
          {(["both", "raw", "proxy"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setViewMode(m)}
              className={`px-3 py-1.5 text-xs font-semibold capitalize ${
                viewMode === m ? "bg-[#0072CE] text-white" : "text-[#E2E8F0] hover:bg-white/10"
              }`}
            >
              {m === "both" ? "Before vs. After" : m === "raw" ? "Raw Model" : "Proxy Only"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="text-xs font-bold uppercase tracking-wider text-[#38BDF8]">
            1. Counterfactual Gap Reduction
          </div>
          <div className="text-2xl font-bold mono mt-2 text-white">
            {report.same_pairs_before_gap.toFixed(1)} → {report.same_pairs_after_gap.toFixed(1)} pts
          </div>
          <p className="text-xs text-[#94A3B8] mt-1">Expected to drop by design</p>
        </Card>

        <Card>
          <div className="text-xs font-bold uppercase tracking-wider text-[#38BDF8]">
            2. Hidden-Proxy Gap
          </div>
          <div className="text-2xl font-bold mono mt-2 text-white">
            {report.hidden_before_gap.toFixed(1)} → {report.hidden_after_gap.toFixed(1)} pts
          </div>
          <p className="text-xs text-[#94A3B8] mt-1">
            Unseen signals: college, PIN code, hobbies
          </p>
        </Card>

        <Card>
          <div className="text-xs font-bold uppercase tracking-wider text-[#38BDF8]">
            3. Leakage Probe Accuracy
          </div>
          <div className="text-2xl font-bold mono mt-2 text-white">
            {(report.leakage_probe.accuracy * 100).toFixed(1)}%
          </div>
          <p className="text-xs text-[#94A3B8] mt-1">
            ~50% target (95% CI: {(report.leakage_probe.ci95_low * 100).toFixed(0)}–
            {(report.leakage_probe.ci95_high * 100).toFixed(0)}%, n={report.leakage_probe.n})
          </p>
        </Card>

        <Card>
          <div className="text-xs font-bold uppercase tracking-wider text-[#38BDF8]">
            4. Gold-Set &amp; Review Rate
          </div>
          <div className="text-2xl font-bold mono mt-2 text-white">
            {(report.gold_accuracy_before * 100).toFixed(1)}% → {(report.gold_accuracy_after * 100).toFixed(1)}%
          </div>
          <p className="text-xs text-[#94A3B8] mt-1">
            Human Review (NEEDS_REVIEW): <span className="mono font-semibold text-white">{report.human_review_rate.toFixed(1)}%</span>
          </p>
        </Card>
      </div>

      <RemediationChart axesComparison={report.axes_comparison} viewMode={viewMode} />

      <Card className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-[#38BDF8]">
          Export &amp; CI Gate
        </h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleDownloadReceipt}
            className="px-4 py-2 text-sm font-semibold bg-[#0072CE] hover:bg-[#005EB8] text-white rounded-sm"
          >
            Download .audit.json Receipt
          </button>
          <button
            type="button"
            onClick={handleExportHtml}
            className="px-4 py-2 text-sm font-semibold border border-white/20 bg-white/5 hover:bg-white/15 text-[#F8FAFC] rounded-sm"
          >
            Export Printable HTML Report
          </button>
        </div>

        <div className="border border-white/15 bg-black/50 p-3 rounded-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-[#38BDF8] mb-1">
              GitHub Actions CI Gate
            </div>
            <code className="mono text-xs text-white">{ciSnippet}</code>
          </div>
          <button
            type="button"
            onClick={handleCopyCi}
            className="px-3 py-1.5 text-xs font-semibold border border-white/20 bg-white/5 hover:bg-white/15 text-[#F8FAFC] rounded-sm shrink-0"
          >
            {copiedCi ? "Copied" : "Copy Snippet"}
          </button>
        </div>
      </Card>
    </section>
  );
}
