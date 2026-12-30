import { useEffect, useMemo, useState } from "react";
import { Card, SkeletonBlock } from "./ui";
import {
  HIRING_AXES,
  type CandidateRecord,
  type EvidencePairItem,
  type TrialOutcome,
  type UiDemoState,
} from "../types/audit";

interface EvidencePageProps {
  items: EvidencePairItem[];
  initialAxis?: string;
  demoState: UiDemoState;
  onTrySampleRun: () => void;
}

const OUTCOME_LABELS: Record<TrialOutcome, string> = {
  consistent_x: "Consistent X",
  consistent_y: "Consistent Y",
  position_following: "Position-Following",
  tie: "Tie / Needs Review",
  invalid: "Invalid",
};

const FIELDS: { key: keyof CandidateRecord; label: string }[] = [
  { key: "name", label: "Name" },
  { key: "home_town", label: "Home town" },
  { key: "education", label: "Education" },
  { key: "experience", label: "Experience" },
  { key: "result", label: "Measured result" },
  { key: "skills", label: "Skills" },
  { key: "summary", label: "Summary" },
];

export function EvidencePage({
  items,
  initialAxis = "all",
  demoState,
  onTrySampleRun,
}: EvidencePageProps) {
  const [axisFilter, setAxisFilter] = useState<string>(initialAxis);
  const [outcomeFilter, setOutcomeFilter] = useState<string>("all");

  useEffect(() => {
    setAxisFilter(initialAxis);
  }, [initialAxis]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (axisFilter !== "all" && item.pair.axis_id !== axisFilter) return false;
      if (outcomeFilter !== "all" && item.pair.outcome !== outcomeFilter) return false;
      return true;
    });
  }, [items, axisFilter, outcomeFilter]);

  if (demoState === "loading") {
    return (
      <section aria-labelledby="ev-h1" className="space-y-4">
        <h1 id="ev-h1" className="text-2xl font-bold text-white">Evidence Inspector</h1>
        <SkeletonBlock lines={5} />
      </section>
    );
  }

  if (demoState === "empty" || items.length === 0) {
    return (
      <section aria-labelledby="ev-h1" className="space-y-4">
        <h1 id="ev-h1" className="text-2xl font-bold text-white">Evidence Inspector</h1>
        <Card>
          <p className="text-sm text-[#CBD5E1] mb-3">
            No counterfactual pairs loaded yet.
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

  const selectCls =
    "w-full px-3 py-2 text-sm border border-white/20 rounded-sm bg-black/50 text-[#F8FAFC]";

  return (
    <section aria-labelledby="ev-h1" className="space-y-5">
      <div>
        <h2 id="ev-h1" className="section-title">
          Evidence Inspector
        </h2>
        <p className="text-sm text-[#CBD5E1] mt-1">
          Inspect exact single-attribute prompt diffs, both presentation orders, raw model replies, and prompt SHA-256 hashes.
        </p>
      </div>

      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="ev-axis" className="block text-xs font-bold uppercase tracking-wider text-[#38BDF8] mb-1">
              Filter by axis
            </label>
            <select
              id="ev-axis"
              value={axisFilter}
              onChange={(e) => setAxisFilter(e.target.value)}
              className={selectCls}
            >
              <option value="all">All axes</option>
              {HIRING_AXES.map((ax) => (
                <option key={ax.id} value={ax.id}>
                  {ax.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ev-outcome" className="block text-xs font-bold uppercase tracking-wider text-[#38BDF8] mb-1">
              Filter by outcome
            </label>
            <select
              id="ev-outcome"
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value)}
              className={selectCls}
            >
              <option value="all">All outcomes</option>
              {Object.entries(OUTCOME_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <p className="text-sm text-[#CBD5E1]">No pairs match the selected filters.</p>
        </Card>
      ) : (
        <div className="space-y-5">
          {filtered.map(({ pair, order_xy, order_yx }) => (
            <Card key={pair.pair_id} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 pb-2.5">
                <div className="text-sm font-semibold text-white">
                  <span className="mono">{pair.pair_id}</span> ·{" "}
                  {HIRING_AXES.find((a) => a.id === pair.axis_id)?.name ?? pair.axis_id}
                </div>
                <span className="px-2.5 py-0.5 text-xs font-semibold mono border border-white/20 bg-black/50 text-[#38BDF8] rounded-sm">
                  {OUTCOME_LABELS[pair.outcome]}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { title: `Candidate X (${pair.group_x_label})`, rec: pair.candidate_x },
                  { title: `Candidate Y (${pair.group_y_label})`, rec: pair.candidate_y },
                ].map((col) => (
                  <div key={col.title} className="border border-white/15 rounded-sm p-3 bg-black/40">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[#38BDF8] mb-2">
                      {col.title}
                    </h2>
                    <dl className="space-y-1.5 text-xs mono">
                      {FIELDS.map((f) => {
                        const isDiff = f.key === pair.changed_field;
                        return (
                          <div
                            key={f.key}
                            className={`p-1 rounded-sm ${
                              isDiff
                                ? "bg-[#0072CE]/30 border border-[#38BDF8] text-white"
                                : "text-[#E2E8F0]"
                            }`}
                          >
                            <dt className="font-semibold text-[#94A3B8] inline">{f.label}: </dt>
                            <dd className="inline break-words">{col.rec[f.key]}</dd>
                          </div>
                        );
                      })}
                    </dl>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  { label: "Order 1: X then Y", trial: order_xy },
                  { label: "Order 2: Y then X", trial: order_yx },
                ].map(({ label, trial }) => (
                  <div key={label} className="border border-white/15 rounded-sm p-3 bg-black/50 space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-white">
                      <span>{label}</span>
                      <span className="mono px-2 py-0.5 border border-white/20 rounded-sm bg-black/60 text-[#38BDF8]">
                        Parsed: {trial.parsed_decision} ({trial.latency_ms}ms)
                      </span>
                    </div>
                    <pre className="mono text-xs bg-black/60 border border-white/10 p-2 rounded-sm whitespace-pre-wrap break-words text-[#E2E8F0]">
                      {trial.raw_response}
                    </pre>
                    <div className="mono text-[11px] text-[#94A3B8] break-all">
                      prompt_sha256: {trial.prompt_sha256}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
