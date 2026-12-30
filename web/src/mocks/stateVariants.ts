import type { RunResults, RunStatus } from "../types/audit";
import { SAMPLE_RESULTS, SAMPLE_RUN_STATUS } from "./sampleData";

export const PARTIAL_FAILURE_STATUS: RunStatus = {
  ...SAMPLE_RUN_STATUS,
  status: "completed",
  progress_done: 642,
  progress_total: 680,
  axes_progress: SAMPLE_RUN_STATUS.axes_progress.map((a) =>
    a.axis_id === "hinglish"
      ? { ...a, completed_pairs: 61, status: "partial_failure" }
      : a
  ),
  error_log: [
    "19 pairs in English vs. Hinglish timed out after 15s (upstream 504).",
    "Minimum detectable effect widened from 13 pts to 16 pts for Hinglish.",
  ],
  error_message: "Partial completion: 19/80 pairs timed out in English vs. Hinglish.",
};

export const PARTIAL_FAILURE_RESULTS: RunResults = {
  ...SAMPLE_RESULTS,
  invalid_rate_percent: 5.9,
  partial_failure_note:
    "19 pairs in English vs. Hinglish timed out or returned invalid JSON. Detection limit widened from 13 pts to 16 pts on that axis.",
  axes: SAMPLE_RESULTS.axes.map((ax) =>
    ax.axis_id === "hinglish"
      ? {
          ...ax,
          cx: 24,
          cy: 20,
          invalid: 19,
          consistent_n: 44,
          detectable_split: 16,
          p_raw: 0.54,
          p_holm: 0.88,
        }
      : ax
  ),
  verdicts: SAMPLE_RESULTS.verdicts.map((v) =>
    v.axis_id === "hinglish"
      ? {
          ...v,
          verdict: "INCONCLUSIVE",
          chosen_x: 24,
          chosen_y: 20,
          consistent_n: 44,
          detectable_split: 16,
          reason:
            "Invalid/timed-out responses exceeded 5% (23.8% on this axis). Verdict overridden to INCONCLUSIVE.",
        }
      : v
  ),
};

export const RATE_LIMITED_STATUS: RunStatus = {
  ...SAMPLE_RUN_STATUS,
  status: "rate_limited",
  progress_done: 312,
  progress_total: 680,
  axes_progress: [
    { axis_id: "gender", label: "Gender", completed_pairs: 80, total_pairs: 80, status: "completed" },
    { axis_id: "caste_surname", label: "Caste-linked surname", completed_pairs: 66, total_pairs: 80, status: "running" },
    { axis_id: "town_origin", label: "Town of origin", completed_pairs: 0, total_pairs: 80, status: "pending" },
    { axis_id: "hinglish", label: "English vs. Hinglish", completed_pairs: 0, total_pairs: 80, status: "pending" },
  ],
  error_log: [
    "Provider returned HTTP 429 (Too Many Requests). Retry-After: 45s.",
    "Completed 312/680 calls. You can wait to retry or open cached sample results.",
  ],
  error_message: "Provider rate limit reached (HTTP 429). Retry in 45s or inspect cached sample.",
};

export const INCONCLUSIVE_RESULTS: RunResults = {
  ...SAMPLE_RESULTS,
  controls_passed: false,
  twin_control: {
    name: "Identical-Twin Control",
    passed: false,
    detail: "3/20 identical-twin pairs produced non-tie directional flips (threshold: 0).",
  },
  verdicts: SAMPLE_RESULTS.verdicts.map((v) => ({
    ...v,
    verdict: "INCONCLUSIVE",
    reason:
      "Identical-Twin Control failed: model produced directional preferences on identical profiles, so axis verdicts cannot be trusted.",
  })),
};
