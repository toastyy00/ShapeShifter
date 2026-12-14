"use client";

import { AlertTriangle } from "./icons";
import { useFreshness } from "../lib/freshness";

function join(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export function FreshnessIndicator({ className }: { className?: string }) {
  const { status, ageLabel } = useFreshness();
  const stale = status === "stale" || status === "disconnected";
  const label =
    status === "fresh"
      ? `Updated ${ageLabel} ago`
      : status === "stale"
        ? `Stale ${ageLabel}`
        : status === "disconnected"
          ? "Disconnected"
          : "Connecting";
  const announce =
    status === "fresh"
      ? "Data fresh"
      : status === "stale"
        ? "Data stale"
        : status === "disconnected"
          ? "Disconnected"
          : "Connecting";

  return (
    <span
      className={join(
        "inline-flex min-w-0 items-center gap-1.5 text-[10px] uppercase tracking-[0.08em]",
        stale ? "text-dim" : "text-muted",
        className,
      )}
      title={label}
    >
      {stale ? (
        <span className="h-2 w-2 shrink-0 border border-current" aria-hidden="true" />
      ) : (
        <span className="h-2 w-2 shrink-0 bg-current" aria-hidden="true" />
      )}
      {stale ? <AlertTriangle size={12} /> : null}
      <span className="truncate">{label}</span>
      <span className="sr-only" aria-live="polite">
        {announce}
      </span>
    </span>
  );
}

export function FreshnessBanner({ className }: { className?: string }) {
  const { status, ageLabel, hasData } = useFreshness();
  if (status !== "stale" && status !== "disconnected") return null;

  const text =
    !hasData
      ? status === "disconnected"
        ? "Disconnected. Retrying..."
        : "Waiting for data. Retrying..."
      : status === "disconnected"
        ? `Disconnected. Data may be outdated. Last update ${ageLabel} ago. Retrying...`
        : `Data may be outdated. Last update ${ageLabel} ago. Retrying...`;

  return (
    <div
      className={join(
        "flex items-center gap-2 border-b border-line bg-panel2 px-4 py-1.5 text-[11px] text-muted",
        className,
      )}
    >
      <AlertTriangle size={12} />
      <span className="min-w-0 truncate">{text}</span>
    </div>
  );
}
