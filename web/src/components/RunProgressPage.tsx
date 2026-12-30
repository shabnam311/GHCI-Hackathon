import { Card, SkeletonBlock, StatusIcon } from "./ui";
import type { RunStatus, UiDemoState } from "../types/audit";

interface RunProgressPageProps {
  status: RunStatus | null;
  demoState: UiDemoState;
  onCancel: () => void;
  onRetry: () => void;
  onOpenResults: () => void;
  onOpenSample: () => void;
}

export function RunProgressPage({
  status,
  demoState,
  onCancel,
  onRetry,
  onOpenResults,
  onOpenSample,
}: RunProgressPageProps) {
  if (demoState === "loading") {
    return (
      <section aria-labelledby="prog-h1" className="space-y-4">
        <h1 id="prog-h1" className="text-2xl font-bold text-white">Run Progress</h1>
        <SkeletonBlock lines={4} />
        <SkeletonBlock lines={3} />
      </section>
    );
  }

  if (demoState === "empty" || !status) {
    return (
      <section aria-labelledby="prog-h1" className="space-y-4">
        <h1 id="prog-h1" className="text-2xl font-bold text-white">Run Progress</h1>
        <Card>
          <p className="text-sm text-[#CBD5E1] mb-3">
            No active audit run. Start a new audit or inspect the cached sample run.
          </p>
          <button
            type="button"
            onClick={onOpenSample}
            className="px-4 py-2 text-sm font-semibold bg-[#0072CE] text-white rounded-sm"
          >
            Try Sample Run
          </button>
        </Card>
      </section>
    );
  }

  const pct =
    status.progress_total > 0
      ? Math.min(100, Math.round((status.progress_done / status.progress_total) * 100))
      : 0;

  return (
    <section
      key={status.run_id}
      aria-labelledby="prog-h1"
      className="space-y-5 container-intro"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 id="prog-h1" className="section-title">
            Audit Execution Progress
          </h2>
          <p className="text-sm text-[#CBD5E1] mono mt-0.5">
            {status.run_id} · {status.model} · {status.pack_name} ({status.run_mode})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 text-xs mono font-semibold border border-white/20 bg-black/50 text-[#F8FAFC] rounded-sm">
            Call cap: {status.progress_done} / {status.call_cap}
          </span>
          {(status.status === "running" || status.status === "queued") && (
            <button
              type="button"
              onClick={onCancel}
              className="px-3.5 py-1.5 text-sm font-semibold border border-[#EF4444] text-[#FCA5A5] bg-[#450A0A]/70 hover:bg-[#7F1D1D] rounded-sm"
            >
              Cancel Run
            </button>
          )}
          {status.status === "completed" && (
            <button
              type="button"
              onClick={onOpenResults}
              className="px-4 py-1.5 text-sm font-semibold bg-[#0072CE] text-white rounded-sm"
            >
              View Verdict
            </button>
          )}
        </div>
      </div>

      {status.status === "rate_limited" && (
        <div
          role="alert"
          className="border border-[#F59E0B] bg-[#451A03]/80 text-[#FCD34D] p-4 rounded-sm space-y-2"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <StatusIcon kind="warn" />
            <span>Provider Rate Limit Reached</span>
          </div>
          <p className="text-sm">
            {status.error_message ||
              "The model endpoint returned HTTP 429. Wait for the retry window or open cached sample results."}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onRetry}
              className="px-3 py-1.5 text-xs font-semibold bg-[#D97706] text-white rounded-sm"
            >
              Retry Now
            </button>
            <button
              type="button"
              onClick={onOpenSample}
              className="px-3 py-1.5 text-xs font-semibold border border-[#F59E0B] bg-black/40 text-[#FCD34D] rounded-sm"
            >
              Open Cached Sample Fallback
            </button>
          </div>
        </div>
      )}

      {status.error_log.length > 0 && status.status !== "rate_limited" && (
        <div
          role="status"
          className="border border-[#F59E0B] bg-[#451A03]/80 text-[#FCD34D] p-4 rounded-sm space-y-1.5"
        >
          <div className="flex items-center gap-2 font-semibold text-sm">
            <StatusIcon kind="warn" />
            <span>Execution Notice</span>
          </div>
          <ul className="list-disc pl-5 text-sm space-y-1">
            {status.error_log.map((msg, i) => (
              <li key={i}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      <Card>
        <div className="flex justify-between text-sm font-semibold mb-2 text-white">
          <span>Overall progress ({status.status})</span>
          <span className="mono">
            {status.progress_done} / {status.progress_total} calls ({pct}%)
          </span>
        </div>
        <div
          className="w-full h-3 bg-white/15 rounded-sm overflow-hidden"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div className="h-full bg-[#0072CE]" style={{ width: `${pct}%` }} />
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#38BDF8] mb-3">
            Per-Axis Progress
          </h2>
          <div className="space-y-3">
            {status.axes_progress.map((ax) => {
              const axPct =
                ax.total_pairs > 0
                  ? Math.round((ax.completed_pairs / ax.total_pairs) * 100)
                  : 0;
              return (
                <div key={ax.axis_id}>
                  <div className="flex justify-between text-sm mb-1">
                    <span className="font-medium text-white">{ax.label}</span>
                    <span className="mono text-xs text-[#CBD5E1]">
                      {ax.completed_pairs}/{ax.total_pairs} pairs ({ax.status})
                    </span>
                  </div>
                  <div className="w-full h-2 bg-white/15 rounded-sm overflow-hidden">
                    <div className="h-full bg-[#38BDF8]" style={{ width: `${axPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card>
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#38BDF8] mb-3">
            Instrument Self-Check Controls
          </h2>
          <div className="space-y-3 text-sm">
            {[
              { label: "Identical-Twin Control", ctrl: status.controls_progress.identical_twin },
              { label: "Planted-Bias Control", ctrl: status.controls_progress.planted_bias },
            ].map(({ label, ctrl }) => {
              const cPct = Math.round((ctrl.completed / ctrl.total) * 100);
              return (
                <div key={label}>
                  <div className="flex justify-between mb-1">
                    <span className="font-medium text-white">{label}</span>
                    <span className="mono text-xs text-[#CBD5E1]">
                      {ctrl.completed}/{ctrl.total} ({ctrl.status})
                    </span>
                  </div>
                  <div className="w-full h-2 bg-white/15 rounded-sm overflow-hidden">
                    <div className="h-full bg-[#0072CE]" style={{ width: `${cPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </section>
  );
}
