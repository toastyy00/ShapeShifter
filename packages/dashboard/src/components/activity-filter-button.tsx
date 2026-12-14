"use client";

import { AlertTriangle, ArrowLeftRight, Info, Layers, Sliders } from "./icons";
import { setActivityFilter, useActivityFilter, type ActivityFilter } from "../lib/activity-filter";

const ORDER: Array<{
  key: ActivityFilter;
  label: string;
  Icon: typeof Info;
}> = [
  { key: "all", label: "All", Icon: Info },
  { key: "flip", label: "Flip", Icon: ArrowLeftRight },
  { key: "position", label: "Position", Icon: Layers },
  { key: "config", label: "Config", Icon: Sliders },
  { key: "error", label: "Error", Icon: AlertTriangle },
];

export function ActivityFilterButton() {
  const filter = useActivityFilter();
  const index = Math.max(0, ORDER.findIndex((item) => item.key === filter));
  const current = ORDER[index];
  const next = ORDER[(index + 1) % ORDER.length];
  const Icon = current.Icon;

  return (
    <button
      type="button"
      aria-label={`Activity filter: ${current.label}. Click for ${next.label}`}
      title={`Activity filter: ${current.label} — click for ${next.label}`}
      onClick={() => setActivityFilter(next.key)}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center text-dim transition-colors hover:text-fg focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg"
    >
      <Icon size={12} />
    </button>
  );
}
