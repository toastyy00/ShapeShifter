"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { refresh, useOverview } from "../lib/dashboard-store";
import { pct } from "../lib/format";
import { weightedActivePnl } from "../lib/portfolio";
import { clearPositionFocus, requestPositionFocus, usePositionFocus } from "../lib/position-focus";
import { ActivityFeed } from "../components/activity";
import { ActivityFilterButton } from "../components/activity-filter-button";
import { PositionCard } from "../components/position-card";
import { ArrowLeftRight, TrendingUp } from "../components/icons";
import { Card, CardHeader, Empty, PageHeader } from "../components/ui";

function binsOf(snap: { binDelta: number; position: { flipBins: number } }): number {
  const total = Math.max(1, snap.position.flipBins || 14);
  return Math.max(0, Math.min(total, Math.round(snap.binDelta)));
}

export default function OverviewPage() {
  const { overview, error } = useOverview();
  const [busy, setBusy] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<"nearest" | "pnl">("nearest");
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [flashId, setFlashId] = useState<string | null>(null);
  const initialized = useRef(false);
  const focus = usePositionFocus();

  useEffect(() => {
    if (!initialized.current && overview && overview.positions.length > 0) {
      initialized.current = true;
      const top = [...overview.positions].sort((a, b) =>
        sortMode === "nearest"
          ? binsOf(b) - binsOf(a)
          : (b.pnlPct ?? b.priceDeltaPct) - (a.pnlPct ?? a.priceDeltaPct),
      )[0];
      setOpenIds(new Set([top.position.id]));
    }
  }, [overview]);

  useEffect(() => {
    if (!focus || !overview) return;
    if (!overview.positions.some((s) => s.position.id === focus.id)) return;
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.add(focus.id);
      return next;
    });
    setFlashId(focus.id);
    const scrollTimer = window.setTimeout(() => {
      document.getElementById(`position-${focus.id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 60);
    const clearTimer = window.setTimeout(() => {
      setFlashId(null);
      clearPositionFocus(focus.nonce);
    }, 1600);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.nonce]);

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  if (!overview) {
    return error ? <Empty>Cannot reach bot API. Is the bot running?</Empty> : <div className="text-[11px] text-dim">loading</div>;
  }

  const positions = overview.positions;
  const positionIds = new Set(positions.map((s) => s.position.id));
  const activeCount = positions.filter((s) => s.position.status === "active").length;
  const pausedCount = positions.filter((s) => s.position.status === "paused").length;

  const pnlWeighted = weightedActivePnl(positions);

  const summary = `${activeCount} active${pausedCount ? `, ${pausedCount} paused` : ""}${
    pnlWeighted !== null ? `  PnL ${pct(pnlWeighted)}` : ""
  }`;

  const ordered = [...positions].sort((a, b) =>
    sortMode === "nearest"
      ? binsOf(b) - binsOf(a)
      : (b.pnlPct ?? b.priceDeltaPct) - (a.pnlPct ?? a.priceDeltaPct),
  );

  const toggleOpen = (id: string) =>
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Overview" />

      <div className="flex flex-col gap-4 tab:grid tab:grid-cols-[minmax(0,1fr)_340px] desk:flex desk:flex-col">
        <Card className="desk:mx-auto desk:w-full desk:max-w-[1000px]">
          <CardHeader
            title="Positions"
            right={
              <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                <span className="text-[11px] text-muted">{summary}</span>
                <button
                  type="button"
                  aria-label={sortMode === "nearest" ? "Sort by PnL" : "Sort by nearest flip"}
                  title={
                    sortMode === "nearest"
                      ? "Sorted by nearest flip — click for PnL"
                      : "Sorted by PnL — click for nearest flip"
                  }
                  onClick={() => setSortMode((m) => (m === "nearest" ? "pnl" : "nearest"))}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center border border-line text-muted hover:border-line2 hover:text-fg"
                >
                  {sortMode === "nearest" ? <ArrowLeftRight size={14} /> : <TrendingUp size={14} />}
                </button>
              </div>
            }
          />
          {positions.length === 0 ? (
            <div className="px-4 py-3 text-[13px] text-muted">
              No open positions. Start one from Positions.
            </div>
          ) : (
            ordered.map((snap) => {
              const id = snap.position.id;
              return (
                <PositionCard
                  key={id}
                  snap={snap}
                  takeProfitPctDefault={overview.config.defaultTakeProfitPct}
                  stopLossPctDefault={overview.config.defaultStopLossPct}
                  open={openIds.has(id)}
                  onToggle={() => toggleOpen(id)}
                  busy={busy === id}
                  flash={flashId === id}
                  actions={{
                    onFlip: () => act(id, () => api.flip(id)),
                    onAuto: (next) => act(id, () => api.setAutoFlip(id, next)),
                    onTakeProfit: (next) => act(id, () => api.setTakeProfit(id, next)),
                    onStopLoss: (next) => act(id, () => api.setStopLoss(id, next)),
                    onPause: () =>
                      act(id, () =>
                        snap.position.status === "paused" ? api.resume(id) : api.pause(id),
                      ),
                    onClose: () => act(id, () => api.close(id)),
                  }}
                />
              );
            })
          )}
        </Card>

        <Card className="desk:mx-auto desk:w-full desk:max-w-[1000px] wide:hidden">
          <CardHeader
            title="Activity"
            left={<ActivityFilterButton />}
            right={<span className="text-[10px] uppercase tracking-[0.14em] text-dim">Latest</span>}
          />
          <div className="max-h-[420px] overflow-y-auto [@media(max-width:719px)]:max-h-[300px]">
            <ActivityFeed
              events={overview.activity}
              limit={20}
              cluster={overview.config.cluster}
              positionIds={positionIds}
              onJump={requestPositionFocus}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
