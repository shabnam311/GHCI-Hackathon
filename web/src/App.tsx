import { useEffect, useRef, useState } from "react";
import { biaslensApi } from "./api";
import { EvidencePage } from "./components/EvidencePage";
import { Layout } from "./components/Layout";
import { MachineIntro } from "./components/MachineIntro";
import { NewAuditPage } from "./components/NewAuditPage";
import { RemediationPage } from "./components/RemediationPage";
import { ResultsPage } from "./components/ResultsPage";
import { RunProgressPage } from "./components/RunProgressPage";
import { SAMPLE_RUN_ID } from "./mocks/sampleData";
import { useAppRouter } from "./router";
import type {
  AuditReceiptV1,
  CreateRunPayload,
  EvidencePairItem,
  ProxyEvalReport,
  RunResults,
  RunStatus,
} from "./types/audit";

export default function App() {
  const { route, demoState, navigate, updateDemoState } = useAppRouter();
  const [activeRunId, setActiveRunId] = useState<string>(SAMPLE_RUN_ID);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [results, setResults] = useState<RunResults | null>(null);
  const [evidence, setEvidence] = useState<EvidencePairItem[]>([]);
  const [proxyReport, setProxyReport] = useState<ProxyEvalReport | null>(null);
  const [receipt, setReceipt] = useState<AuditReceiptV1 | null>(null);
  const [evidenceAxis, setEvidenceAxis] = useState<string>("all");
  const [err, setErr] = useState<string | null>(null);
  const auditSectionRef = useRef<HTMLDivElement>(null);

  const routeRunId = route.name === "new" ? activeRunId : route.runId;

  useEffect(() => {
    if (demoState === "empty" || demoState === "loading") return;
    if (route.name === "new") return;

    let cancelled = false;
    async function loadForRoute() {
      try {
        const st = await biaslensApi.getRunStatus(routeRunId, demoState);
        if (cancelled) return;
        setStatus(st);
        setActiveRunId(routeRunId);

        if (route.name === "results" || route.name === "evidence" || route.name === "remediation") {
          const [res, ev, rep, rec] = await Promise.all([
            biaslensApi.getRunResults(routeRunId, demoState),
            biaslensApi.getRunEvidence(routeRunId),
            biaslensApi.getProxyReport(routeRunId),
            biaslensApi.getRunReceipt(routeRunId),
          ]);
          if (cancelled) return;
          setResults(res);
          setEvidence(ev);
          setProxyReport(rep);
          setReceipt(rec);
        }
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Failed to load audit data.");
      }
    }
    void loadForRoute();
    return () => {
      cancelled = true;
    };
  }, [route.name, routeRunId, demoState]);

  useEffect(() => {
    if (route.name !== "progress") return;
    if (demoState !== "default") return;
    if (!status || status.status === "completed" || status.status === "cancelled") return;

    const timer = setInterval(() => {
      void (async () => {
        const st = await biaslensApi.getRunStatus(routeRunId, demoState);
        setStatus(st);
      })();
    }, 500);
    return () => clearInterval(timer);
  }, [route.name, routeRunId, demoState, status]);

  async function handleStartRun(payload: CreateRunPayload) {
    setErr(null);
    const created = await biaslensApi.createRun(payload);
    setActiveRunId(created.run_id);
    const initialStatus = await biaslensApi.getRunStatus(created.run_id, demoState);
    setStatus(initialStatus);
    navigate(`/runs/${encodeURIComponent(created.run_id)}/progress`);
  }

  async function handleCancel() {
    await biaslensApi.cancelRun(routeRunId);
    const st = await biaslensApi.getRunStatus(routeRunId, demoState);
    setStatus(st);
  }

  function handleTrySampleRun() {
    setErr(null);
    setActiveRunId(SAMPLE_RUN_ID);
    updateDemoState("default");
    navigate(`/runs/${SAMPLE_RUN_ID}`, "default");
  }

  return (
    <Layout
      route={route}
      activeRunId={routeRunId}
      demoState={demoState}
      onNavigate={(path) => navigate(path)}
      onDemoStateChange={updateDemoState}
    >
      {route.name === "new" && (
        <>
          {demoState === "default" && (
            <MachineIntro
              onSkip={() =>
                auditSectionRef.current?.scrollIntoView({ behavior: "smooth" })
              }
            />
          )}
          <div ref={auditSectionRef}>
            <NewAuditPage
              demoState={demoState}
              error={err}
              onStartRun={handleStartRun}
              onTrySampleRun={handleTrySampleRun}
            />
          </div>
        </>
      )}
      {route.name === "progress" && (
        <RunProgressPage
          status={status}
          demoState={demoState}
          onCancel={() => void handleCancel()}
          onRetry={() => updateDemoState("default")}
          onOpenResults={() => navigate(`/runs/${encodeURIComponent(routeRunId)}`)}
          onOpenSample={handleTrySampleRun}
        />
      )}
      {route.name === "results" && (
        <ResultsPage
          results={results}
          demoState={demoState}
          onNavigateEvidence={(axisId) => {
            setEvidenceAxis(axisId);
            navigate(`/runs/${encodeURIComponent(routeRunId)}/evidence`);
          }}
          onNavigateRemediation={() =>
            navigate(`/runs/${encodeURIComponent(routeRunId)}/remediation`)
          }
          onTrySampleRun={handleTrySampleRun}
        />
      )}
      {route.name === "evidence" && (
        <EvidencePage
          items={evidence}
          initialAxis={evidenceAxis}
          demoState={demoState}
          onTrySampleRun={handleTrySampleRun}
        />
      )}
      {route.name === "remediation" && (
        <RemediationPage
          report={proxyReport}
          receipt={receipt}
          demoState={demoState}
          onTrySampleRun={handleTrySampleRun}
        />
      )}
    </Layout>
  );
}
