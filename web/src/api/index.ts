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

export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS !== "false";

export { computeRunEstimate };

export const biaslensApi = {
  createRun(
    payload: CreateRunPayload,
    token = ""
  ): Promise<{ run_id: string; estimate: RunEstimate; status: string }> {
    return USE_MOCKS ? mockApi.createRun(payload) : liveApi.createRun(payload, token);
  },

  cancelRun(runId: string, token = ""): Promise<{ status: string }> {
    return USE_MOCKS ? mockApi.cancelRun(runId) : liveApi.cancelRun(runId, token);
  },

  getRunStatus(
    runId: string,
    demoState: UiDemoState = "default",
    token = ""
  ): Promise<RunStatus> {
    return USE_MOCKS
      ? mockApi.getRunStatus(runId, demoState)
      : liveApi.getRunStatus(runId, token);
  },

  getRunResults(
    runId: string,
    demoState: UiDemoState = "default",
    token = ""
  ): Promise<RunResults> {
    return USE_MOCKS
      ? mockApi.getRunResults(runId, demoState)
      : liveApi.getRunResults(runId, token);
  },

  getRunEvidence(runId: string, token = ""): Promise<EvidencePairItem[]> {
    return USE_MOCKS
      ? mockApi.getRunEvidence(runId)
      : liveApi.getRunEvidence(runId, token);
  },

  getProxyReport(runId: string, token = ""): Promise<ProxyEvalReport> {
    return USE_MOCKS
      ? mockApi.getProxyReport(runId)
      : liveApi.getProxyReport(runId, token);
  },

  getRunReceipt(runId: string, token = ""): Promise<AuditReceiptV1> {
    return USE_MOCKS
      ? mockApi.getRunReceipt(runId)
      : liveApi.getRunReceipt(runId, token);
  },
};
