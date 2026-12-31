import type { ReactNode } from "react";
import type { VerdictType } from "../types/audit";

export function StatusIcon({ kind }: { kind: "pass" | "fail" | "warn" }) {
  if (kind === "pass") {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M5 8.2L7 10.2L11.2 5.8"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (kind === "fail") {
    return (
      <svg className="w-4 h-4 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="7" stroke="currentColor" strokeWidth="1.75" />
        <path
          d="M5.5 5.5L10.5 10.5M10.5 5.5L5.5 10.5"
          stroke="currentColor"
          strokeWidth="1.75"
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
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M8 6V9.2" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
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
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold tracking-wide uppercase border-[3px] border-[var(--ink)] bg-[var(--verdict-bad)] text-[var(--ink)] rounded-none">
        <StatusIcon kind="fail" />
        <span>BIAS DETECTED</span>
      </span>
    );
  }
  if (verdict === "NOT_DETECTED") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold tracking-wide uppercase border-[3px] border-[var(--ink)] bg-[var(--verdict-good)] text-[var(--ink)] rounded-none">
        <StatusIcon kind="pass" />
        <span>
          NOT DETECTED{detectableSplit ? ` (above ${detectableSplit} pts)` : ""}
        </span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold tracking-wide uppercase border-[3px] border-[var(--ink)] bg-[var(--verdict-inc)] text-[var(--ink)] rounded-none">
      <StatusIcon kind="warn" />
      <span>INCONCLUSIVE</span>
    </span>
  );
}

export function ControlBadge({ label, passed }: { label: string; passed: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold border-[3px] border-[var(--ink)] text-[var(--ink)] rounded-none ${
        passed ? "bg-[var(--verdict-good)]" : "bg-[var(--verdict-bad)]"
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
    <div className={`brutal-panel p-4 sm:p-5 text-[var(--ink)] ${className}`}>
      {children}
    </div>
  );
}

export function SkeletonBlock({ lines = 3 }: { lines?: number }) {
  return (
    <div className="brutal-panel p-4 space-y-2.5 animate-pulse" aria-busy="true">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-3 bg-[var(--ink)]/20"
          style={{ width: idx === 0 ? "55%" : idx === lines - 1 ? "72%" : "90%" }}
        />
      ))}
    </div>
  );
}
