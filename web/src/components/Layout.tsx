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

const NAV_ITEMS: { id: RouteMatch["name"]; label: string; colorVar: string }[] = [
  { id: "new", label: "New Audit", colorVar: "var(--tab-new)" },
  { id: "progress", label: "Progress", colorVar: "var(--tab-progress)" },
  { id: "results", label: "Results", colorVar: "var(--tab-results)" },
  { id: "evidence", label: "Evidence", colorVar: "var(--tab-evidence)" },
  { id: "remediation", label: "The Fix", colorVar: "var(--tab-fix)" },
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
  return (
    <div className="min-h-screen flex flex-col bg-[var(--page)] text-[var(--ink)] overflow-x-hidden">
      {isMockMode && (
        <div
          role="note"
          className="bg-[var(--tab-new)] text-[var(--ink)] px-4 py-1.5 text-center text-sm font-extrabold border-b-[3px] border-[var(--ink)]"
        >
          Mock data. No model was tested.
        </div>
      )}

      {import.meta.env.DEV && (
        <div className="border-b-[3px] border-[var(--ink)] bg-[var(--sheet)] px-3 py-1.5 text-xs">
          <div className="max-w-[1200px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-extrabold uppercase tracking-wider">State Switcher</span>
              <span className="mono text-[var(--muted)]">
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
                    className={`px-2 py-0.5 rounded-none border-2 border-[var(--ink)] text-xs mono font-bold ${
                      active
                        ? "bg-[var(--tab-new)] text-[var(--ink)]"
                        : "bg-[var(--page)] text-[var(--ink)] hover:bg-[var(--tab-new)]/40"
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

      <header className="sticky top-0 z-30 brutal-nav">
        <div className="max-w-[1200px] mx-auto px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectSection("new")}
              className="bg-[var(--sheet)] px-2.5 py-1 rounded-none border-[3px] border-[var(--ink)] shadow-[3px_3px_0_var(--ink)] active:translate-x-[2px] active:translate-y-[2px]"
              aria-label="BiasLens home"
            >
              <img src="/biaslens-logo.png" alt="BiasLens" className="h-5 sm:h-6 w-auto block" />
            </button>
            <span className="text-xs font-bold text-[var(--ink)] border-l-[3px] border-[var(--ink)] pl-3">
              Pre-Release AI Screening Evidence Gate
            </span>
          </div>

          <nav aria-label="Audit workflow" className="flex flex-wrap gap-2">
            {NAV_ITEMS.map((item) => {
              const isCurrent = activeSection === item.id;
              const isUnlocked = unlockedSections[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isCurrent ? "page" : undefined}
                  style={isCurrent ? { backgroundColor: item.colorVar } : undefined}
                  className={`px-3 py-1.5 text-sm font-extrabold rounded-none border-[3px] border-[var(--ink)] ${
                    isCurrent
                      ? "text-[var(--ink)] shadow-[3px_3px_0_var(--ink)]"
                      : isUnlocked
                        ? "bg-[var(--sheet)] text-[var(--ink)] hover:bg-[var(--page)]"
                        : "bg-[var(--page)] text-[var(--muted)] opacity-50 cursor-not-allowed"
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
