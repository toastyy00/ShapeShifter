"use client";

import { useSyncExternalStore } from "react";
import { useOverview, type DashboardState } from "./dashboard-store";

export type FreshnessStatus = "connecting" | "fresh" | "stale" | "disconnected";

export interface Freshness {
  status: FreshnessStatus;
  ageMs: number;
  ageLabel: string;
  thresholdMs: number;
  stale: boolean;
  disconnected: boolean;
  hasData: boolean;
}

export function ageLabel(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  if (minutes <= 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

export function computeFreshness(
  state: Pick<DashboardState, "overview" | "error" | "lastSuccessAt">,
  now: number,
): Freshness {
  const interval = state.overview?.config.monitorIntervalMs ?? 15_000;
  const thresholdMs = Math.max(3 * interval, 45_000);
  const ageMs = state.lastSuccessAt ? Math.max(0, now - state.lastSuccessAt) : 0;
  const disconnected = Boolean(state.error);
  const stale = !disconnected && state.lastSuccessAt !== null && ageMs > thresholdMs;
  const status: FreshnessStatus = disconnected
    ? "disconnected"
    : state.lastSuccessAt === null
      ? "connecting"
      : stale
        ? "stale"
        : "fresh";
  return {
    status,
    ageMs,
    ageLabel: ageLabel(ageMs),
    thresholdMs,
    stale,
    disconnected,
    hasData: state.lastSuccessAt !== null,
  };
}

let now = Date.now();
const clockListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let visibilityBound = false;

function emitClock() {
  now = Date.now();
  for (const listener of clockListeners) listener();
}

function clearClock() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (visibilityBound) {
    document.removeEventListener("visibilitychange", emitClock);
    visibilityBound = false;
  }
}

function subscribeClock(listener: () => void) {
  clockListeners.add(listener);
  if (!timer) {
    now = Date.now();
    timer = setInterval(emitClock, 1000);
  }
  if (!visibilityBound && typeof document !== "undefined") {
    document.addEventListener("visibilitychange", emitClock);
    visibilityBound = true;
  }
  return () => {
    clockListeners.delete(listener);
    if (clockListeners.size === 0) clearClock();
  };
}

const getNow = () => now;
const getServerNow = () => 0;

export function useNow(): number {
  return useSyncExternalStore(subscribeClock, getNow, getServerNow);
}

export function useFreshness(): Freshness {
  const state = useOverview();
  const tick = useNow();
  return computeFreshness(state, tick || Date.now());
}

/** Primitive snapshot: re-renders only when the status itself changes. */
export function useFreshnessStatus(): FreshnessStatus {
  const state = useOverview();
  return useSyncExternalStore(
    subscribeClock,
    () => computeFreshness(state, Date.now()).status,
    () => "connecting",
  );
}
