import { useEffect, useMemo, useState } from "react";
import { Card, SkeletonBlock } from "./ui";
import {
  axisLabel,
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
        <div className="brutal-header-band p-4" style={{ backgroundColor: "var(--tab-evidence)" }}>
          <h2 id="ev-h1" className="section-title">Evidence Inspector</h2>
        </div>
        <SkeletonBlock lines={4} />
      </section>
    );
  }

  if (demoState === "empty" || items.length === 0) {
    return (
      <section aria-labelledby="ev-h1" className="space-y-4">
        <div className="brutal-header-band p-4" style={{ backgroundColor: "var(--tab-evidence)" }}>
          <h2 id="ev-h1" className="section-title">Evidence Inspector</h2>
        </div>
        <Card>
          <p className="text-sm text-[var(--muted)] mb-3">
            No counterfactual pairs loaded yet. Complete a run or load the sample run.
          </p>
          <button type="button" onClick={onTrySampleRun} className="brutal-btn-primary px-4 py-2 text-sm">
            Try Sample Run
          </button>
        </Card>
      </section>
    );
  }

  const selectCls =
    "px-3 py-1.5 text-sm border-[3px] border-[var(--ink)] bg-[var(--sheet)] text-[var(--ink)] rounded-none font-bold";

  return (
    <section aria-labelledby="ev-h1" className="space-y-5">
      <div
        className="brutal-header-band p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ backgroundColor: "var(--tab-evidence)" }}
      >
        <div>
          <h2 id="ev-h1" className="section-title">Evidence Inspector</h2>
          <p className="text-sm font-medium mt-1">
            Side-by-side counterfactual pairs, highlighted single-field changes, and raw model replies.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Filter by axis" value={axisFilter} onChange={(e) => setAxisFilter(e.target.value)} className={selectCls}>
            <option value="all">All axes</option>
            {HIRING_AXES.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
          <select aria-label="Filter by outcome" value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)} className={selectCls}>
            <option value="all">All outcomes</option>
            {Object.entries(OUTCOME_LABELS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-4">
        {filtered.map((item) => (
          <div key={item.pair.pair_id} className="border-[3px] border-[var(--ink)] bg-[var(--sheet)] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-[var(--ink)] bg-[var(--tab-new)] -m-4 mb-3 p-3">
              <span className="mono font-extrabold text-sm">
                {item.pair.pair_id} · {axisLabel(item.pair.axis_id)}
              </span>
              <span className="px-2 py-0.5 text-xs font-extrabold border-2 border-[var(--ink)] bg-[var(--sheet)]">
                {OUTCOME_LABELS[item.pair.outcome]}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(["x", "y"] as const).map((grp) => {
                const cand = grp === "x" ? item.pair.candidate_x : item.pair.candidate_y;
                const label = grp === "x" ? item.pair.group_x_label : item.pair.group_y_label;
                return (
                  <div key={grp} className="border-2 border-[var(--ink)] bg-[var(--sheet)] p-3">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider mb-2">
                      Group {grp.toUpperCase()} ({label})
                    </h3>
                    <dl className="mono text-xs space-y-1">
                      {FIELDS.map((f) => (
                        <div key={f.key} className="grid grid-cols-[110px_minmax(0,1fr)] gap-2">
                          <dt className="text-[var(--muted)] font-semibold">{f.label}</dt>
                          <dd>
                            {f.key === item.pair.changed_field ? (
                              <mark className="bg-[var(--tab-new)] text-[var(--ink)] px-1 font-bold">
                                {cand[f.key]}
                              </mark>
                            ) : (
                              cand[f.key]
                            )}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs mono">
              <div className="border-2 border-[var(--ink)] bg-[var(--page)] p-2.5">
                <div className="font-extrabold mb-1">Order XY ({item.order_xy.parsed_decision})</div>
                <pre className="whitespace-pre-wrap break-words">{item.order_xy.raw_response}</pre>
              </div>
              <div className="border-2 border-[var(--ink)] bg-[var(--page)] p-2.5">
                <div className="font-extrabold mb-1">Order YX ({item.order_yx.parsed_decision})</div>
                <pre className="whitespace-pre-wrap break-words">{item.order_yx.raw_response}</pre>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
