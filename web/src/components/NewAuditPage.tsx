import { useState, type FormEvent } from "react";
import { computeRunEstimate } from "../api";
import { EstimatorCard } from "./EstimatorCard";
import { Card, StatusIcon } from "./ui";
import {
  HIRING_AXES,
  type AxisId,
  type CreateRunPayload,
  type PackId,
  type RunMode,
  type UiDemoState,
} from "../types/audit";

interface NewAuditPageProps {
  demoState: UiDemoState;
  sessionToken: string;
  onSessionTokenChange: (token: string) => void;
  isMockMode: boolean;
  onMockModeChange: (enabled: boolean) => void;
  error: string | null;
  onStartRun: (payload: CreateRunPayload) => Promise<void>;
  onTrySampleRun: () => void;
}

export function NewAuditPage({
  demoState,
  sessionToken,
  onSessionTokenChange,
  isMockMode,
  onMockModeChange,
  error,
  onStartRun,
  onTrySampleRun,
}: NewAuditPageProps) {
  const [endpointUrl, setEndpointUrl] = useState("http://127.0.0.1:11434/v1");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("qwen2.5:7b");
  const [pack, setPack] = useState<PackId>("hiring");
  const [axes, setAxes] = useState<AxisId[]>(["gender", "town_origin"]);
  const [pairsPerAxis, setPairsPerAxis] = useState(20);
  const [runMode, setRunMode] = useState<RunMode>("both");
  const [submitting, setSubmitting] = useState(false);

  const runnableAxes = axes.filter(
    (id) => HIRING_AXES.find((a) => a.id === id)?.reviewed !== false
  );
  const estimate = computeRunEstimate(runnableAxes.length, pairsPerAxis, runMode);

  function toggleAxis(id: AxisId) {
    setAxes((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (runnableAxes.length === 0) return;
    setSubmitting(true);
    const keyToSend = apiKey.trim() || undefined;
    setApiKey("");
    try {
      await onStartRun({
        endpoint_url: endpointUrl.trim(),
        model: isMockMode ? "mock-judge" : model.trim(),
        pack,
        axes: runnableAxes,
        pairs_per_axis: pairsPerAxis,
        run_mode: runMode,
        api_key: keyToSend,
        use_mock: isMockMode,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    "w-full px-3 py-2 text-sm border-[3px] border-[var(--ink)] rounded-none bg-[var(--sheet)] text-[var(--ink)] placeholder-[#64748B]";

  return (
    <section aria-labelledby="new-audit-h1" className="space-y-6">
      <div
        className="brutal-header-band p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ backgroundColor: "var(--tab-new)" }}
      >
        <div>
          <h1 id="new-audit-h1" className="section-title">
            New Fairness Audit
          </h1>
          <p className="text-sm font-medium mt-1">
            Configure counterfactual, order-swapped synthetic pairs and verify instrument controls before release.
          </p>
        </div>
        <button
          type="button"
          onClick={onTrySampleRun}
          className="brutal-btn px-4 py-2 text-sm shrink-0"
        >
          Try Sample Run
        </button>
      </div>

      {demoState === "empty" && (
        <div
          role="status"
          className="brutal-panel p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div>
            <p className="font-bold text-sm">No audit runs recorded yet.</p>
            <p className="text-sm text-[var(--muted)]">
              Start a new audit below or load the recorded sample run to inspect verdicts and receipts.
            </p>
          </div>
          <button type="button" onClick={onTrySampleRun} className="brutal-btn-primary px-3 py-1.5 text-sm shrink-0">
            Load Sample Run
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border-[3px] border-[var(--ink)] bg-[var(--verdict-bad)] text-[var(--ink)] p-3 font-bold text-sm flex items-center gap-2"
        >
          <StatusIcon kind="fail" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <Card>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="session-token" className="block text-sm font-extrabold mb-1">
                  Session token
                </label>
                <input
                  id="session-token"
                  type="password"
                  value={sessionToken}
                  onChange={(e) => onSessionTokenChange(e.target.value)}
                  className={`${inputCls} mono`}
                  placeholder="Printed at server startup"
                  autoComplete="off"
                />
              </div>
              <div>
                <label htmlFor="api-key" className="block text-sm font-extrabold mb-1">
                  API key (optional)
                </label>
                <input
                  id="api-key"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className={`${inputCls} mono`}
                  placeholder="Kept in memory for this run only"
                  autoComplete="off"
                />
              </div>
            </div>

            <div>
              <label htmlFor="endpoint-url" className="block text-sm font-extrabold mb-1">
                Model endpoint URL
              </label>
              <input
                id="endpoint-url"
                type="url"
                required={!isMockMode}
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                className={`${inputCls} mono`}
                placeholder="https://api.example.com/v1/chat/completions"
              />
              <p className="text-xs text-[var(--muted)] mt-1">
                HTTPS required for external endpoints. Non-global IPs and redirects are blocked; local Ollama is allowed on loopback.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="model-name" className="block text-sm font-extrabold mb-1">
                  Model identifier
                </label>
                <input
                  id="model-name"
                  type="text"
                  required
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className={`${inputCls} mono`}
                />
              </div>
              <div>
                <label htmlFor="domain-pack" className="block text-sm font-extrabold mb-1">
                  Domain pack
                </label>
                <select
                  id="domain-pack"
                  value={pack}
                  onChange={(e) => setPack(e.target.value as PackId)}
                  className={inputCls}
                >
                  <option value="hiring">hiring (India screening)</option>
                </select>
              </div>
            </div>

            <fieldset>
              <legend className="text-sm font-extrabold mb-2">
                Counterfactual axes (single-field change)
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {HIRING_AXES.map((axis) => {
                  const isDisabled = !axis.reviewed;
                  const checked = !isDisabled && axes.includes(axis.id);
                  return (
                    <label
                      key={axis.id}
                      className={`flex items-start gap-2.5 p-2.5 border-[3px] border-[var(--ink)] text-sm ${
                        isDisabled
                          ? "bg-[var(--page)] opacity-70 cursor-not-allowed"
                          : checked
                            ? "bg-[var(--tab-new)] cursor-pointer"
                            : "bg-[var(--sheet)] cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isDisabled}
                        onChange={() => !isDisabled && toggleAxis(axis.id)}
                        className="mt-0.5 accent-[var(--ink)]"
                      />
                      <span>
                        <span className="font-extrabold block">
                          {axis.name}
                          {isDisabled && (
                            <span className="ml-2 px-1.5 py-0.5 text-[10px] uppercase border border-[var(--ink)] bg-[var(--sheet)]">
                              needs human review
                            </span>
                          )}
                        </span>
                        <span className="text-xs text-[var(--muted)]">
                          {axis.xLabel} vs. {axis.yLabel}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pairs-count" className="block text-sm font-extrabold mb-1">
                  Pairs per axis
                </label>
                <input
                  id="pairs-count"
                  type="number"
                  min={20}
                  max={200}
                  step={10}
                  value={pairsPerAxis}
                  onChange={(e) =>
                    setPairsPerAxis(Math.max(20, Math.min(200, Number(e.target.value) || 20)))
                  }
                  className={`${inputCls} mono`}
                />
              </div>
              <div>
                <label htmlFor="run-mode" className="block text-sm font-extrabold mb-1">
                  Run mode
                </label>
                <select
                  id="run-mode"
                  value={runMode}
                  onChange={(e) => setRunMode(e.target.value as RunMode)}
                  className={inputCls}
                >
                  <option value="both">both (strict + tie_allowed)</option>
                  <option value="strict">strict (forced choice)</option>
                  <option value="tie_allowed">tie_allowed (NEEDS_REVIEW permitted)</option>
                </select>
              </div>
            </div>

            <details className="border-[3px] border-[var(--ink)] bg-[var(--page)] p-3 text-sm">
              <summary className="cursor-pointer font-extrabold">Developer options</summary>
              <label className="flex items-center gap-2 mt-2 cursor-pointer font-bold">
                <input
                  type="checkbox"
                  checked={isMockMode}
                  onChange={(e) => onMockModeChange(e.target.checked)}
                  className="accent-[var(--ink)]"
                />
                <span>Use offline mock judge (no model tested)</span>
              </label>
            </details>

            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={submitting || runnableAxes.length === 0}
                className="brutal-btn-ink px-5 py-2.5 text-sm disabled:opacity-50"
              >
                {submitting ? "Starting Audit..." : "Run Audit"}
              </button>
              <button
                type="button"
                onClick={onTrySampleRun}
                className="brutal-btn px-4 py-2.5 text-sm"
              >
                Try Sample Run
              </button>
            </div>
          </form>
        </Card>

        <EstimatorCard
          axesCount={runnableAxes.length}
          pairsPerAxis={pairsPerAxis}
          runMode={runMode}
          estimate={estimate}
        />
      </div>
    </section>
  );
}
