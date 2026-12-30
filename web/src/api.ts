import type {
  CounterfactualPair,
  RunEstimate,
  RunResults,
  RunStatus,
  TrialRecord,
} from "./types";

async function apiFetch<T>(path: string, token: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const resp = await fetch(path, { ...init, headers });
  if (!resp.ok) {
    let msg = `Request failed (${resp.status})`;
    try {
      const data = (await resp.json()) as { detail?: string };
      if (data.detail) msg = data.detail;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(msg);
  }
  return (await resp.json()) as T;
}

export function createRun(
  token: string,
  payload: {
    endpoint_url: string;
    model: string;
    pack: string;
    axes: string[];
    pairs_per_axis: number;
    api_key?: string;
    use_mock?: boolean;
    mock_bias_x?: number;
  }
): Promise<{ run_id: string; estimate: RunEstimate; status: string }> {
  return apiFetch("/api/runs", token, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function cancelRun(token: string, runId: string): Promise<{ status: string }> {
  return apiFetch(`/api/runs/${encodeURIComponent(runId)}/cancel`, token, {
    method: "POST",
  });
}

export function getRunStatus(token: string, runId: string): Promise<RunStatus> {
  return apiFetch(`/api/runs/${encodeURIComponent(runId)}`, token);
}

export function getRunResults(token: string, runId: string): Promise<RunResults> {
  return apiFetch(`/api/runs/${encodeURIComponent(runId)}/results`, token);
}

export function getRunTrials(
  token: string,
  runId: string,
  axis?: string,
  page = 1
): Promise<{ trials: TrialRecord[] }> {
  const params = new URLSearchParams({ page: String(page) });
  if (axis) params.set("axis", axis);
  return apiFetch(`/api/runs/${encodeURIComponent(runId)}/trials?${params}`, token);
}

export function getRunPairs(
  token: string,
  runId: string,
  axis?: string
): Promise<{ pairs: CounterfactualPair[] }> {
  const params = new URLSearchParams();
  if (axis) params.set("axis", axis);
  return apiFetch(`/api/runs/${encodeURIComponent(runId)}/pairs?${params}`, token);
}

export function getRunReceipt(
  token: string,
  runId: string
): Promise<Record<string, unknown>> {
  return apiFetch(`/api/runs/${encodeURIComponent(runId)}/receipt`, token);
}

export function getSampleRun(token: string): Promise<RunResults> {
  return apiFetch("/api/sample", token);
}
