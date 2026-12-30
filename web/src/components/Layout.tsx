import { useEffect, type ReactNode } from "react";
import { USE_MOCKS } from "../api";
import { SAMPLE_RUN_ID } from "../mocks/sampleData";
import type { RouteMatch } from "../router";
import type { UiDemoState } from "../types/audit";

interface LayoutProps {
  route: RouteMatch;
  activeRunId: string;
  demoState: UiDemoState;
  onNavigate: (path: string) => void;
  onDemoStateChange: (state: UiDemoState) => void;
  children: ReactNode;
}

const DEMO_STATES: { id: UiDemoState; label: string }[] = [
  { id: "default", label: "Default" },
  { id: "empty", label: "empty" },
  { id: "loading", label: "loading" },
  { id: "partial_failure", label: "partial_failure" },
  { id: "rate_limited", label: "rate_limited" },
  { id: "inconclusive", label: "inconclusive" },
];

export function Layout({
  route,
  activeRunId,
  demoState,
  onNavigate,
  onDemoStateChange,
  children,
}: LayoutProps) {
  const runId = activeRunId || SAMPLE_RUN_ID;

  useEffect(() => {
    const onScroll = () => {
      document.documentElement.style.setProperty("--scroll-y", `${window.scrollY}px`);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const navItems: { id: RouteMatch["name"]; label: string; path: string }[] = [
    { id: "new", label: "New Audit", path: "/" },
    { id: "progress", label: "Progress", path: `/runs/${runId}/progress` },
    { id: "results", label: "Results", path: `/runs/${runId}` },
    { id: "evidence", label: "Evidence", path: `/runs/${runId}/evidence` },
    { id: "remediation", label: "Remediation", path: `/runs/${runId}/remediation` },
  ];

  return (
    <div className="min-h-screen flex flex-col text-[#F8FAFC] relative overflow-x-hidden">
      {/* Carbon black background + two IMAX-blue diagonal stripes (16:9 top-mid to left-mid) */}
      <div className="fixed inset-0 -z-20 carbon-backdrop pointer-events-none" aria-hidden="true">
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMinYMin slice"
          className="w-full h-full"
        >
          <defs>
            <linearGradient id="imaxStripe" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#0088FF" stopOpacity="0.92" />
              <stop offset="55%" stopColor="#0072CE" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#00529B" stopOpacity="0.82" />
            </linearGradient>
          </defs>
          <line x1="740" y1="-20" x2="-20" y2="410" stroke="url(#imaxStripe)" strokeWidth="34" />
          <line x1="835" y1="-20" x2="-20" y2="465" stroke="url(#imaxStripe)" strokeWidth="34" />
        </svg>
      </div>

      {/* Scroll-reactive glossy sheen above the stripes */}
      <div
        className="fixed -inset-y-48 inset-x-0 -z-10 gloss-scroll-sheen pointer-events-none"
        aria-hidden="true"
      />

      {/* Dev state switcher bar */}
      <div className="border-b border-white/10 bg-black/60 backdrop-blur-md px-3 py-1.5 text-xs">
        <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-[#CBD5E1] uppercase tracking-wider">
              State Switcher
            </span>
            <span className="mono text-[#94A3B8]">
              ({USE_MOCKS ? "VITE_USE_MOCKS=true" : "LIVE API"})
            </span>
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Demo UI state switcher">
            {DEMO_STATES.map((st) => {
              const active = demoState === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => onDemoStateChange(st.id)}
                  className={`px-2 py-0.5 rounded-sm border text-xs mono transition-colors ${
                    active
                      ? "bg-[#0072CE] text-white border-[#38BDF8]"
                      : "bg-white/5 text-[#E2E8F0] border-white/15 hover:bg-white/15"
                  }`}
                >
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Glass glossy navbar */}
      <header className="sticky top-0 z-30 border-b border-white/15 glass-nav">
        <div className="max-w-[1200px] mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate("/")}
              className="bg-white px-2.5 py-1 rounded-sm border border-white/30 shadow-sm hover:opacity-95 transition-opacity"
              aria-label="BiasLens home"
            >
              <img
                src="/biaslens-logo.png"
                alt="BiasLens"
                className="h-5 sm:h-6 w-auto block"
              />
            </button>
            <span className="text-xs text-[#CBD5E1] border-l border-white/20 pl-3">
              Pre-Release AI Screening Evidence Gate
            </span>
          </div>

          <nav aria-label="Audit workflow" className="flex flex-wrap gap-1.5">
            {navItems.map((item) => {
              const isCurrent = route.name === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.path)}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`px-3 py-1.5 text-sm font-medium rounded-sm border transition-colors ${
                    isCurrent
                      ? "bg-[#0072CE] text-white border-[#38BDF8] shadow-sm"
                      : "bg-white/5 text-[#E2E8F0] border-white/15 hover:bg-white/15"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-[1200px] w-full mx-auto px-4 py-6 pb-16">
        {children}
      </main>
    </div>
  );
}
