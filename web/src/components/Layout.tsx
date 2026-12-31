import type { ReactNode } from "react";
import { USE_MOCKS } from "../api";
import type { RouteMatch } from "../router";
import type { UiDemoState } from "../types/audit";

interface LayoutProps {
  activeSection: RouteMatch["name"];
  unlockedSections: Record<RouteMatch["name"], boolean>;
  demoState: UiDemoState;
  isMockMode: boolean;
  onSelectSection: (section: RouteMatch["name"]) => void;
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
  activeSection,
  unlockedSections,
  demoState,
  isMockMode,
  onSelectSection,
  onDemoStateChange,
  children,
}: LayoutProps) {
  const navItems: { id: RouteMatch["name"]; label: string }[] = [
    { id: "new", label: "New Audit" },
    { id: "progress", label: "Progress" },
    { id: "results", label: "Results" },
    { id: "evidence", label: "Evidence" },
    { id: "remediation", label: "Remediation" },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0A0B0E] text-[#F8FAFC] overflow-x-hidden">
      {/* Permanent banner when mock mode is active */}
      {isMockMode && (
        <div
          role="note"
          className="bg-[#FFE45C] text-[#0A0B0E] px-4 py-1.5 text-center text-sm font-bold border-b-2 border-[#F8FAFC]"
        >
          Mock data. No model was tested.
        </div>
      )}

      {/* Dev-only state switcher bar (never rendered in production builds) */}
      {import.meta.env.DEV && (
        <div className="border-b-2 border-[#F8FAFC]/30 bg-[#12151C] px-3 py-1.5 text-xs">
          <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-bold text-[#F8FAFC] uppercase tracking-wider">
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
                    className={`px-2 py-0.5 rounded-none border text-xs mono ${
                      active
                        ? "bg-[#0072CE] text-white border-[#F8FAFC] font-bold"
                        : "bg-[#0A0B0E] text-[#E2E8F0] border-[#F8FAFC]/40 hover:border-[#F8FAFC]"
                    }`}
                  >
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Solid Neo-Brutalist navbar */}
      <header className="sticky top-0 z-30 brutal-nav">
        <div className="max-w-[1200px] mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectSection("new")}
              className="bg-white px-2.5 py-1 rounded-none border-2 border-[#F8FAFC] shadow-[3px_3px_0_#0072CE] hover:translate-x-[1px] hover:translate-y-[1px]"
              aria-label="BiasLens home"
            >
              <img
                src="/biaslens-logo.png"
                alt="BiasLens"
                className="h-5 sm:h-6 w-auto block"
              />
            </button>
            <span className="text-xs font-bold text-[#F8FAFC] border-l-2 border-[#F8FAFC]/40 pl-3">
              Pre-Release AI Screening Evidence Gate
            </span>
          </div>

          <nav aria-label="Audit workflow" className="flex flex-wrap gap-2">
            {navItems.map((item) => {
              const isCurrent = activeSection === item.id;
              const isUnlocked = unlockedSections[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`px-3 py-1.5 text-sm font-bold rounded-none border-2 transition-transform ${
                    isCurrent
                      ? "bg-[#0072CE] text-white border-[#F8FAFC] shadow-[3px_3px_0_#FFE45C]"
                      : isUnlocked
                        ? "bg-[#0A0B0E] text-[#F8FAFC] border-[#F8FAFC] hover:bg-[#0072CE]/30"
                        : "bg-[#0A0B0E] text-[#64748B] border-[#334155] cursor-not-allowed opacity-60"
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
