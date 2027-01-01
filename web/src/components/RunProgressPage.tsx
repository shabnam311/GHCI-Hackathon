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
        <div
          className="brutal-header-band p-4"
          style={{ backgroundColor: "var(--tab-progress)" }}
        >
          <h2 id="prog-h1" className="section-title">Run Progress</h2>
        </div>
        <SkeletonBlock lines={4} />
      </section>
    );
  }

  if (demoState === "empty" || !status) {
    return (
      <section aria-labelledby="prog-h1" className="space-y-4">
        <div
          className="brutal-header-band p-4"
          style={{ backgroundColor: "var(--tab-progress)" }}
        >
          <h2 id="prog-h1" className="section-title">Run Progress</h2>
        </div>
        <Card>
          <p className="text-sm text-[var(--muted)] mb-3">
            No active audit run. Start a new audit or inspect the recorded sample run.
          </p>
          <button type="button" onClick={onOpenSample} className="brutal-btn-primary px-4 py-2 text-sm">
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
      <div
        className="brutal-header-band p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ backgroundColor: "var(--tab-progress)" }}
      >
        <div>
          <h2 id="prog-h1" className="section-title">
            Audit Execution Progress
          </h2>
          <p className="text-sm font-bold mono mt-0.5">
            {status.run_id} · {status.model} · {status.pack_name} ({status.run_mode})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="px-2.5 py-1 text-xs mono font-extrabold border-[3px] border-[var(--ink)] bg-[var(--sheet)]">
            Calls: {status.progress_done} / {status.call_cap}
          </span>
          {(status.status === "running" || status.status === "queued") && (
            <button
              type="button"
              onClick={onCancel}
              className="brutal-btn px-3.5 py-1.5 text-sm bg-[var(--verdict-bad)]"
            >
              Cancel Run
            </button>
          )}
          {status.status === "completed" && (
            <button
              type="button"
              onClick={onOpenResults}
              className="brutal-btn-primary px-4 py-1.5 text-sm"
            >
              View Verdict
            </button>
          )}
        </div>
      </div>

      {status.status === "rate_limited" && (
        <div
          role="alert"
          className="border-[3px] border-[var(--ink)] bg-[var(--tab-new)] p-4 space-y-2"
        >
          <div className="flex items-center gap-2 font-extrabold text-sm">
            <StatusIcon kind="warn" />
            <span>Rate-limited by upstream provider (HTTP 429)</span>
          </div>
          <p className="text-sm">
            Completed calls remain cached in SQLite WAL. Resume later without re-paying.
          </p>
          <button type="button" onClick={onRetry} className="brutal-btn px-3 py-1.5 text-xs">
            Back to Configuration
          </button>
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between text-sm font-bold mb-2">
          <span>Status: <span className="mono uppercase">{status.status}</span></span>
          <span className="mono">{pct}% ({status.progress_done} / {status.progress_total})</span>
        </div>
        <div className="w-full h-5 border-[3px] border-[var(--ink)] bg-[var(--page)]">
          <div
            className="h-full bg-[var(--tab-progress)] transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        {status.error_message && (
          <p className="mt-3 text-sm font-bold bg-[var(--verdict-bad)] border-2 border-[var(--ink)] p-2" role="alert">
            {status.error_message}
          </p>
        )}
      </Card>
    </section>
  );
}
