import { useEffect, useState } from "react";
import {
  cancelRun,
  createRun,
  getRunPairs,
  getRunReceipt,
  getRunResults,
  getRunStatus,
  getRunTrials,
  getSampleRun,
} from "./api";
import { EvidenceScreen } from "./components/EvidenceScreen";
import { FixScreen } from "./components/FixScreen";
import { ReceiptScreen } from "./components/ReceiptScreen";
import { ResultsScreen } from "./components/ResultsScreen";
import { RunningScreen } from "./components/RunningScreen";
import { SetupScreen } from "./components/SetupScreen";
import type {
  CounterfactualPair,
  RunResults,
  RunStatus,
  ScreenId,
  TrialRecord,
} from "./types";

const NAV: { id: ScreenId; label: string }[] = [
  { id: "setup", label: "New audit" },
  { id: "running", label: "Progress" },
  { id: "results", label: "Verdict" },
  { id: "evidence", label: "Evidence" },
  { id: "fix", label: "Check the fix" },
  { id: "receipt", label: "Receipt" },
];

export default function App() {
  const [screen, setScreen] = useState<ScreenId>("setup");
  const [token, setToken] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [results, setResults] = useState<RunResults | null>(null);
  const [pairs, setPairs] = useState<CounterfactualPair[]>([]);
  const [trials, setTrials] = useState<TrialRecord[]>([]);
  const [receipt, setReceipt] = useState<Record<string, unknown> | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!runId || !token) return;
    if (status?.status === "completed" || status?.status === "cancelled" || status?.status === "failed") {
      return;
    }
    const id = setInterval(() => {
      void (async () => {
        try {
          const st = await getRunStatus(token, runId);
          setStatus(st);
          if (st.status === "completed") {
            const [res, pr, tr, rec] = await Promise.all([
              getRunResults(token, runId),
              getRunPairs(token, runId),
              getRunTrials(token, runId, undefined, 1),
              getRunReceipt(token, runId),
            ]);
            setResults(res);
            setPairs(pr.pairs);
            setTrials(tr.trials);
            setReceipt(rec);
          }
        } catch (e) {
          setErr(e instanceof Error ? e.message : "Failed to poll run status.");
        }
      })();
    }, 300);
    return () => clearInterval(id);
  }, [runId, token, status?.status]);

  async function handleStartRun(payload: Parameters<typeof createRun>[1]) {
    setErr(null);
    try {
      const created = await createRun(token, payload);
      setRunId(created.run_id);
      setResults(null);
      setReceipt(null);
      setStatus({
        run_id: created.run_id,
        status: created.status,
        model: payload.model,
        pack_name: payload.pack,
        progress_done: 0,
        progress_total: created.estimate.total_calls,
        estimate: created.estimate,
        error_message: null,
      });
      setScreen("running");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not start audit.");
    }
  }

  async function handleCancel() {
    if (!runId) return;
    await cancelRun(token, runId);
    const st = await getRunStatus(token, runId);
    setStatus(st);
  }

  async function handleOpenSample() {
    setErr(null);
    try {
      const sample = await getSampleRun(token);
      setResults(sample);
      setScreen("results");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No sample run recorded yet.");
    }
  }

  return (
    <div className="min-h-screen md:grid md:grid-cols-[210px_minmax(0,1fr)] max-w-[1180px] mx-auto">
      <nav
        aria-label="Audit steps"
        className="border-b md:border-b-0 md:border-r border-[#c5cdda] p-3 md:py-6 md:px-4 flex md:block flex-wrap gap-1"
      >
        <div className="font-bold text-xl w-full md:mb-5">BiasLens</div>
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setScreen(item.id)}
            aria-current={screen === item.id ? "page" : undefined}
            className={`text-left px-2.5 py-2 rounded-[3px] md:w-full ${
              screen === item.id ? "bg-[#14213d] text-white" : "hover:bg-white/60"
            }`}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <main className="p-4 md:p-8 pb-16">
        {screen === "setup" && (
          <SetupScreen
            token={token}
            onTokenChange={setToken}
            onStartRun={handleStartRun}
            onOpenSample={handleOpenSample}
            error={err}
          />
        )}
        {screen === "running" && (
          <RunningScreen
            status={status}
            onCancel={handleCancel}
            onOpenResults={() => setScreen("results")}
          />
        )}
        {screen === "results" && <ResultsScreen results={results} />}
        {screen === "evidence" && <EvidenceScreen pairs={pairs} trials={trials} />}
        {screen === "fix" && <FixScreen report={null} />}
        {screen === "receipt" && <ReceiptScreen receipt={receipt} />}
      </main>
    </div>
  );
}
