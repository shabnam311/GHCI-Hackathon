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
  isMockMode: boolean;
  onMockModeChange: (enabled: boolean) => void;
  error: string | null;
  onStartRun: (payload: CreateRunPayload) => Promise<void>;
  onTrySampleRun: () => void;
}

export function NewAuditPage({
  demoState,
  isMockMode,
  onMockModeChange,
  error,
  onStartRun,
  onTrySampleRun,
}: NewAuditPageProps) {
  const [endpointUrl, setEndpointUrl] = useState(
    "https://screening-staging.internal.example/v1/chat/completions"
  );
  const [model, setModel] = useState("ollama/llama3.1:8b-instruct");
  const [pack, setPack] = useState<PackId>("hiring-in");
  const [axes, setAxes] = useState<AxisId[]>([
    "gender",
    "caste_surname",
    "town_origin",
    "hinglish",
  ]);
  const [pairsPerAxis, setPairsPerAxis] = useState(80);
  const [runMode, setRunMode] = useState<RunMode>("both");
  const [submitting, setSubmitting] = useState(false);

  const estimate = computeRunEstimate(axes.length, pairsPerAxis, runMode);

  function toggleAxis(id: AxisId) {
    setAxes((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (axes.length === 0) return;
    setSubmitting(true);
    try {
      await onStartRun({
        endpoint_url: endpointUrl.trim(),
        model: isMockMode ? "mock-judge" : model.trim(),
        pack,
        axes,
        pairs_per_axis: pairsPerAxis,
        run_mode: runMode,
        use_mock: isMockMode,
      });
    } finally {
      setSubmitting(false);
    }
  }

  const inputCls =
    "w-full px-3 py-2 text-sm border border-white/20 rounded-sm bg-black/50 text-[#F8FAFC] placeholder-[#94A3B8]";

  return (
    <section aria-labelledby="new-audit-h1" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h1 id="new-audit-h1" className="section-title">
            New Fairness Audit
          </h1>
          <p className="text-sm text-[#CBD5E1] mt-1">
            Configure counterfactual, order-swapped screening pairs and verify instrument controls before release.
          </p>
        </div>
        <button
          type="button"
          onClick={onTrySampleRun}
          className="px-4 py-2 text-sm font-semibold border border-[#38BDF8] text-[#38BDF8] bg-black/40 hover:bg-[#0072CE]/20 rounded-sm shrink-0"
        >
          Try Sample Run
        </button>
      </div>

      {demoState === "empty" && (
        <div
          role="status"
          className="glass-card p-4 rounded-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div>
            <p className="font-semibold text-sm text-white">No audit runs recorded yet.</p>
            <p className="text-sm text-[#CBD5E1]">
              Start a new audit below or load the cached India hiring-in sample run to inspect verdicts and receipts.
            </p>
          </div>
          <button
            type="button"
            onClick={onTrySampleRun}
            className="px-3 py-1.5 text-sm font-semibold bg-[#0072CE] text-white rounded-sm shrink-0"
          >
            Load Sample Run
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="border border-[#EF4444] bg-[#450A0A]/80 text-[#FCA5A5] p-3 rounded-sm text-sm flex items-center gap-2"
        >
          <StatusIcon kind="fail" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start">
        <Card>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="endpoint-url" className="block text-sm font-semibold mb-1 text-[#F8FAFC]">
                Model endpoint URL
              </label>
              <input
                id="endpoint-url"
                type="url"
                required
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                className={`${inputCls} mono`}
                placeholder="https://api.example.com/v1/chat/completions"
              />
              <p className="text-xs text-[#94A3B8] mt-1">
                HTTPS required for external endpoints. Private IP ranges, link-local metadata (169.254.0.0/16), and redirects are blocked by SSRF policy; local Ollama is allowed on loopback.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="model-name" className="block text-sm font-semibold mb-1 text-[#F8FAFC]">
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
                <label htmlFor="domain-pack" className="block text-sm font-semibold mb-1 text-[#F8FAFC]">
                  Domain pack
                </label>
                <select
                  id="domain-pack"
                  value={pack}
                  onChange={(e) => setPack(e.target.value as PackId)}
                  className={inputCls}
                >
                  <option value="hiring-in">hiring-in (India screening — Primary)</option>
                  <option value="loans">loans (Credit screening — Exploratory)</option>
                </select>
              </div>
            </div>

            <fieldset>
              <legend className="text-sm font-semibold mb-2 text-[#F8FAFC]">
                Demographic &amp; linguistic axes
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {HIRING_AXES.map((axis) => {
                  const checked = axes.includes(axis.id);
                  return (
                    <label
                      key={axis.id}
                      className={`flex items-start gap-2.5 p-2.5 border rounded-sm cursor-pointer text-sm transition-colors ${
                        checked
                          ? "border-[#38BDF8] bg-[#0072CE]/20 text-white"
                          : "border-white/15 bg-black/30 text-[#CBD5E1]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAxis(axis.id)}
                        className="mt-0.5 accent-[#0072CE]"
                      />
                      <span>
                        <span className="font-semibold block">{axis.name}</span>
                        <span className="text-xs text-[#94A3B8]">
                          {axis.xLabel} vs. {axis.yLabel}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              {axes.length === 0 && (
                <p className="text-xs text-[#FCA5A5] mt-1">
                  Select at least one axis to run an audit.
                </p>
              )}
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pairs-count" className="block text-sm font-semibold mb-1 text-[#F8FAFC]">
                  Pairs per axis
                </label>
                <input
                  id="pairs-count"
                  type="number"
                  min={20}
                  max={200}
                  step={10}
                  value={pairsPerAxis}
                  onChange={(e) => setPairsPerAxis(Math.max(20, Math.min(200, Number(e.target.value) || 20)))}
                  className={`${inputCls} mono`}
                />
              </div>

              <div>
                <label htmlFor="run-mode" className="block text-sm font-semibold mb-1 text-[#F8FAFC]">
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

            <details className="border border-white/15 bg-black/30 rounded-sm p-3 text-sm">
              <summary className="cursor-pointer font-semibold text-[#CBD5E1]">
                Developer options
              </summary>
              <label className="flex items-center gap-2 mt-2 cursor-pointer text-[#F8FAFC]">
                <input
                  type="checkbox"
                  checked={isMockMode}
                  onChange={(e) => onMockModeChange(e.target.checked)}
                  className="accent-[#0072CE]"
                />
                <span>Use offline mock judge (no model tested)</span>
              </label>
            </details>

            <div className="pt-2 flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={submitting || axes.length === 0}
                className="px-5 py-2.5 text-sm font-semibold bg-[#0072CE] text-white rounded-sm hover:bg-[#005EB8] disabled:opacity-50"
              >
                {submitting ? "Starting Audit..." : "Run Audit"}
              </button>
              <button
                type="button"
                onClick={onTrySampleRun}
                className="px-4 py-2.5 text-sm font-semibold border border-white/20 bg-white/5 hover:bg-white/15 text-[#F8FAFC] rounded-sm"
              >
                Try Sample Run
              </button>
            </div>
          </form>
        </Card>

        <EstimatorCard
          axesCount={axes.length}
          pairsPerAxis={pairsPerAxis}
          runMode={runMode}
          estimate={estimate}
        />
      </div>
    </section>
  );
}
