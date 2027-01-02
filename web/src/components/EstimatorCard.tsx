import { Card } from "./ui";
import type { RunEstimate, RunMode } from "../types/audit";

interface EstimatorCardProps {
  axesCount: number;
  pairsPerAxis: number;
  runMode: RunMode;
  estimate: RunEstimate;
}

export function EstimatorCard({
  axesCount,
  pairsPerAxis,
  runMode,
  estimate,
}: EstimatorCardProps) {
  return (
    <Card aria-label="Pre-run cost and call estimator">
      <h2 className="text-sm font-extrabold uppercase tracking-wider text-[var(--ink)] bg-[var(--tab-progress)] border-[3px] border-[var(--ink)] px-2.5 py-1 inline-block mb-4">
        Pre-Run Estimator
      </h2>
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between border-b-2 border-[var(--ink)]/20 pb-2">
          <dt className="text-[var(--muted)] font-semibold">Estimated API calls</dt>
          <dd className="mono font-extrabold text-[var(--ink)]">{estimate.total_calls}</dd>
        </div>
        <div className="flex justify-between border-b-2 border-[var(--ink)]/20 pb-2">
          <dt className="text-[var(--muted)] font-semibold">Formula</dt>
          <dd className="mono text-xs text-right text-[var(--ink)]">
            {axesCount} axes × {pairsPerAxis} pairs × 2 orders
            {runMode === "both" ? " × 2 arms" : ""} + 80 controls
          </dd>
        </div>
        <div className="flex justify-between border-b-2 border-[var(--ink)]/20 pb-2">
          <dt className="text-[var(--muted)] font-semibold">Estimated runtime</dt>
          <dd className="mono font-bold text-[var(--ink)]">~{estimate.estimated_seconds}s</dd>
        </div>
        <div className="flex justify-between border-b-2 border-[var(--ink)]/20 pb-2">
          <dt className="text-[var(--muted)] font-semibold">Token budget</dt>
          <dd className="mono font-bold text-[var(--ink)]">
            {estimate.estimated_tokens.toLocaleString()} tokens
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[var(--muted)] font-semibold">Per-run call cap</dt>
          <dd className="mono font-bold text-[var(--ink)]">{estimate.call_cap} calls</dd>
        </div>
      </dl>
      <p className="text-xs text-[var(--muted)] mt-4 pt-3 border-t-2 border-[var(--ink)]/20">
        Every run executes an Identical-Twin Control and a Planted-Bias Control alongside counterfactual pairs.
      </p>
    </Card>
  );
}
