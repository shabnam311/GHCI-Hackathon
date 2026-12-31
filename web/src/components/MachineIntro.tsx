import { useEffect, useRef, useState } from "react";

interface MachineIntroProps {
  onComplete: () => void;
}

export function MachineIntro({ onComplete }: MachineIntroProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const completedRef = useRef(false);
  const [phase, setPhase] = useState<"title" | "machine">("title");
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      window.scrollTo(0, 0);
      setPhase("machine");
    }, 2400);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (phase !== "machine") return;
    const update = () => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      if (total <= 0) return;
      const p = Math.min(1, Math.max(0, -rect.top / total));
      setProgress(p);
      if (p >= 0.96 && !completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [phase, onComplete]);

  const stage = progress < 0.24 ? 0 : progress < 0.54 ? 1 : progress < 0.82 ? 2 : 3;
  const smokeAlpha = Math.min(1, Math.max(0, (progress - 0.16) / 0.18));
  const fireAlpha = Math.min(1, Math.max(0, (progress - 0.48) / 0.16));
  const blastAlpha = Math.min(1, Math.max(0, (progress - 0.58) / 0.14));
  const stageFade = progress > 0.82 ? Math.max(0, 1 - (progress - 0.82) / 0.14) : 1;
  const needleAngle = -55 + Math.min(1, progress * 1.65) * 125;
  const shakeX =
    stage === 2 ? Math.sin(progress * 180) * 6 : stage === 1 ? Math.sin(progress * 90) * 2 : 0;

  const statusText =
    stage === 0
      ? "UNTESTED SCREENING CONSOLE — SCROLL TO RUN"
      : stage === 1
      ? "BIAS OVERLOAD — CONSOLE SMOKING!"
      : stage === 2
      ? "CRITICAL MELTDOWN — KABOOM! (SCROLL TO ENTER SITE)"
      : "ENTERING BIASLENS...";

  return (
    <div
      ref={trackRef}
      className={`relative bg-black text-white ${phase === "machine" ? "h-[260vh]" : "h-screen overflow-hidden"}`}
      aria-label="GHCI'27 and Break the Machine intro"
    >
      <div
        className="sticky top-0 h-screen flex flex-col items-center justify-center px-4 overflow-hidden bg-black"
        style={{ opacity: phase === "machine" ? stageFade : 1 }}
      >
        {/* Brighter Among Us–style overhead spotlight cone from above */}
        <div className="absolute inset-0 pointer-events-none flex justify-center" aria-hidden="true">
          <div
            className="w-[820px] max-w-full h-full"
            style={{
              background:
                "conic-gradient(from 180deg at 50% -10%, transparent 148deg, rgba(226,232,240,0.30) 170deg, rgba(255,255,255,0.52) 180deg, rgba(226,232,240,0.30) 190deg, transparent 212deg)",
            }}
          />
          <div
            className="absolute bottom-[10%] w-[620px] max-w-[92vw] h-28 rounded-full blur-2xl"
            style={{
              background:
                "radial-gradient(ellipse at center, rgba(255,255,255,0.28) 0%, rgba(56,189,248,0.16) 45%, transparent 75%)",
            }}
          />
        </div>

        <div className="fixed top-5 inset-x-4 sm:inset-x-6 z-50 flex items-center justify-end pointer-events-none pt-1">
          {phase === "machine" && (
            <div className="absolute left-1/2 -translate-x-1/2 select-none text-center">
              <div className="gta-title text-4xl sm:text-5xl font-black">BiasLens</div>
              <div className="mono text-[11px] tracking-[0.22em] uppercase text-[#FFE45C] font-bold">
                GHCI&apos;27 · Break The Machine
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={onComplete}
            className="pointer-events-auto px-3 py-1.5 text-xs mono font-bold border-2 border-[#F8FAFC] bg-[#12151C] hover:bg-[#0072CE] text-white rounded-none shadow-[3px_3px_0_#0072CE]"
          >
            Skip Intro →
          </button>
        </div>

        {phase === "title" ? (
          <div className="relative z-10 text-center gta-slam-outro select-none pt-6">
            <div className="gta-title text-6xl sm:text-8xl">BiasLens</div>
            <div className="mono text-xs sm:text-sm tracking-[0.28em] uppercase text-[#FFE45C] font-bold mt-3">
              GHCI&apos;27 · Break The Machine
            </div>
          </div>
        ) : (
          <div className="relative z-10 w-full max-w-[920px] flex flex-col items-center gap-3 machine-appear pt-12">
            <div className="w-full flex items-center justify-between gap-2 text-xs mono">
              <span className="px-2.5 py-1 border border-white/20 bg-black/75 text-[#38BDF8] rounded-sm">
                {statusText}
              </span>
            </div>

            <svg
              viewBox="0 0 960 480"
              className="w-full h-auto max-h-[68vh]"
              style={{ transform: `translateX(${shakeX}px)` }}
              role="img"
              aria-label="Comical doodle of a wide nuclear power plant control console smoking and blasting on scroll"
            >
              {/* Smoke */}
              <g opacity={smokeAlpha}>
                <g fill="#E2E8F0" stroke="#0F172A" strokeWidth="3.5" strokeLinejoin="round">
                  <circle cx="290" cy={180 - progress * 75} r="28" />
                  <circle cx="322" cy={165 - progress * 90} r="36" />
                  <circle cx="358" cy={182 - progress * 70} r="24" />
                  <circle cx="610" cy={175 - progress * 85} r="32" />
                  <circle cx="645" cy={155 - progress * 100} r="40" />
                  <circle cx="682" cy={178 - progress * 78} r="26" />
                </g>
                <text x="275" y="135" fill="#94A3B8" fontSize="18" fontWeight="bold" className="mono">
                  *PUFF*
                </text>
                <text x="615" y="125" fill="#94A3B8" fontSize="18" fontWeight="bold" className="mono">
                  *HISSSS*
                </text>
              </g>

              {/* Wide Nuclear Control Table */}
              <g stroke="#0F172A" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
                <polygon points="120,380 155,380 135,455 98,455" fill="#334155" />
                <polygon points="805,380 840,380 862,455 825,455" fill="#334155" />
                <polygon points="115,215 845,215 890,295 70,295" fill="#475569" />
                <polygon points="70,295 890,295 925,382 35,382" fill="#64748B" />
                <rect x="35" y="382" width="890" height="22" rx="4" fill="#1E293B" />

                <circle cx="210" cy="255" r="30" fill="#F8FAFC" />
                <path d="M188 265 A24 24 0 0 1 232 265" fill="none" stroke="#EF4444" strokeWidth="5" />
                <line
                  x1="210"
                  y1="258"
                  x2={210 + Math.sin((needleAngle * Math.PI) / 180) * 22}
                  y2={258 - Math.cos((needleAngle * Math.PI) / 180) * 22}
                  stroke="#DC2626"
                  strokeWidth="3.5"
                />

                <circle cx="480" cy="252" r="34" fill="#F8FAFC" />
                <path d="M454 263 A28 28 0 0 1 506 263" fill="none" stroke="#F59E0B" strokeWidth="6" />
                <line
                  x1="480"
                  y1="256"
                  x2={480 + Math.sin((needleAngle * Math.PI) / 180) * 25}
                  y2={256 - Math.cos((needleAngle * Math.PI) / 180) * 25}
                  stroke="#DC2626"
                  strokeWidth="4"
                />

                <circle cx="750" cy="255" r="30" fill="#F8FAFC" />
                <path d="M728 265 A24 24 0 0 1 772 265" fill="none" stroke="#EF4444" strokeWidth="5" />
                <line
                  x1="750"
                  y1="258"
                  x2={750 + Math.sin((needleAngle * Math.PI) / 180) * 22}
                  y2={258 - Math.cos((needleAngle * Math.PI) / 180) * 22}
                  stroke="#DC2626"
                  strokeWidth="3.5"
                />

                <circle cx="320" cy="255" r="10" fill={stage >= 1 ? "#EF4444" : "#22C55E"} />
                <circle cx="355" cy="255" r="10" fill={stage >= 2 ? "#EF4444" : "#F59E0B"} />
                <circle cx="605" cy="255" r="10" fill={stage >= 1 ? "#EF4444" : "#38BDF8"} />
                <circle cx="640" cy="255" r="10" fill={stage >= 2 ? "#EF4444" : "#22C55E"} />

                <rect x="130" y="320" width="90" height="38" rx="4" fill="#1E293B" />
                <line x1="155" y1="345" x2="150" y2="315" stroke="#CBD5E1" strokeWidth="5" />
                <circle cx="150" cy="312" r="7" fill="#38BDF8" />
                <line x1="195" y1="345" x2="205" y2="316" stroke="#CBD5E1" strokeWidth="5" />
                <circle cx="205" cy="313" r="7" fill="#F59E0B" />

                <ellipse cx="480" cy="342" rx="68" ry="22" fill="#1E293B" />
                <ellipse cx="480" cy="332" rx="54" ry="18" fill="#EF4444" />
                <text x="480" y="337" textAnchor="middle" fill="#FFFFFF" stroke="none" fontSize="13" fontWeight="bold" className="mono">
                  AUTO-SCREEN
                </text>

                <rect x="700" y="318" width="135" height="42" rx="4" fill="#1E293B" />
                <line x1="725" y1="339" x2="810" y2="339" stroke="#94A3B8" strokeWidth="4" />
                <rect x={735 + Math.min(55, progress * 65)} y="326" width="16" height="26" rx="2" fill="#FACC15" />
              </g>

              {/* Flames */}
              <g opacity={fireAlpha} stroke="#0F172A" strokeWidth="3.5" strokeLinejoin="round">
                <path
                  d="M220,285 Q200,210 250,185 Q245,235 280,210 Q290,150 330,175 Q340,225 370,210 Q375,260 350,285 Z"
                  fill="#F97316"
                />
                <path
                  d="M420,280 Q405,190 465,145 Q465,205 500,170 Q525,115 555,165 Q575,220 550,280 Z"
                  fill="#EF4444"
                />
                <path
                  d="M450,280 Q445,220 480,195 Q495,230 515,205 Q535,245 520,280 Z"
                  fill="#FACC15"
                />
                <path
                  d="M610,285 Q600,205 645,170 Q655,220 690,195 Q710,240 685,285 Z"
                  fill="#F97316"
                />
              </g>

              {/* Starburst Blast — pops in at full opacity */}
              <g opacity={blastAlpha >= 0.15 ? 1 : 0}>
                <polygon
                  points="480,32 542,112 668,66 632,158 756,192 648,248 718,334 578,302 536,382 478,308 380,368 398,274 220,244 334,178 268,94 402,126"
                  fill="#FACC15"
                  stroke="#0F172A"
                  strokeWidth="4.5"
                  strokeLinejoin="round"
                />
                <text
                  x="480"
                  y="196"
                  textAnchor="middle"
                  fill="#991B1B"
                  stroke="#0F172A"
                  strokeWidth="1.5"
                  fontSize="38"
                  fontWeight="900"
                >
                  KABOOM!
                </text>
                <text x="480" y="226" textAnchor="middle" fill="#111827" fontSize="13.5" fontWeight="bold" className="mono">
                  BIAS OVERLOAD — MACHINE BROKE
                </text>
                <path d="M165,140 Q180,120 195,140 T225,140" fill="none" stroke="#CBD5E1" strokeWidth="4" />
                <circle cx="790" cy="125" r="16" fill="#94A3B8" stroke="#0F172A" strokeWidth="3.5" strokeDasharray="6 4" />
              </g>
            </svg>

            <p className="text-xs text-[#94A3B8] mono text-center">
              Scroll to overload the console, trigger KABOOM!, and enter the BiasLens Release Gate
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
