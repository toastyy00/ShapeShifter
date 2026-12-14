"use client";

import { useSyncExternalStore } from "react";

export type ActivityFilter = "all" | "flip" | "position" | "config" | "error";

const KEY = "shapeshifter.activityFilter";
const VALID: ActivityFilter[] = ["all", "flip", "position", "config", "error"];

let current: ActivityFilter = "all";
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded) return;
  loaded = true;
  if (typeof window === "undefined") return;
  try {
    const value = window.sessionStorage.getItem(KEY);
    if (value && (VALID as string[]).includes(value)) current = value as ActivityFilter;
  } catch {
    /* storage unavailable */
  }
}

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => {
  load();
  return current;
};
const getServerSnapshot = () => "all" as ActivityFilter;

export function useActivityFilter(): ActivityFilter {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setActivityFilter(next: ActivityFilter): void {
  load();
  current = next;
  try {
    window.sessionStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable */
  }
  emit();
}
