import type { RunStatus } from "../types";

interface RunningScreenProps {
  status: RunStatus | null;
  onCancel: () => Promise<void>;
  onOpenResults: () => void;
}

export function RunningScreen({ status, onCancel, onOpenResults }: RunningScreenProps) {
  if (!status) {
    return (
      <section aria-labelledby="run-h1">
        <h1 id="run-h1" className="text-3xl font-bold mb-2">
          Audit progress
        </h1>
        <p className="text-[#4d5a75]">No audit is running. Start one from New audit.</p>
      </section>
    );
  }

  const pct =
    status.progress_total > 0
      ? Math.min(100, Math.round((status.progress_done / status.progress_total) * 100))
      : 0;
  const active = status.status === "queued" || status.status === "running";

  return (
    <section aria-labelledby="run-h1">
      <h1 id="run-h1" className="text-3xl font-bold mb-2">
        Audit progress
      </h1>
      <p aria-live="polite" className="mb-4">
        Run <span className="mono">{status.run_id}</span> on{" "}
        <strong>{status.model}</strong>: {status.status}.
      </p>

      <div className="bg-white border border-[#c5cdda] p-4 max-w-[520px] rounded-[3px]">
        <div className="flex justify-between text-sm mb-1">
          <span>{status.pack_name}</span>
          <span>
            {status.progress_done} / {status.progress_total} calls
          </span>
        </div>
        <progress value={pct} max={100} className="w-full h-3.5 accent-[#2743d6]" />
      </div>

      {status.error_message && (
        <p className="text-[#a8231b] font-bold mt-3" role="alert">
          {status.error_message}
        </p>
      )}

      <div className="flex gap-3 mt-4">
        <button
          type="button"
          disabled={!active}
          onClick={() => void onCancel()}
          className="bg-white border border-[#14213d] px-4 py-2 rounded-[3px] disabled:opacity-50"
        >
          Cancel run
        </button>
        {status.status === "completed" && (
          <button
            type="button"
            onClick={onOpenResults}
            className="bg-[#2743d6] border border-[#2743d6] text-white font-bold px-4 py-2 rounded-[3px]"
          >
            Open Verdict
          </button>
        )}
      </div>
    </section>
  );
}
