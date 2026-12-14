"use client";

import { Fragment } from "react";
import type { ActivityEvent, Cluster } from "@autoreshape/core";
import { AlertTriangle, ArrowLeftRight, Check, ExternalLink, Info, Layers, Power, Sliders, Wallet } from "./icons";
import { cleanActivityMessage, timeHMS } from "../lib/format";
import { setActivityFilter, useActivityFilter, type ActivityFilter } from "../lib/activity-filter";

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

function matches(ev: Grouped, filter: ActivityFilter): boolean {
  switch (filter) {
    case "flip":
      return ev.category === "flip";
    case "position":
      return ev.category === "position";
    case "config":
      return ev.category === "config";
    case "error":
      return ev.level === "error";
    default:
      return true;
  }
}

const WIB_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function wibDay(ev: ActivityEvent): string {
  const date = new Date(ev.tsIso);
  if (!Number.isNaN(date.getTime())) return WIB_DAY.format(date);
  return ev.tsWib.slice(0, 10);
}

function dayLabel(day: string, today: string, yesterday: string): string {
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  return day;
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

function solscanUrl(signature: string, cluster: Cluster): string {
  const base = `https://solscan.io/tx/${encodeURIComponent(signature)}`;
  return cluster === "mainnet-beta" ? base : `${base}?cluster=${encodeURIComponent(cluster)}`;
}

export function ActivityFeed({
  events,
  limit = 20,
  cluster = "mainnet-beta",
  positionIds,
  onJump,
}: {
  events: ActivityEvent[];
  limit?: number;
  cluster?: Cluster;
  positionIds?: Set<string>;
  onJump?: (positionId: string) => void;
}) {
  const filter = useActivityFilter();
  const grouped = group(events);
  const filtered = grouped.filter((ev) => matches(ev, filter));
  const visible = filtered.slice(0, limit);

  const now = new Date();
  const today = WIB_DAY.format(now);
  const yesterday = WIB_DAY.format(new Date(now.getTime() - 86_400_000));

  let lastDay = "";

  return (
    <div>
      {grouped.length === 0 ? (
        <div className="px-4 py-6 text-center text-[11px] text-dim">No activity yet.</div>
      ) : visible.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-6 text-[11px] text-dim">
          <span>No entries for this filter</span>
          <button
            type="button"
            onClick={() => setActivityFilter("all")}
            className="inline-flex min-h-11 items-center border border-line px-2 text-[10px] uppercase tracking-[0.08em] text-muted hover:border-line2 hover:text-fg tab:min-h-0 tab:py-1"
          >
            Show all
          </button>
        </div>
      ) : (
        <ol>
          {visible.map((ev, i) => {
            const message = cleanActivityMessage(ev.message);
            const day = wibDay(ev);
            const showDay = day !== lastDay;
            lastDay = day;
            const clickable = Boolean(ev.positionId && positionIds?.has(ev.positionId) && onJump);
            const unknownPosition = Boolean(ev.positionId && positionIds && !positionIds.has(ev.positionId));
            const isError = ev.level === "error";
            const tx = ev.txSignature;

            const jump = () => {
              if (!clickable || !ev.positionId || !onJump) return;
              onJump(ev.positionId);
            };

            return (
              <Fragment key={`${ev.id}-${i}`}>
                {showDay ? (
                  <li className="border-b border-line bg-panel2/40 px-4 py-1.5 text-[10px] uppercase tracking-[0.12em] text-dim">
                    {dayLabel(day, today, yesterday)}
                  </li>
                ) : null}
                <li
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={clickable ? jump : undefined}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return;
                    if (!clickable) return;
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      jump();
                    }
                  }}
                  className={
                    clickable
                      ? "grid cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-2.5 border-b border-line px-4 py-2.5 last:border-b-0 hover:bg-panel2/50 focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg"
                      : "grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-2.5 border-b border-line px-4 py-2.5 last:border-b-0"
                  }
                >
                  <span className="mt-0.5 text-dim" aria-hidden="true">
                    <EventIcon event={ev} />
                  </span>
                  <div className={unknownPosition ? "min-w-0 opacity-60" : "min-w-0"}>
                    <small className="block text-[10px] uppercase tracking-[0.1em] text-dim">
                      {isError ? "Error" : ev.category}
                    </small>
                    <p
                      className="line-clamp-2 whitespace-normal break-words text-[13px] text-muted"
                      title={message}
                    >
                      {message}
                      {ev.count > 1 ? <span className="text-dim"> x{ev.count}</span> : null}
                    </p>
                  </div>
                  <div className="flex items-start gap-1">
                    <time className="text-[11px] tabular-nums text-dim" title={ev.tsWib}>
                      {timeHMS(ev.tsWib, ev.tsIso)}
                    </time>
                    {tx ? (
                      <a
                        href={solscanUrl(tx, cluster)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label="View transaction"
                        title="View transaction"
                        onClick={(event) => event.stopPropagation()}
                        onKeyDown={(event) => event.stopPropagation()}
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-dim hover:text-fg tab:h-7 tab:w-7"
                      >
                        <ExternalLink size={12} />
                      </a>
                    ) : null}
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ol>
      )}
    </div>
  );
}
