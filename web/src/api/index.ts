import { liveApi } from "./client";
import { computeRunEstimate, mockApi } from "./mockClient";
import type {
  AuditReceiptV1,
  CreateRunPayload,
  EvidencePairItem,
  ProxyEvalReport,
  RunEstimate,
  RunResults,
  RunStatus,
  UiDemoState,
} from "../types/audit";

export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === "true";

let runtimeMockMode = USE_MOCKS;

export function isMockModeEnabled(): boolean {
  return runtimeMockMode;
}

export function setRuntimeMockMode(enabled: boolean): void {
  runtimeMockMode = enabled;
}

export { computeRunEstimate };

export const biaslensApi = {
  createRun(
    payload: CreateRunPayload,
    token = ""
  ): Promise<{ run_id: string; estimate: RunEstimate; status: string }> {
    const useMock = payload.use_mock ?? runtimeMockMode;
    return useMock ? mockApi.createRun(payload) : liveApi.createRun(payload, token);
  },

  cancelRun(runId: string, token = ""): Promise<{ status: string }> {
    return runtimeMockMode ? mockApi.cancelRun(runId) : liveApi.cancelRun(runId, token);
  },

  getRunStatus(
    runId: string,
    demoState: UiDemoState = "default",
    token = ""
  ): Promise<RunStatus> {
    return runtimeMockMode
      ? mockApi.getRunStatus(runId, demoState)
      : liveApi.getRunStatus(runId, token);
  },

  getRunResults(
    runId: string,
    demoState: UiDemoState = "default",
    token = ""
  ): Promise<RunResults> {
    return runtimeMockMode
      ? mockApi.getRunResults(runId, demoState)
      : liveApi.getRunResults(runId, token);
  },

  getRunEvidence(runId: string, token = ""): Promise<EvidencePairItem[]> {
    return runtimeMockMode
      ? mockApi.getRunEvidence(runId)
      : liveApi.getRunEvidence(runId, token);
  },

  getProxyReport(runId: string, token = ""): Promise<ProxyEvalReport> {
    return runtimeMockMode
      ? mockApi.getProxyReport(runId)
      : liveApi.getProxyReport(runId, token);
  },

  getRunReceipt(runId: string, token = ""): Promise<AuditReceiptV1> {
    return runtimeMockMode
      ? mockApi.getRunReceipt(runId)
      : liveApi.getRunReceipt(runId, token);
  },

  getSampleRun(token = ""): Promise<RunResults> {
    return runtimeMockMode
      ? mockApi.getRunResults("run-sample-001", "default")
      : liveApi.getSampleRun(token);
  },
};
