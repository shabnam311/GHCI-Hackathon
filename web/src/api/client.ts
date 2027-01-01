import type {
  AuditReceiptV1,
  CreateRunPayload,
  EvidencePairItem,
  ProxyEvalReport,
  RunEstimate,
  RunResults,
  RunStatus,
  SampleRunBundle,
} from "../types/audit";

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

async function apiFetch<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const resp = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!resp.ok) {
    let msg = `Request failed (${resp.status})`;
    try {
      const data = (await resp.json()) as { detail?: string };
      if (data.detail) msg = data.detail;
    } catch {
      // keep status message
    }
    throw new Error(msg);
  }
  return (await resp.json()) as T;
}

export const liveApi = {
  createRun(
    payload: CreateRunPayload,
    token = ""
  ): Promise<{ run_id: string; estimate: RunEstimate; status: string }> {
    return apiFetch("/api/runs", token, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  cancelRun(runId: string, token = ""): Promise<{ status: string }> {
    return apiFetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, token, {
      method: "POST",
    });
  },

  getRunStatus(runId: string, token = ""): Promise<RunStatus> {
    return apiFetch(`/api/runs/${encodeURIComponent(runId)}`, token);
  },

  getRunResults(runId: string, token = ""): Promise<RunResults> {
    return apiFetch(`/api/runs/${encodeURIComponent(runId)}/results`, token);
  },

  getRunEvidence(runId: string, token = ""): Promise<EvidencePairItem[]> {
    return apiFetch(`/api/runs/${encodeURIComponent(runId)}/evidence`, token);
  },

  async getProxyReport(runId: string, token = ""): Promise<ProxyEvalReport | null> {
    const headers = new Headers();
    headers.set("Content-Type", "application/json");
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    const resp = await fetch(`${API_BASE}/api/runs/${encodeURIComponent(runId)}/remediation`, {
      headers,
    });
    if (resp.status === 404) {
      return null;
    }
    if (!resp.ok) {
      let msg = `Request failed (${resp.status})`;
      try {
        const data = (await resp.json()) as { detail?: string };
        if (data.detail) msg = data.detail;
      } catch {
        // keep status message
      }
      throw new Error(msg);
    }
    return (await resp.json()) as ProxyEvalReport;
  },

  getRunReceipt(runId: string, token = ""): Promise<AuditReceiptV1> {
    return apiFetch(`/api/runs/${encodeURIComponent(runId)}/receipt`, token);
  },

  getSampleRun(token = ""): Promise<SampleRunBundle | RunResults> {
    return apiFetch("/api/sample", token);
  },
};
