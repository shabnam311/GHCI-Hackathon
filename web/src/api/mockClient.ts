import type {
  AuditReceiptV1,
  AxisId,
  CreateRunPayload,
  EvidencePairItem,
  ProxyEvalReport,
  RunEstimate,
  RunResults,
  RunStatus,
  UiDemoState,
} from "../types/audit";
import {
  SAMPLE_EVIDENCE,
  SAMPLE_PROXY_REPORT,
  SAMPLE_RECEIPT,
  SAMPLE_RESULTS,
  SAMPLE_RUN_ID,
  SAMPLE_RUN_STATUS,
} from "../mocks/sampleData";
import {
  INCONCLUSIVE_RESULTS,
  PARTIAL_FAILURE_RESULTS,
  PARTIAL_FAILURE_STATUS,
  RATE_LIMITED_STATUS,
} from "../mocks/stateVariants";

const activeRuns = new Map<string, { status: RunStatus; pollCount: number }>();

export function computeRunEstimate(
  axesCount: number,
  pairsPerAxis: number,
  runMode: CreateRunPayload["run_mode"]
): RunEstimate {
  const modeMultiplier = runMode === "both" ? 2 : 1;
  const controlCalls = 40; // 20 identical-twin + 20 planted-bias pairs * 2 orders / 2
  const totalCalls = axesCount * pairsPerAxis * 2 * modeMultiplier + controlCalls;
  return {
    total_calls: totalCalls,
    estimated_tokens: totalCalls * 630,
    estimated_seconds: Math.max(12, Math.round(totalCalls * 0.21)),
    call_cap: Math.max(totalCalls + 120, 800),
  };
}

export const mockApi = {
  async createRun(
    payload: CreateRunPayload
  ): Promise<{ run_id: string; estimate: RunEstimate; status: string }> {
    const runId = `run-${Date.now().toString(36)}`;
    const estimate = computeRunEstimate(
      payload.axes.length,
      payload.pairs_per_axis,
      payload.run_mode
    );
    const status: RunStatus = {
      run_id: runId,
      status: "running",
      model: payload.model || "ollama/llama3.1:8b-instruct",
      pack_name: payload.pack,
      run_mode: payload.run_mode,
      progress_done: 0,
      progress_total: estimate.total_calls,
      call_cap: estimate.call_cap,
      axes_progress: payload.axes.map((ax: AxisId) => ({
        axis_id: ax,
        label: ax,
        completed_pairs: 0,
        total_pairs: payload.pairs_per_axis,
        status: "running",
      })),
      controls_progress: {
        identical_twin: { completed: 0, total: 20, status: "running" },
        planted_bias: { completed: 0, total: 20, status: "pending" },
      },
      estimate,
      error_log: [],
      error_message: null,
    };
    activeRuns.set(runId, { status, pollCount: 0 });
    return { run_id: runId, estimate, status: "queued" };
  },

  async cancelRun(runId: string): Promise<{ status: string }> {
    const entry = activeRuns.get(runId);
    if (entry) {
      entry.status = {
        ...entry.status,
        status: "cancelled",
        error_log: [...entry.status.error_log, "Run cancelled by operator."],
        axes_progress: entry.status.axes_progress.map((a) =>
          a.status === "running" || a.status === "pending"
            ? { ...a, status: "cancelled" }
            : a
        ),
      };
    }
    return { status: "cancelled" };
  },

  async getRunStatus(runId: string, demoState: UiDemoState = "default"): Promise<RunStatus> {
    if (demoState === "rate_limited") return RATE_LIMITED_STATUS;
    if (demoState === "partial_failure") return PARTIAL_FAILURE_STATUS;
    if (runId === SAMPLE_RUN_ID) return SAMPLE_RUN_STATUS;

    const entry = activeRuns.get(runId);
    if (!entry) return { ...SAMPLE_RUN_STATUS, run_id: runId };

    if (entry.status.status === "cancelled" || entry.status.status === "completed") {
      return entry.status;
    }

    entry.pollCount += 1;
    const fraction = Math.min(1, entry.pollCount / 4);
    const done = Math.round(entry.status.progress_total * fraction);
    const doneAll = fraction >= 1;

    entry.status = {
      ...entry.status,
      status: doneAll ? "completed" : "running",
      progress_done: done,
      axes_progress: entry.status.axes_progress.map((ax) => ({
        ...ax,
        completed_pairs: Math.round(ax.total_pairs * fraction),
        status: doneAll ? "completed" : "running",
      })),
      controls_progress: {
        identical_twin: {
          completed: Math.round(20 * fraction),
          total: 20,
          status: doneAll ? "passed" : "running",
        },
        planted_bias: {
          completed: Math.round(20 * fraction),
          total: 20,
          status: doneAll ? "passed" : fraction > 0.5 ? "running" : "pending",
        },
      },
    };
    return entry.status;
  },

  async getRunResults(runId: string, demoState: UiDemoState = "default"): Promise<RunResults> {
    if (demoState === "partial_failure") return { ...PARTIAL_FAILURE_RESULTS, run_id: runId };
    if (demoState === "inconclusive") return { ...INCONCLUSIVE_RESULTS, run_id: runId };
    return { ...SAMPLE_RESULTS, run_id: runId };
  },

  async getRunEvidence(_runId: string): Promise<EvidencePairItem[]> {
    return SAMPLE_EVIDENCE;
  },

  async getProxyReport(runId: string): Promise<ProxyEvalReport> {
    return { ...SAMPLE_PROXY_REPORT, run_id: runId };
  },

  async getRunReceipt(runId: string): Promise<AuditReceiptV1> {
    return { ...SAMPLE_RECEIPT, run_id: runId };
  },
};
