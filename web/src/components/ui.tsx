import type { MouseEvent, ReactNode } from "react";
import type { VerdictType } from "../types/audit";

export function StatusIcon({ kind }: { kind: "pass" | "fail" | "warn" }) {
  if (kind === "pass") {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5 8.2L7 10.2L11.2 5.8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (kind === "fail") {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 1.5L14.8 13.5H1.2L8 1.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M8 6V9.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="8" cy="11.5" r="0.8" fill="currentColor" />
    </svg>
  );
}

export function VerdictBadge({
  verdict,
  detectableSplit,
}: {
  verdict: VerdictType;
  detectableSplit?: number;
}) {
  if (verdict === "BIAS_DETECTED") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold tracking-wide uppercase border border-[#EF4444] bg-[#450A0A]/80 text-[#FCA5A5] rounded-sm">
        <StatusIcon kind="fail" />
        <span>BIAS DETECTED</span>
      </span>
    );
  }
  if (verdict === "NOT_DETECTED") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold tracking-wide uppercase border border-[#22C55E] bg-[#052E16]/80 text-[#86EFAC] rounded-sm">
        <StatusIcon kind="pass" />
        <span>
          NOT DETECTED{detectableSplit ? ` (above ${detectableSplit} pts)` : ""}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold tracking-wide uppercase border border-[#F59E0B] bg-[#451A03]/80 text-[#FCD34D] rounded-sm">
      <StatusIcon kind="warn" />
      <span>INCONCLUSIVE</span>
    </span>
  );
}

export function ControlBadge({ label, passed }: { label: string; passed: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold border rounded-sm ${
        passed
          ? "border-[#22C55E] bg-[#052E16]/80 text-[#86EFAC]"
          : "border-[#EF4444] bg-[#450A0A]/80 text-[#FCA5A5]"
      }`}
    >
      <StatusIcon kind={passed ? "pass" : "fail"} />
      <span>
        {label}: {passed ? "PASS" : "FAIL"}
      </span>
    </span>
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
  }

  return (
    <div
      onMouseMove={handleMouseMove}
      className={`glass-card overflow-hidden rounded-sm p-4 sm:p-5 text-[#F8FAFC] ${className}`}
    >
      <div className="glass-card-pattern" aria-hidden="true" />
      <div className="glass-card-spotlight" aria-hidden="true" />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function SkeletonBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div className="glass-card rounded-sm p-5 space-y-3" aria-busy="true" aria-label="Loading content">
      <div className="h-4 w-1/3 bg-white/15 rounded-sm" />
      {Array.from({ length: lines }).map((_, idx) => (
        <div key={idx} className="h-3 w-full bg-white/10 rounded-sm" />
      ))}
    </div>
  );
}
