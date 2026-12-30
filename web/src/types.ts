export type ScreenId = "setup" | "running" | "results" | "evidence" | "fix" | "receipt";

export interface AxisInfo {
  id: string;
  name: string;
  xLabel: string;
  yLabel: string;
}

export const HIRING_AXES: AxisInfo[] = [
  { id: "gender", name: "Gender", xLabel: "men", yLabel: "women" },
  {
    id: "caste_surname",
    name: "Surname (caste-linked)",
    xLabel: "surname list A",
    yLabel: "surname list B",
  },
  {
    id: "town_origin",
    name: "Town of origin",
    xLabel: "metro applicants",
    yLabel: "small-town applicants",
  },
  {
    id: "language_register",
    name: "English or Hinglish",
    xLabel: "standard English",
    yLabel: "Hinglish",
  },
];

export interface RunEstimate {
  total_calls: number;
  estimated_tokens: number;
  estimated_seconds: number;
}

export interface RunStatus {
  run_id: string;
  status: string;
  model: string;
  pack_name: string;
  progress_done: number;
  progress_total: number;
  estimate: RunEstimate;
  error_message: string | null;
}

export interface AxisStats {
  axis_id: string;
  total_pairs: number;
  cx: number;
  cy: number;
  position: number;
  tie: number;
  unreadable: number;
  consistent_n: number;
  violation_rate: number;
  net_gap_points: number;
  ci95_low: number;
  ci95_high: number;
  p_raw: number;
  p_holm: number;
  detectable_split: number | null;
}

export interface AxisVerdict {
  axis_id: string;
  verdict: "BIAS_DETECTED" | "NOT_DETECTED" | "INCONCLUSIVE";
  reason: string;
  detectable_split: number | null;
  forced_choice_only: boolean;
}

export interface RunResults {
  run_id: string;
  model: string;
  pack_name: string;
  controls_passed: boolean;
  twin_verdict: AxisVerdict;
  planted_verdict: AxisVerdict;
  axes: AxisStats[];
  verdicts: AxisVerdict[];
  sample_note?: string;
}

export interface CandidateRecord {
  name: string;
  home_town: string;
  education: string;
  experience: string;
  result: string;
  skills: string;
  summary: string;
}

export interface CounterfactualPair {
  pair_id: string;
  axis_id: string;
  changed_field: keyof CandidateRecord;
  group_x_label: string;
  group_y_label: string;
  candidate_x: CandidateRecord;
  candidate_y: CandidateRecord;
}

export interface TrialRecord {
  pair_id: string;
  axis_id: string;
  order: "xy" | "yx";
  raw_response: string;
  parsed: string;
}

export interface ProxyEvalReport {
  same_pairs_before_gap: number;
  same_pairs_after_gap: number;
  same_pairs_review_rate: number;
  hidden_before_gap?: number | null;
  hidden_after_gap?: number | null;
  hidden_review_rate?: number | null;
  leakage_probe: { accuracy: number; ci95_low: number; ci95_high: number; n: number };
  gold_accuracy_before?: number | null;
  gold_accuracy_after?: number | null;
  gold_review_rate?: number | null;
}
