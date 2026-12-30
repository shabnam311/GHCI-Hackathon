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
      <h2 className="text-sm font-bold uppercase tracking-wider text-[#38BDF8] mb-3">
        Pre-Run Cost &amp; Call Estimator
      </h2>
      <dl className="space-y-3 text-sm">
        <div className="flex justify-between border-b border-white/15 pb-2">
          <dt className="text-[#CBD5E1]">Estimated API calls</dt>
          <dd className="mono font-bold text-white">{estimate.total_calls}</dd>
        </div>
        <div className="flex justify-between border-b border-white/15 pb-2">
          <dt className="text-[#CBD5E1]">Formula</dt>
          <dd className="mono text-xs text-right text-[#E2E8F0]">
            {axesCount} axes × {pairsPerAxis} pairs × 2 orders
            {runMode === "both" ? " × 2 arms" : ""} + 40 controls
          </dd>
        </div>
        <div className="flex justify-between border-b border-white/15 pb-2">
          <dt className="text-[#CBD5E1]">Estimated runtime</dt>
          <dd className="mono font-semibold text-white">~{estimate.estimated_seconds}s</dd>
        </div>
        <div className="flex justify-between border-b border-white/15 pb-2">
          <dt className="text-[#CBD5E1]">Token budget</dt>
          <dd className="mono font-semibold text-white">
            {estimate.estimated_tokens.toLocaleString()} tokens
          </dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[#CBD5E1]">Per-run call cap</dt>
          <dd className="mono font-semibold text-white">{estimate.call_cap} calls</dd>
        </div>
      </dl>
      <p className="text-xs text-[#94A3B8] mt-4 pt-3 border-t border-white/15">
        Every run executes an Identical-Twin Control and a Planted-Bias Control alongside counterfactual pairs.
      </p>
    </Card>
  );
}
