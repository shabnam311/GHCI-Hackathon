import { useCallback, useEffect, useState } from "react";
import type { UiDemoState } from "./types/audit";

export type RouteMatch =
  | { name: "new" }
  | { name: "progress"; runId: string }
  | { name: "results"; runId: string }
  | { name: "evidence"; runId: string }
  | { name: "remediation"; runId: string };

export function parseRoute(pathname: string): RouteMatch {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/") return { name: "new" };

  const progressMatch = clean.match(/^\/runs\/([^/]+)\/progress$/);
  if (progressMatch) return { name: "progress", runId: decodeURIComponent(progressMatch[1]) };

  const evidenceMatch = clean.match(/^\/runs\/([^/]+)\/evidence$/);
  if (evidenceMatch) return { name: "evidence", runId: decodeURIComponent(evidenceMatch[1]) };

  const remediationMatch = clean.match(/^\/runs\/([^/]+)\/remediation$/);
  if (remediationMatch) return { name: "remediation", runId: decodeURIComponent(remediationMatch[1]) };

  const resultsMatch = clean.match(/^\/runs\/([^/]+)$/);
  if (resultsMatch) return { name: "results", runId: decodeURIComponent(resultsMatch[1]) };

  return { name: "new" };
}

export function parseDemoState(search: string): UiDemoState {
  const params = new URLSearchParams(search);
  const raw = params.get("state");
  if (
    raw === "empty" ||
    raw === "loading" ||
    raw === "partial_failure" ||
    raw === "rate_limited" ||
    raw === "inconclusive"
  ) {
    return raw;
  }
  return "default";
}

export function useAppRouter() {
  const [route, setRoute] = useState<RouteMatch>(() => parseRoute(window.location.pathname));
  const [demoState, setDemoState] = useState<UiDemoState>(() =>
    parseDemoState(window.location.search)
  );

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute(window.location.pathname));
      setDemoState(parseDemoState(window.location.search));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = useCallback(
    (path: string, nextState?: UiDemoState) => {
      const targetState = nextState ?? demoState;
      const query = targetState !== "default" ? `?state=${targetState}` : "";
      window.history.pushState({}, "", `${path}${query}`);
      setRoute(parseRoute(path));
      setDemoState(targetState);
    },
    [demoState]
  );

  const updateDemoState = useCallback((nextState: UiDemoState) => {
    const url = new URL(window.location.href);
    if (nextState === "default") {
      url.searchParams.delete("state");
    } else {
      url.searchParams.set("state", nextState);
    }
    window.history.replaceState({}, "", `${url.pathname}${url.search}`);
    setDemoState(nextState);
  }, []);

  return { route, demoState, navigate, updateDemoState };
}
