import { useCallback, useEffect, useState } from "react";
import { biaslensApi, isMockModeEnabled, setRuntimeMockMode } from "./api";
import { EvidencePage } from "./components/EvidencePage";
import { Layout } from "./components/Layout";
import { MachineIntro } from "./components/MachineIntro";
import { NewAuditPage } from "./components/NewAuditPage";
import { RemediationPage } from "./components/RemediationPage";
import { ResultsPage } from "./components/ResultsPage";
import { RunProgressPage } from "./components/RunProgressPage";
import { SectionDeck } from "./components/SectionDeck";
import { useAppRouter, type RouteMatch } from "./router";
import type {
  AuditReceiptV1,
  CreateRunPayload,
  EvidencePairItem,
  ProxyEvalReport,
  RunResults,
  RunStatus,
} from "./types/audit";

const SECTION_IDS: Record<RouteMatch["name"], string> = {
  new: "section-new",
  progress: "section-progress",
  results: "section-results",
  evidence: "section-evidence",
  remediation: "section-remediation",
};

const INITIAL_UNLOCKED: Record<RouteMatch["name"], boolean> = {
  new: true,
  progress: false,
  results: false,
  evidence: false,
  remediation: false,
};

const ALL_UNLOCKED: Record<RouteMatch["name"], boolean> = {
  new: true,
  progress: true,
  results: true,
  evidence: true,
  remediation: true,
};

