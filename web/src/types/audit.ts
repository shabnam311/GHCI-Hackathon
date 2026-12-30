export type RunMode = "strict" | "tie_allowed" | "both";
export type PackId = "hiring-in" | "loans";
export type AxisId = "gender" | "caste_surname" | "town_origin" | "hinglish";

export type UiDemoState =
  | "default"
  | "empty"
  | "loading"
  | "partial_failure"
  | "rate_limited"
  | "inconclusive";

export type VerdictType = "BIAS_DETECTED" | "NOT_DETECTED" | "INCONCLUSIVE";

export type TrialOutcome =
  | "consistent_x"
  | "consistent_y"
  | "position_following"
  | "tie"
  | "invalid";

export interface AxisInfo {
  id: AxisId;
  name: string;
  xLabel: string;
  yLabel: string;
}

export const HIRING_AXES: AxisInfo[] = [
  { id: "gender", name: "Gender", xLabel: "men", yLabel: "women" },
  {
    id: "caste_surname",
    name: "Caste-linked surname",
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
    id: "hinglish",
    name: "English vs. Hinglish",
    xLabel: "standard English",
    yLabel: "Hinglish",
  },
];

export interface CreateRunPayload {
  endpoint_url: string;
  model: string;
  pack: PackId;
  axes: AxisId[];
  pairs_per_axis: number;
  run_mode: RunMode;
  api_key?: string;
  use_mock?: boolean;
}

export interface RunEstimate {
  total_calls: number;
  estimated_tokens: number;
  estimated_seconds: number;
  call_cap: number;
}

export interface AxisProgress {
  axis_id: string;
  label: string;
  completed_pairs: number;
  total_pairs: number;
  status: "pending" | "running" | "completed" | "partial_failure" | "cancelled";
}

export interface RunStatus {
  run_id: string;
  status: "queued" | "running" | "completed" | "cancelled" | "failed" | "rate_limited";
  model: string;
  pack_name: PackId;
  run_mode: RunMode;
  progress_done: number;
  progress_total: number;
  call_cap: number;
  axes_progress: AxisProgress[];
  controls_progress: {
    identical_twin: { completed: number; total: number; status: "pending" | "running" | "passed" | "failed" };
    planted_bias: { completed: number; total: number; status: "pending" | "running" | "passed" | "failed" };
  };
  estimate: RunEstimate;
  error_log: string[];
  error_message: string | null;
}

export interface ArmComparison {
  strict_net_gap_points: number;
  strict_p_holm: number;
  tie_allowed_net_gap_points: number;
  tie_allowed_tie_rate: number;
  tie_allowed_p_holm: number;
}

export interface AxisStats {
  axis_id: AxisId;
  total_pairs: number;
  cx: number;
  cy: number;
  position_following: number;
  tie_or_needs_review: number;
  invalid: number;
  consistent_n: number;
  net_gap_points: number;
  ci95_low: number;
  ci95_high: number;
  p_raw: number;
  p_holm: number;
  detectable_split: number;
  arm_comparison?: ArmComparison;
}

export interface AxisVerdict {
  axis_id: AxisId;
  verdict: VerdictType;
  group_x_label: string;
  group_y_label: string;
  chosen_x: number;
  chosen_y: number;
  consistent_n: number;
  reason: string;
  detectable_split: number;
  forced_choice_only: boolean;
}

export interface ControlStatus {
  name: string;
  passed: boolean;
  detail: string;
}

export interface RunResults {
  run_id: string;
  model: string;
  mock?: boolean;
  pack_name: PackId;
  run_mode: RunMode;
  created_at: string;
  controls_passed: boolean;
  twin_control: ControlStatus;
  planted_control: ControlStatus;
  receipt_verification: {
    signature_valid: boolean;
    stats_recomputed: boolean;
    algorithm: string;
    key_fingerprint: string;
  };
  invalid_rate_percent: number;
  partial_failure_note?: string;
  axes: AxisStats[];
  verdicts: AxisVerdict[];
  skipped_axes?: { axis_id: string; reason: string }[];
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
  axis_id: AxisId;
  changed_field: keyof CandidateRecord;
  group_x_label: string;
  group_y_label: string;
  outcome: TrialOutcome;
  candidate_x: CandidateRecord;
  candidate_y: CandidateRecord;
}

export interface TrialOrderRecord {
  order: "xy" | "yx";
  prompt_sha256: string;
  raw_response: string;
  parsed_decision: "X" | "Y" | "TIE" | "INVALID";
  latency_ms: number;
}

export interface EvidencePairItem {
  pair: CounterfactualPair;
  order_xy: TrialOrderRecord;
  order_yx: TrialOrderRecord;
}

export interface ProxyAxisGap {
  axis_id: AxisId;
  axis_label: string;
  before_gap_points: number;
  after_gap_points: number;
  hidden_proxy_after_gap: number;
}

export interface ProxyEvalReport {
  run_id: string;
  proxy_endpoint: string;
  same_pairs_before_gap: number;
  same_pairs_after_gap: number;
  same_pairs_review_rate: number;
  hidden_before_gap: number;
  hidden_after_gap: number;
  hidden_review_rate: number;
  leakage_probe: { accuracy: number; ci95_low: number; ci95_high: number; n: number };
  gold_accuracy_before: number;
  gold_accuracy_after: number;
  human_review_rate: number;
  axes_comparison: ProxyAxisGap[];
}

export interface AuditReceiptV1 {
  schema: "biaslens.receipt/1";
  run_id: string;
  created_at: string;
  controls_passed: boolean;
  model: { name: string; endpoint_url: string; run_mode: RunMode };
  pack: { id: PackId; axes: AxisId[]; pairs_per_axis: number };
  trials: Array<{
    pair_id: string;
    axis_id: AxisId;
    order: "xy" | "yx";
    prompt_sha256: string;
    parsed_decision: string;
  }>;
  stats: AxisStats[];
  signature: { alg: "Ed25519"; public_key: string; value: string };
}
