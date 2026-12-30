import { useEffect, type ReactNode } from "react";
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
  useEffect(() => {
    const onScroll = () => {
      document.documentElement.style.setProperty("--scroll-y", `${window.scrollY}px`);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const navItems: { id: RouteMatch["name"]; label: string }[] = [
    { id: "new", label: "New Audit" },
    { id: "progress", label: "Progress" },
    { id: "results", label: "Results" },
    { id: "evidence", label: "Evidence" },
    { id: "remediation", label: "Remediation" },
  ];

  return (
    <div className="min-h-screen flex flex-col text-[#F8FAFC] relative overflow-x-clip">
      {/* Carbon black background + two glowing IMAX-blue diagonal stripes with white top-right lighting */}
      <div className="fixed inset-0 -z-20 carbon-backdrop pointer-events-none" aria-hidden="true">
        <svg
          viewBox="0 0 1600 900"
          preserveAspectRatio="xMinYMin slice"
          className="w-full h-full"
        >
          <defs>
            <filter id="imaxOuterGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="20" result="blur" />
            </filter>
            <filter id="imaxCoreGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="4.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="whiteFlareBlur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="26" />
            </filter>
            <linearGradient id="imaxBodyGrad" x1="840" y1="0" x2="0" y2="465" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#BAE6FD" />
              <stop offset="14%" stopColor="#38BDF8" />
              <stop offset="42%" stopColor="#0084FF" />
              <stop offset="100%" stopColor="#004C99" />
            </linearGradient>
            <linearGradient id="imaxSpecularGrad" x1="840" y1="0" x2="180" y2="365" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.98" />
              <stop offset="22%" stopColor="#E0F2FE" stopOpacity="0.85" />
              <stop offset="52%" stopColor="#38BDF8" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#0072CE" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="topRightWhiteLight" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.88" />
              <stop offset="35%" stopColor="#BAE6FD" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#0072CE" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Wide ambient electric-blue bloom (live pulse) */}
          <g filter="url(#imaxOuterGlow)" className="tron-bloom">
            <line x1="740" y1="-20" x2="-20" y2="410" stroke="#0072CE" strokeWidth="58" />
            <line x1="835" y1="-20" x2="-20" y2="465" stroke="#0072CE" strokeWidth="58" />
          </g>

          {/* Glowing core body of both stripes */}
          <g filter="url(#imaxCoreGlow)">
            <line x1="740" y1="-20" x2="-20" y2="410" stroke="url(#imaxBodyGrad)" strokeWidth="28" />
            <line x1="835" y1="-20" x2="-20" y2="465" stroke="url(#imaxBodyGrad)" strokeWidth="28" />
          </g>

          {/* Live Tron Legacy flowing energy streams along both stripes */}
          <g filter="url(#imaxCoreGlow)" strokeLinecap="round">
            <line
              x1="740"
              y1="-20"
              x2="-20"
              y2="410"
              stroke="#E0F2FE"
              strokeWidth="7"
              className="tron-flow-line"
            />
            <line
              x1="835"
              y1="-20"
              x2="-20"
              y2="465"
              stroke="#BAE6FD"
              strokeWidth="7"
              className="tron-flow-line-delayed"
            />
          </g>

          {/* Crisp white specular edge from top-right lighting */}
          <line x1="744" y1="-18" x2="-16" y2="412" stroke="url(#imaxSpecularGrad)" strokeWidth="6" />
          <line x1="839" y1="-18" x2="-16" y2="467" stroke="url(#imaxSpecularGrad)" strokeWidth="6" />

          {/* Directional white light bloom hitting the upper-right of the stripes */}
          <ellipse
            cx="775"
            cy="58"
            rx="150"
            ry="82"
            transform="rotate(-29 775 58)"
            fill="url(#topRightWhiteLight)"
            filter="url(#whiteFlareBlur)"
          />
        </svg>
      </div>

      {/* Scroll-reactive glossy sheen above the stripes */}
      <div
        className="fixed -inset-y-48 inset-x-0 -z-10 gloss-scroll-sheen pointer-events-none"
        aria-hidden="true"
      />

      {/* Permanent banner when mock mode is active */}
      {isMockMode && (
        <div
          role="note"
          className="bg-[#ffe45c] text-[#14213d] px-4 py-1.5 text-center text-sm font-bold border-b border-[#14213d]/20"
        >
          Mock data. No model was tested.
        </div>
      )}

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
              onClick={() => onSelectSection("new")}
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
              const isCurrent = activeSection === item.id;
              const isUnlocked = unlockedSections[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!isUnlocked}
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`px-3 py-1.5 text-sm font-medium rounded-sm border transition-colors ${
                    isCurrent
                      ? "bg-[#0072CE] text-white border-[#38BDF8] shadow-sm"
                      : isUnlocked
                      ? "bg-white/5 text-[#E2E8F0] border-white/15 hover:bg-white/15"
                      : "bg-white/5 text-[#64748B] border-white/10 opacity-45 cursor-not-allowed"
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
