"use client";

import { useState } from "react";
import type { PositionSnapshot } from "@autoreshape/core";
import { api } from "../../lib/api";
import { refresh, useOverview } from "../../lib/dashboard-store";
import { NewPositionSheet } from "../../components/new-position";
import { PositionCard } from "../../components/position-card";
import { Plus } from "../../components/icons";
import { Button, Empty, PageHeader } from "../../components/ui";

type Filter = "all" | "active" | "paused";

function pairName(snap: PositionSnapshot): string {
  return `${snap.position.baseToken.symbol}-${snap.position.quoteToken.symbol}`;
}

export default function PositionsPage() {
  const { overview, error } = useOverview();
  const [busy, setBusy] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [flashId, setFlashId] = useState<string | null>(null);

  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      await refresh();
    } finally {
      setBusy(null);
    }
  }

  function handleOpened(id: string) {
    setNewOpen(false);
    setFilter("all");
    setSearch("");
    setFlashId(id);
    window.setTimeout(() => {
      document.getElementById(`position-${id}`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }, 80);
    window.setTimeout(() => setFlashId(null), 1600);
  }

  if (!overview) {
    return error ? <Empty>Cannot reach bot API. Is the bot running?</Empty> : <div className="text-[11px] text-dim">loading</div>;
  }

  const all = overview.positions;
  const q = search.trim().toLowerCase();
  const positions = all.filter((snap) => {
    if (filter === "active" && snap.position.status !== "active") return false;
    if (filter === "paused" && snap.position.status !== "paused") return false;
    if (q && !pairName(snap).toLowerCase().includes(q)) return false;
    return true;
  });

  const actionProps = (snap: PositionSnapshot) => {
    const id = snap.position.id;
    const p = snap.position;
    return {
      busy: busy === id,
      actions: {
        onFlip: () => act(id, () => api.flip(id)),
        onAuto: (next: boolean) => act(id, () => api.setAutoFlip(id, next)),
        onTakeProfit: (next: boolean) => act(id, () => api.setTakeProfit(id, next)),
        onStopLoss: (next: boolean) => act(id, () => api.setStopLoss(id, next)),
        onPause: () =>
          act(id, () => (p.status === "paused" ? api.resume(id) : api.pause(id))),
        onClose: () => act(id, () => api.close(id)),
      },
    };
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Positions"
        sub={`${all.length} open`}
        right={
          <Button variant="primary" className="desk:hidden" onClick={() => setNewOpen(true)}>
            <Plus size={16} />
            New position
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        {(["all", "active", "paused"] as Filter[]).map((f) => (
          <Button key={f} active={filter === f} onClick={() => setFilter(f)}>
            {f}
          </Button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search pair"
          aria-label="Search pair"
          className="h-11 w-full border border-line bg-bg px-2.5 text-base text-fg outline-none placeholder:text-faint focus:border-line2 tab:h-8 tab:w-48 tab:text-[13px]"
        />
        <div className="ml-auto hidden items-center desk:flex">
          <Button variant="primary" onClick={() => setNewOpen(true)}>
            <Plus size={16} />
            New position
          </Button>
        </div>
      </div>

      {/* Collapsible cards on every breakpoint */}
      <div className="border border-line bg-panel">
        {positions.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11px] text-dim">
            No positions match. Try another filter.
          </div>
        ) : (
          positions.map((snap) => (
            <PositionCard
              key={snap.position.id}
              snap={snap}
              extended
              defaultOpen
              takeProfitPctDefault={overview.config.defaultTakeProfitPct}
              stopLossPctDefault={overview.config.defaultStopLossPct}
              flash={flashId === snap.position.id}
              {...actionProps(snap)}
            />
          ))
        )}
      </div>

      <NewPositionSheet
        open={newOpen}
        onClose={() => setNewOpen(false)}
        onOpened={handleOpened}
        overview={overview}
      />

    </div>
  );
}
