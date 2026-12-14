"use client";

import { useSyncExternalStore } from "react";

export interface PositionFocus {
  id: string;
  nonce: number;
}

let current: PositionFocus | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => current;
const getServerSnapshot = () => null;

/** Ask the Overview page to expand, scroll to, and flash a position card. */
export function requestPositionFocus(id: string): void {
  current = { id, nonce: Date.now() + Math.random() };
  emit();
}

export function clearPositionFocus(nonce: number): void {
  if (current?.nonce !== nonce) return;
  current = null;
  emit();
}

export function usePositionFocus(): PositionFocus | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
