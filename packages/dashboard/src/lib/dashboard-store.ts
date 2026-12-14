"use client";

import { useSyncExternalStore } from "react";
import type { Overview } from "@autoreshape/core";
import { api } from "./api";

export interface DashboardState {
  overview: Overview | null;
  error: string | null;
  loading: boolean;
  /** Client time of the last successful /overview response. */
  lastSuccessAt: number | null;
}

let state: DashboardState = { overview: null, error: null, loading: true, lastSuccessAt: null };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let subscribers = 0;
let intervalMs = 10_000;

function emit() {
  for (const listener of listeners) listener();
}

function restartTimer() {
  if (!timer) return;
  clearInterval(timer);
  timer = setInterval(() => void fetchOverview(), intervalMs);
}

async function fetchOverview(): Promise<void> {
  try {
    const overview = await api.overview();
    state = { overview, error: null, loading: false, lastSuccessAt: Date.now() };
  } catch (err) {
    state = {
      ...state,
      error: err instanceof Error ? err.message : String(err),
      loading: false,
    };
  }
  // Poll at the bot's monitor interval once known.
  const want = state.overview?.config.monitorIntervalMs;
  if (want && want > 0 && want !== intervalMs) {
    intervalMs = Math.max(3000, want);
    restartTimer();
  }
  emit();
}

function ensurePolling() {
  if (timer) return;
  void fetchOverview();
  timer = setInterval(() => void fetchOverview(), intervalMs);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  subscribers += 1;
  ensurePolling();
  return () => {
    listeners.delete(listener);
    subscribers -= 1;
    if (subscribers <= 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

const getSnapshot = () => state;
const getServerSnapshot = () => state;

/** Single shared polling source for the header and every page (prevents drift). */
export function useOverview(): DashboardState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export async function refresh(): Promise<void> {
  await fetchOverview();
}

export async function toggleEmergencyStop(): Promise<void> {
  await api.emergencyStop();
  await refresh();
}

export async function toggleDryRun(): Promise<void> {
  if (!state.overview) return;
  await api.updateConfig({ dryRun: !state.overview.config.dryRun });
  await refresh();
}
