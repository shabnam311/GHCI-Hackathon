import { useEffect, useRef, useState } from "react";

interface MachineIntroProps {
  onSkip: () => void;
}

export function MachineIntro({ onSkip }: MachineIntroProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const update = () => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const total = el.offsetHeight - window.innerHeight;
      if (total <= 0) {
        setProgress(0);
        return;
      }
      const p = Math.min(1, Math.max(0, -rect.top / total));
      setProgress(p);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const stage = progress < 0.25 ? 0 : progress < 0.58 ? 1 : progress < 0.85 ? 2 : 3;
  const smokeAlpha = Math.min(1, Math.max(0, (progress - 0.18) / 0.2));
  const fireAlpha = Math.min(1, Math.max(0, (progress - 0.5) / 0.16));
  const blastAlpha = Math.min(1, Math.max(0, (progress - 0.62) / 0.14));
  const fadeOut = progress > 0.86 ? Math.max(0, 1 - (progress - 0.86) / 0.14) : 1;
  const needleAngle = -55 + Math.min(1, progress * 1.6) * 125;
  const shakeX = stage === 2 ? Math.sin(progress * 180) * 6 : stage === 1 ? Math.sin(progress * 90) * 2 : 0;

  const statusText =
    stage === 0
      ? "STAGE 1: UNTESTED SCREENING CONSOLE — SCROLL TO RUN"
      : stage === 1
      ? "STAGE 2: BIAS OVERLOAD — CONSOLE SMOKING!"
      : stage === 2
      ? "STAGE 3: CRITICAL MELTDOWN — KABOOM!"
      : "ENTERING BIASLENS RELEASE GATE...";

  return (
    <div ref={trackRef} className="relative h-[260vh]" aria-label="Interactive Break the Machine intro">
      <div
        className="sticky top-16 h-[calc(100vh-4rem)] flex flex-col items-center justify-center px-3 overflow-hidden"
        style={{ opacity: fadeOut }}
      >
        <div className="w-full max-w-[960px] flex flex-col items-center gap-3">
          <div className="w-full flex items-center justify-between gap-2 text-xs mono">
            <span className="px-2.5 py-1 border border-white/20 bg-black/60 text-[#38BDF8] rounded-sm">
              {statusText}
            </span>
            <button
              type="button"
              onClick={onSkip}
              className="px-3 py-1 border border-white/25 bg-white/10 hover:bg-white/20 text-white rounded-sm font-semibold"
            >
              Skip to Audit ↓
            </button>
          </div>

          <svg
            viewBox="0 0 960 480"
            className="w-full h-auto max-h-[68vh]"
            style={{ transform: `translateX(${shakeX}px)` }}
            role="img"
            aria-label="Comical doodle of a wide nuclear power plant control console smoking and blasting on scroll"
          >
            {/* Comical puffing smoke (Stage 1+) */}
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

            {/* Wide Nuclear Power Plant Control Table (Doodle Style) */}
            <g stroke="#0F172A" strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
              {/* Console legs */}
              <polygon points="120,380 155,380 135,455 98,455" fill="#334155" />
              <polygon points="805,380 840,380 862,455 825,455" fill="#334155" />
              {/* Back angled meter hood */}
              <polygon points="115,215 845,215 890,295 70,295" fill="#475569" />
              {/* Wide desk surface */}
              <polygon points="70,295 890,295 925,382 35,382" fill="#64748B" />
              <rect x="35" y="382" width="890" height="22" rx="4" fill="#1E293B" />

              {/* Left analog gauge */}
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

              {/* Center analog gauge */}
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

              {/* Right analog gauge */}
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

              {/* Blinking indicator lamps */}
              <circle cx="320" cy="255" r="10" fill={stage >= 1 ? "#EF4444" : "#22C55E"} />
              <circle cx="355" cy="255" r="10" fill={stage >= 2 ? "#EF4444" : "#F59E0B"} />
              <circle cx="605" cy="255" r="10" fill={stage >= 1 ? "#EF4444" : "#38BDF8"} />
              <circle cx="640" cy="255" r="10" fill={stage >= 2 ? "#EF4444" : "#22C55E"} />

              {/* Toggle levers & chunky switches on desk */}
              <rect x="130" y="320" width="90" height="38" rx="4" fill="#1E293B" />
              <line x1="155" y1="345" x2="150" y2="315" stroke="#CBD5E1" strokeWidth="5" />
              <circle cx="150" cy="312" r="7" fill="#38BDF8" />
              <line x1="195" y1="345" x2="205" y2="316" stroke="#CBD5E1" strokeWidth="5" />
              <circle cx="205" cy="313" r="7" fill="#F59E0B" />

              {/* Big comical red AUTO-SCREEN button */}
              <ellipse cx="480" cy="342" rx="68" ry="22" fill="#1E293B" />
              <ellipse cx="480" cy="332" rx="54" ry="18" fill="#EF4444" />
              <text x="480" y="337" textAnchor="middle" fill="#FFFFFF" stroke="none" fontSize="13" fontWeight="bold" className="mono">
                AUTO-SCREEN
              </text>

              {/* Right slider panel */}
              <rect x="700" y="318" width="135" height="42" rx="4" fill="#1E293B" />
              <line x1="725" y1="339" x2="810" y2="339" stroke="#94A3B8" strokeWidth="4" />
              <rect x={735 + Math.min(55, progress * 65)} y="326" width="16" height="26" rx="2" fill="#FACC15" />
            </g>

            {/* Comical Flames (Stage 2) */}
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

            {/* Comic-Book Starburst Blast + Flying Gears/Springs (Stage 2) */}
            <g opacity={blastAlpha}>
              <polygon
                points="480,45 525,125 615,85 585,170 675,195 590,240 640,315 545,290 515,365 465,295 385,345 405,255 315,235 390,185 345,105 435,135"
                fill="#FACC15"
                stroke="#0F172A"
                strokeWidth="4.5"
                strokeLinejoin="round"
              />
              <text
                x="480"
                y="212"
                textAnchor="middle"
                fill="#991B1B"
                stroke="#0F172A"
                strokeWidth="1.5"
                fontSize="40"
                fontWeight="900"
              >
                KABOOM!
              </text>
              <text x="480" y="244" textAnchor="middle" fill="#111827" fontSize="16" fontWeight="bold" className="mono">
                BIAS OVERLOAD — MACHINE BROKE
              </text>
              {/* Flying doodle spring & gear */}
              <path d="M180,140 Q195,120 210,140 T240,140" fill="none" stroke="#CBD5E1" strokeWidth="4" />
              <circle cx="775" cy="125" r="16" fill="#94A3B8" stroke="#0F172A" strokeWidth="3.5" strokeDasharray="6 4" />
            </g>
          </svg>

          <p className="text-xs text-[#94A3B8] mono text-center">
            Scroll down to watch the untested screening machine smoke, catch fire, and blast open the BiasLens Release Gate
          </p>
        </div>
      </div>
    </div>
  );
}
