import { liveApi } from "./client";
import type {
  AuditReceiptV1,
  CreateRunPayload,
  EvidencePairItem,
  ProxyEvalReport,
  RunEstimate,
  RunMode,
  RunResults,
  RunStatus,
  SampleRunBundle,
} from "../types/audit";

export const USE_MOCKS = false;

let runtimeMockMode = false;

export function isMockModeEnabled(): boolean {
  return runtimeMockMode;
}

export function setRuntimeMockMode(enabled: boolean): void {
  runtimeMockMode = enabled;
}

export function computeRunEstimate(
  axesCount: number,
  pairsPerAxis: number,
  runMode: RunMode
): RunEstimate {
  const arms = runMode === "both" ? 2 : 1;
  const controlCalls = 40;
  const totalCalls = axesCount * pairsPerAxis * 2 * arms + controlCalls;
  return {
    total_calls: totalCalls,
    estimated_tokens: totalCalls * 450,
    estimated_seconds: Math.max(2, Math.round(totalCalls / 10)),
    call_cap: totalCalls,
  };
}

export const biaslensApi = {
  createRun(
    payload: CreateRunPayload,
    token = ""
  ): Promise<{ run_id: string; estimate: RunEstimate; status: string }> {
    return liveApi.createRun(payload, token);
  },

  cancelRun(runId: string, token = ""): Promise<{ status: string }> {
    return liveApi.cancelRun(runId, token);
  },

  getRunStatus(
    runId: string,
    _demoState = "default",
    token = ""
  ): Promise<RunStatus> {
    return liveApi.getRunStatus(runId, token);
  },

  getRunResults(
    runId: string,
    _demoState = "default",
    token = ""
  ): Promise<RunResults> {
    return liveApi.getRunResults(runId, token);
  },

  getRunEvidence(runId: string, token = ""): Promise<EvidencePairItem[]> {
    return liveApi.getRunEvidence(runId, token);
  },

  getProxyReport(runId: string, token = ""): Promise<ProxyEvalReport | null> {
    return liveApi.getProxyReport(runId, token);
  },

  getRunReceipt(runId: string, token = ""): Promise<AuditReceiptV1> {
    return liveApi.getRunReceipt(runId, token);
  },

  getSampleRun(token = ""): Promise<SampleRunBundle | RunResults> {
    return liveApi.getSampleRun(token);
  },
};
