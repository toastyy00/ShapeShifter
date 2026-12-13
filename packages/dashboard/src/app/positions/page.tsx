"use client";

import { useState } from "react";
import type { PositionSnapshot } from "@autoreshape/core";
import { api } from "../../lib/api";
import { refresh, useOverview } from "../../lib/dashboard-store";
import { amount, num, pct, solAmount } from "../../lib/format";
import { NewPositionSheet } from "../../components/new-position";
import { PositionCard } from "../../components/position-card";
import { ConfirmDialog } from "../../components/overlay";
import { Menu } from "../../components/menu";
import { ArrowLeftRight, Pause, Play, Plus, X } from "../../components/icons";
import { AddrButton, Badge, Button, Empty, PageHeader, Toggle, cx } from "../../components/ui";

type Filter = "all" | "active" | "paused";

function pairName(snap: PositionSnapshot): string {
  return `${snap.position.baseToken.symbol}-${snap.position.quoteToken.symbol}`;
}

export default function PositionsPage() {
  const { overview, error } = useOverview();
  const [busy, setBusy] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [closeId, setCloseId] = useState<string | null>(null);
  const [flipId, setFlipId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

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
          <Button variant="primary" onClick={() => setNewOpen(true)}>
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
      </div>

      {/* Mobile / tablet: collapsible cards */}
      <div className="border border-line bg-panel lg:hidden">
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
              takeProfitPctDefault={overview.config.defaultTakeProfitPct}
              stopLossPctDefault={overview.config.defaultStopLossPct}
              {...actionProps(snap)}
            />
          ))
        )}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto border border-line bg-panel lg:block">
        {positions.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11px] text-dim">No positions match.</div>
        ) : (
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-[0.12em] text-dim">
                <th className="px-3 py-2 font-normal">Pair</th>
                <th className="px-3 py-2 font-normal">Price</th>
                <th className="px-3 py-2 font-normal">PnL</th>
                <th className="px-3 py-2 font-normal">Composition</th>
                <th className="px-3 py-2 font-normal">Flips</th>
                <th className="px-3 py-2 font-normal">Actions</th>
                <th className="px-3 py-2 font-normal">Pool</th>
                <th className="px-3 py-2 font-normal">Opened</th>
              </tr>
            </thead>
            <tbody>
              {positions.map((snap) => {
                const p = snap.position;
                const id = p.id;
                const autoOn = p.autoFlip ?? p.managed !== false;
                const tpPct = overview.config.defaultTakeProfitPct;
                const slPct = overview.config.defaultStopLossPct;
                const tpOn = p.takeProfitEnabled === true && tpPct > 0;
                const slOn = p.stopLossEnabled === true && slPct > 0;
                return (
                  <tr
                    key={id}
                    className={cx(
                      "border-b border-line/60 align-middle last:border-b-0",
                      p.status === "paused" && "opacity-[0.55]",
                    )}
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-bold text-fg">{pairName(snap)}</span>
                        {p.status === "paused" ? <Badge square="outline">paused</Badge> : null}
                      </div>
                      <AddrButton address={id} head={4} tail={4} label="Copy address" />
                    </td>
                    <td className="px-3 py-2 text-fg">{num(snap.activePrice)}</td>
                    <td className="px-3 py-2 text-muted">
                      {snap.pnlSol !== undefined ? (
                        <>
                          {snap.pnlSol > 0 ? "+" : ""}
                          {solAmount(snap.pnlSol)} SOL
                          {snap.pnlPct !== undefined ? (
                            <span className="text-dim"> ({pct(snap.pnlPct)})</span>
                          ) : null}
                        </>
                      ) : (
                        pct(snap.pnlPct ?? snap.priceDeltaPct)
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted">
                      {amount(snap.totalXHuman, p.baseToken.symbol)} / {amount(snap.totalYHuman, p.quoteToken.symbol)}
                    </td>
                    <td className="px-3 py-2 text-fg">{p.flips}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <Button onClick={() => setFlipId(id)} disabled={busy === id}>
                          <ArrowLeftRight size={12} />
                          Flip
                        </Button>
                        <Toggle
                          on={autoOn}
                          onClick={() => act(id, () => api.setAutoFlip(id, !autoOn))}
                          disabled={busy === id}
                          label="Auto"
                        />
                        <Toggle
                          on={tpOn}
                          onClick={() => act(id, () => api.setTakeProfit(id, !tpOn))}
                          disabled={busy === id || tpPct <= 0}
                          label="TP"
                        />
                        <Toggle
                          on={slOn}
                          onClick={() => act(id, () => api.setStopLoss(id, !slOn))}
                          disabled={busy === id || slPct <= 0}
                          label="SL"
                        />
                        <Menu
                          label="Position actions"
                          items={[
                            {
                              label: p.status === "paused" ? "Resume" : "Pause",
                              icon: p.status === "paused" ? <Play size={14} /> : <Pause size={14} />,
                              onClick: () =>
                                act(id, () => (p.status === "paused" ? api.resume(id) : api.pause(id))),
                            },
                            {
                              label: "Close position",
                              icon: <X size={14} />,
                              danger: true,
                              onClick: () => setCloseId(id),
                            },
                          ]}
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted">
                      <AddrButton address={p.poolAddress} head={4} tail={4} label="Copy pool address" />
                    </td>
                    <td className="px-3 py-2 text-dim">{p.createdAt.slice(0, 10)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <NewPositionSheet open={newOpen} onClose={() => setNewOpen(false)} overview={overview} />

      <ConfirmDialog
        open={flipId !== null}
        title="Flip position"
        message="Withdraw the token side and re-add it to the same position?"
        confirmLabel="Flip now"
        onCancel={() => setFlipId(null)}
        onConfirm={() => {
          const id = flipId;
          setFlipId(null);
          if (id) void act(id, () => api.flip(id));
        }}
      />

      <ConfirmDialog
        open={closeId !== null}
        title="Close position"
        message="Close this position and withdraw liquidity? This cannot be undone."
        confirmLabel="Confirm close"
        onCancel={() => setCloseId(null)}
        onConfirm={() => {
          const id = closeId;
          setCloseId(null);
          if (id) void act(id, () => api.close(id));
        }}
      />
    </div>
  );
}
