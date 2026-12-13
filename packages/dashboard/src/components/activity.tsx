"use client";

import type { ActivityEvent } from "@autoreshape/core";
import { AlertTriangle, ArrowLeftRight, Check, Info, Layers, Power, Sliders, Wallet } from "./icons";
import { cleanActivityMessage, timeHMS } from "../lib/format";

interface Grouped extends ActivityEvent {
  count: number;
}

function group(events: ActivityEvent[]): Grouped[] {
  // Merge identical events (same position + category + level + message) regardless
  // of how far apart they are, so repeated toggles don't flood the feed.
  const out: Grouped[] = [];
  const seen = new Map<string, Grouped>();
  for (const ev of events) {
    const key = `${ev.positionId ?? ""}|${ev.category}|${ev.level}|${ev.message}`;
    const existing = seen.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    const entry: Grouped = { ...ev, count: 1 };
    seen.set(key, entry);
    out.push(entry);
  }
  return out;
}

function EventIcon({ event }: { event: ActivityEvent }) {
  if (event.level === "error" || event.level === "warn") return <AlertTriangle size={16} />;
  if (event.level === "success") return <Check size={16} />;
  switch (event.category) {
    case "flip":
      return <ArrowLeftRight size={16} />;
    case "position":
      return <Layers size={16} />;
    case "wallet":
      return <Wallet size={16} />;
    case "config":
      return <Sliders size={16} />;
    case "system":
      return <Power size={16} />;
    default:
      return <Info size={16} />;
  }
}

export function ActivityFeed({ events, limit = 20 }: { events: ActivityEvent[]; limit?: number }) {
  const grouped = group(events).slice(0, limit);

  if (grouped.length === 0) {
    return <div className="px-4 py-6 text-center text-[11px] text-dim">No activity yet.</div>;
  }

  return (
    <ol>
      {grouped.map((ev, i) => {
        const message = cleanActivityMessage(ev.message);
        return (
          <li
            key={`${ev.id}-${i}`}
            className="grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-2.5 border-b border-line px-4 py-2.5 last:border-b-0"
          >
            <span className="mt-0.5 text-dim" aria-hidden="true">
              <EventIcon event={ev} />
            </span>
            <div className="min-w-0">
              <small className="block text-[10px] uppercase tracking-[0.1em] text-dim">
                {ev.category}
              </small>
              <p
                className="line-clamp-2 whitespace-normal break-words text-[13px] text-muted"
                title={message}
              >
                {message}
                {ev.count > 1 ? <span className="text-dim"> x{ev.count}</span> : null}
              </p>
            </div>
            <time className="text-[11px] tabular-nums text-dim" title={ev.tsWib}>
              {timeHMS(ev.tsWib, ev.tsIso)}
            </time>
          </li>
        );
      })}
    </ol>
  );
}
