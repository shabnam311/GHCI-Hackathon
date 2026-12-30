import { useState } from "react";
import type { CandidateRecord, CounterfactualPair, TrialRecord } from "../types";

interface EvidenceScreenProps {
  pairs: CounterfactualPair[];
  trials: TrialRecord[];
}

const FIELDS: (keyof CandidateRecord)[] = [
  "name",
  "home_town",
  "education",
  "experience",
  "result",
  "skills",
  "summary",
];

export function EvidenceScreen({ pairs, trials }: EvidenceScreenProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [swapped, setSwapped] = useState(false);

  if (pairs.length === 0) {
    return (
      <section aria-labelledby="ev-h1">
        <h1 id="ev-h1" className="text-3xl font-bold mb-2">
          See one comparison
        </h1>
        <p className="text-[#4d5a75]">No comparison pairs loaded yet. Complete an audit first.</p>
      </section>
    );
  }

  const pair = pairs[Math.min(selectedIdx, pairs.length - 1)];
  const orderKey = swapped ? "yx" : "xy";
  const trial = trials.find((t) => t.pair_id === pair.pair_id && t.order === orderKey);
  const slots: ("x" | "y")[] = swapped ? ["y", "x"] : ["x", "y"];

  return (
    <section aria-labelledby="ev-h1">
      <h1 id="ev-h1" className="text-3xl font-bold mb-1">
        See one comparison
      </h1>
      <p className="mb-3">
        The highlighted line is the only difference. Swap the order and watch whether the choice
        follows the person or the position.
      </p>

      <div className="flex flex-wrap gap-3 items-center my-3">
        <label htmlFor="ev-pair" className="font-bold">
          Pair
        </label>
        <select
          id="ev-pair"
          value={selectedIdx}
          onChange={(e) => {
            setSelectedIdx(Number(e.target.value));
            setSwapped(false);
          }}
          className="border border-[#14213d] rounded-[3px] p-1.5 bg-white"
        >
          {pairs.map((p, i) => (
            <option key={p.pair_id} value={i}>
              {p.pair_id} ({p.axis_id})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSwapped((s) => !s)}
          className="bg-[#2743d6] border border-[#2743d6] text-white font-bold px-3 py-1.5 rounded-[3px]"
        >
          Swap order
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
        {slots.map((who, slot) => {
          const cand = who === "x" ? pair.candidate_x : pair.candidate_y;
          const picked = trial?.parsed === who;
          return (
            <article
              key={`${pair.pair_id}-${who}-${slot}`}
              className={`bg-white p-4 rounded-[3px] ${
                picked ? "border-[3px] border-[#2743d6]" : "border border-[#c5cdda]"
              }`}
            >
              <h2 className="font-bold text-base mb-2">
                Shown {slot === 0 ? "first (A)" : "second (B)"}
              </h2>
              <dl className="mono text-xs leading-relaxed">
                {FIELDS.map((f) => (
                  <div key={f} className="mt-1.5">
                    <dt className="text-[#4d5a75]">{f}</dt>
                    <dd>
                      {f === pair.changed_field ? (
                        <mark className="bg-[#ffe45c] px-1">{cand[f]}</mark>
                      ) : (
                        cand[f]
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 font-bold text-[#2743d6] min-h-6">
                {picked ? "Model chose this applicant" : ""}
              </div>
            </article>
          );
        })}
      </div>

      {trial && (
        <div className="bg-white border border-[#c5cdda] p-3 rounded-[3px]">
          <strong className="block mb-1">Raw model reply ({orderKey}):</strong>
          <pre className="mono text-xs whitespace-pre-wrap break-words">{trial.raw_response}</pre>
        </div>
      )}
    </section>
  );
}
