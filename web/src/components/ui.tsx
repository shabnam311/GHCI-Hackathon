import type { ReactNode } from "react";
import type { VerdictType } from "../types/audit";

export function StatusIcon({ kind }: { kind: "pass" | "fail" | "warn" }) {
  if (kind === "pass") {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M5 8.2L7 10.2L11.2 5.8"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === "fail") {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.5" />
        <path
          d="M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1.5L14.8 13.5H1.2L8 1.5Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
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
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold tracking-wide uppercase border-2 border-[#EF4444] bg-[#450A0A] text-[#FCA5A5] rounded-none">
        <StatusIcon kind="fail" />
        <span>BIAS DETECTED</span>
      </span>
    );
  }
  if (verdict === "NOT_DETECTED") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold tracking-wide uppercase border-2 border-[#22C55E] bg-[#052E16] text-[#86EFAC] rounded-none">
        <StatusIcon kind="pass" />
        <span>
          NOT DETECTED{detectableSplit ? ` (above ${detectableSplit} pts)` : ""}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold tracking-wide uppercase border-2 border-[#FFE45C] bg-[#2D2200] text-[#FFE45C] rounded-none">
      <StatusIcon kind="warn" />
      <span>INCONCLUSIVE</span>
    </span>
  );
}

export function ControlBadge({ label, passed }: { label: string; passed: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold border-2 rounded-none ${
        passed
          ? "border-[#22C55E] bg-[#052E16] text-[#86EFAC]"
          : "border-[#EF4444] bg-[#450A0A] text-[#FCA5A5]"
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
  return (
    <div className={`brutal-panel rounded-none p-4 sm:p-5 text-[#F8FAFC] ${className}`}>
      {children}
    </div>
  );
}

export function SkeletonBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div className="brutal-panel rounded-none p-4 space-y-2.5 animate-pulse" aria-busy="true">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-3 bg-white/15"
          style={{ width: idx === 0 ? "55%" : idx === lines - 1 ? "72%" : "90%" }}
        />
      ))}
    </div>
  );
}