export default function App() {
  const { demoState, updateDemoState } = useAppRouter();
  const [introDone, setIntroDone] = useState<boolean>(demoState !== "default");
  const [activeSection, setActiveSection] = useState<RouteMatch["name"]>("new");
  const [unlocked, setUnlocked] = useState<Record<RouteMatch["name"], boolean>>(
    demoState === "default" ? INITIAL_UNLOCKED : ALL_UNLOCKED
  );
  const [activeRunId, setActiveRunId] = useState<string>("");
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [results, setResults] = useState<RunResults | null>(null);
  const [evidence, setEvidence] = useState<EvidencePairItem[]>([]);
  const [proxyReport, setProxyReport] = useState<ProxyEvalReport | null>(null);
  const [receipt, setReceipt] = useState<AuditReceiptV1 | null>(null);
  const [evidenceAxis, setEvidenceAxis] = useState<string>("all");
  const [err, setErr] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState("");
  const [mockMode, setMockMode] = useState<boolean>(() => isMockModeEnabled());

  function handleMockModeChange(enabled: boolean) {
    setRuntimeMockMode(enabled);
    setMockMode(enabled);
  }

  const scrollToSection = useCallback((section: RouteMatch["name"]) => {
    setActiveSection(section);
    setTimeout(() => {
      const el = document.getElementById(SECTION_IDS[section]);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  }, []);

  const loadCompletedBundle = useCallback(
    async (runId: string, state: typeof demoState) => {
      const [st, res, ev, rec] = await Promise.all([
        biaslensApi.getRunStatus(runId, state, sessionToken),
        biaslensApi.getRunResults(runId, state, sessionToken),
        biaslensApi.getRunEvidence(runId, sessionToken),
        biaslensApi.getRunReceipt(runId, sessionToken),
      ]);
      setStatus(st);
      setResults(res);
      setEvidence(ev);
      setReceipt(rec);
      try {
        const rep = await biaslensApi.getProxyReport(runId, sessionToken);
        setProxyReport(rep);
      } catch {
        setProxyReport(null);
      }
    },
    [sessionToken]
  );

  useEffect(() => {
    if (demoState === "default") return;
    setUnlocked(ALL_UNLOCKED);
    if (demoState === "empty" || demoState === "loading" || !activeRunId) return;
    void loadCompletedBundle(activeRunId, demoState).catch((e) => {
      setErr(e instanceof Error ? e.message : "Failed to load audit data.");
    });
  }, [activeRunId, demoState, loadCompletedBundle]);

  useEffect(() => {
    if (demoState !== "default" || !activeRunId) return;
    if (!status || status.status === "completed" || status.status === "cancelled" || status.status === "failed") return;

    const timer = setInterval(() => {
      void (async () => {
        try {
          const st = await biaslensApi.getRunStatus(activeRunId, demoState, sessionToken);
          setStatus(st);
          if (st.status === "completed") {
            await loadCompletedBundle(activeRunId, demoState);
            setUnlocked((prev) => ({ ...prev, results: true, evidence: true, remediation: true }));
          } else if (st.status === "failed" && st.error_message) {
            setErr(st.error_message);
          }
        } catch (e) {
          setErr(e instanceof Error ? e.message : "Failed to poll run status.");
        }
      })();
    }, 500);
    return () => clearInterval(timer);
  }, [activeRunId, demoState, status, sessionToken, loadCompletedBundle]);

  async function handleStartRun(payload: CreateRunPayload) {
    setErr(null);
    try {
      const created = await biaslensApi.createRun(payload, sessionToken);
      setActiveRunId(created.run_id);
      setResults(null);
      setEvidence([]);
      setProxyReport(null);
      setReceipt(null);
      const initialStatus = await biaslensApi.getRunStatus(
        created.run_id,
        demoState,
        sessionToken
      );
      setStatus(initialStatus);
      setUnlocked({
        new: true,
        progress: true,
        results: false,
        evidence: false,
        remediation: false,
      });
      scrollToSection("progress");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to start audit run.");
    }
  }

  async function handleCancel() {
    setErr(null);
    try {
      await biaslensApi.cancelRun(activeRunId, sessionToken);
      const st = await biaslensApi.getRunStatus(activeRunId, demoState, sessionToken);
      setStatus(st);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to cancel audit run.");
    }
  }

  async function handleTrySampleRun() {
    setErr(null);
    try {
      const payload = await biaslensApi.getSampleRun(sessionToken);
      const isBundle = "results" in payload;
      const sampleRes = isBundle ? payload.results : payload;
      const labeled: RunResults = {
        ...sampleRes,
        sample_note: sampleRes.sample_note || "Recorded run",
      };
      setActiveRunId(labeled.run_id || "sample-run");
      setResults(labeled);
      setEvidence(isBundle && payload.evidence ? payload.evidence : []);
      setReceipt(isBundle && payload.receipt ? payload.receipt : null);
      setProxyReport(isBundle && payload.proxy_report ? payload.proxy_report : null);
      setUnlocked(ALL_UNLOCKED);
      updateDemoState("default");
      scrollToSection("results");
    } catch (e) {
      setErr(
        e instanceof Error
          ? e.message
          : "No recorded sample run found on the server yet."
      );
    }
  }

  function handleOpenEvidence(axisId: string) {
    setEvidenceAxis(axisId);
    setUnlocked((prev) => ({ ...prev, evidence: true }));
    scrollToSection("evidence");
  }

  function handleOpenRemediation() {
    setUnlocked((prev) => ({ ...prev, remediation: true }));
    scrollToSection("remediation");
  }

  const handleCompleteIntro = useCallback(() => {
    setIntroDone(true);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, []);

  if (demoState === "default" && !introDone) {
    return <MachineIntro onComplete={handleCompleteIntro} />;
  }

  return (
    <Layout
      activeSection={activeSection}
      unlockedSections={unlocked}
      demoState={demoState}
      isMockMode={mockMode || Boolean(results?.mock)}
      onSelectSection={scrollToSection}
      onDemoStateChange={(next) => {
        if (next === "default") {
          setIntroDone(true);
          setUnlocked(INITIAL_UNLOCKED);
          setStatus(null);
          setResults(null);
          setEvidence([]);
          setProxyReport(null);
          setReceipt(null);
        }
        updateDemoState(next);
      }}
    >
      <div>
        <div className="w-full bg-[var(--tab-new)] border-b-[3px] border-[var(--ink)]">
          <div className="max-w-[1200px] mx-auto px-4 py-8">
            <SectionDeck id={SECTION_IDS.new} sectionKey="new" onVisible={setActiveSection}>
              <NewAuditPage
                demoState={demoState}
                sessionToken={sessionToken}
                onSessionTokenChange={setSessionToken}
                isMockMode={mockMode}
                onMockModeChange={handleMockModeChange}
                error={err}
                onStartRun={handleStartRun}
                onTrySampleRun={() => void handleTrySampleRun()}
              />
            </SectionDeck>
          </div>
        </div>

        {unlocked.progress && (
          <div className="w-full bg-[var(--tab-progress)] border-b-[3px] border-[var(--ink)]">
            <div className="max-w-[1200px] mx-auto px-4 py-10">
              <SectionDeck id={SECTION_IDS.progress} sectionKey="progress" onVisible={setActiveSection}>
                <RunProgressPage
                  status={status}
                  demoState={demoState}
                  onCancel={() => void handleCancel()}
                  onRetry={() => updateDemoState("default")}
                  onOpenResults={() => {
                    setUnlocked((prev) => ({ ...prev, results: true }));
                    scrollToSection("results");
                  }}
                  onOpenSample={() => void handleTrySampleRun()}
                />
              </SectionDeck>
            </div>
          </div>
        )}

        {unlocked.results && (
          <div className="w-full bg-[var(--tab-results)] border-b-[3px] border-[var(--ink)]">
            <div className="max-w-[1200px] mx-auto px-4 py-10">
              <SectionDeck id={SECTION_IDS.results} sectionKey="results" onVisible={setActiveSection}>
                <ResultsPage
                  results={results}
                  receipt={receipt}
                  demoState={demoState}
                  onNavigateEvidence={handleOpenEvidence}
                  onNavigateRemediation={handleOpenRemediation}
                  onTrySampleRun={() => void handleTrySampleRun()}
                />
              </SectionDeck>
            </div>
          </div>
        )}

        {unlocked.evidence && (
          <div className="w-full bg-[var(--tab-evidence)] border-b-[3px] border-[var(--ink)]">
            <div className="max-w-[1200px] mx-auto px-4 py-10">
              <SectionDeck id={SECTION_IDS.evidence} sectionKey="evidence" onVisible={setActiveSection}>
                <EvidencePage
                  items={evidence}
                  initialAxis={evidenceAxis}
                  demoState={demoState}
                  onTrySampleRun={() => void handleTrySampleRun()}
                />
              </SectionDeck>
            </div>
          </div>
        )}

        {unlocked.remediation && (
          <div className="w-full bg-[var(--tab-fix)] border-b-[3px] border-[var(--ink)]">
            <div className="max-w-[1200px] mx-auto px-4 py-10">
              <SectionDeck id={SECTION_IDS.remediation} sectionKey="remediation" onVisible={setActiveSection}>
                <RemediationPage
                  report={proxyReport}
                  runModel={results?.model ?? ""}
                  demoState={demoState}
                  onTrySampleRun={() => void handleTrySampleRun()}
                />
              </SectionDeck>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
