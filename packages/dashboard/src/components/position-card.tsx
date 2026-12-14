"use client";

import { useState } from "react";
import type { PositionSnapshot } from "@autoreshape/core";
import { ArrowLeftRight, ChevronDown, Pause, Play, X } from "./icons";
import { Menu } from "./menu";
import { ConfirmDialog } from "./overlay";
import { AddrButton, Badge, Button, Toggle, cx } from "./ui";
import { amount, num, pct, solAmount } from "../lib/format";

const SOL_MINT = "So11111111111111111111111111111111111111112";

function clampBins(value: number, total: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(total, Math.round(value)));
}

function solValue(snap: PositionSnapshot): number {
  const p = snap.position;
  const quoteIsSol = p.quoteToken.mint === SOL_MINT;
  const baseIsSol = p.baseToken.mint === SOL_MINT;
  if (quoteIsSol) return snap.totalYHuman + snap.totalXHuman * snap.activePrice;
  if (baseIsSol) return snap.totalXHuman + snap.totalYHuman * snap.activePrice;
  return snap.totalYHuman;
}

function Segments({
  filled,
  total,
  hot,
  className,
}: {
  filled: number;
  total: number;
  hot: boolean;
  className?: string;
}) {
  return (
    <div
      className={cx("grid", className)}
      style={{ gridTemplateColumns: `repeat(${total}, minmax(0,1fr))` }}
      aria-hidden="true"
    >
      {Array.from({ length: total }).map((_, i) => (
        <i
          key={i}
          className={cx("block", i < filled ? (hot ? "bg-chart" : "bg-muted") : "bg-line")}
        />
      ))}
    </div>
  );
}

function Histogram({ snap }: { snap: PositionSnapshot }) {
  const bins = snap.bins ?? [];
  const p = snap.position;
  const total = Math.max(1, p.flipBins || 14);
  const solIsBase = p.baseToken.mint === SOL_MINT;
  const tokenSymbol = solIsBase ? p.quoteToken.symbol : p.baseToken.symbol;

  if (bins.length === 0) {
    return <div className="text-[11px] text-dim">No bin data</div>;
  }

  const lower = bins[0].binId;
  const upper = bins[bins.length - 1].binId;
  const count = bins.length;
  const maxLiq = Math.max(1, ...bins.map((b) => b.liquidity));
  const clampPct = (v: number) => Math.max(0, Math.min(100, v));
  const at = (binId: number) => clampPct(((binId - lower + 0.5) / count) * 100);
  const marker = at(snap.activeBinId);
  const flipBin = snap.activeBinId - total;
  const showFlip = flipBin >= lower && flipBin <= upper;
  const flipPct = at(flipBin);

  return (
    <div>
      <div className="relative h-16 border-b border-line bg-panel2/50">
        <div
          className="absolute inset-0 grid items-end gap-px"
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0,1fr))` }}
          role="img"
          aria-label="Position liquidity by bin"
        >
          {bins.map((b) => {
            const height = b.liquidity > 0 ? Math.max(1, (b.liquidity / maxLiq) * 100) : 0;
            const isToken = solIsBase ? b.quote > 0 : b.base > 0;
            return (
              <div
                key={b.binId}
                className={cx("w-full", isToken ? "bg-proxy" : "bg-chart")}
                style={{ height: `${height}%` }}
                title={`bin ${b.binId} · ${num(b.price)}${isToken ? ` · ${tokenSymbol}` : " · SOL"}`}
              />
            );
          })}
        </div>
        {showFlip ? (
          <div
            className="absolute inset-y-0 border-l border-dashed border-chart/70"
            style={{ left: `${flipPct}%` }}
            aria-hidden="true"
          />
        ) : null}
        <div
          className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-chart"
          style={{ left: `${marker}%` }}
          aria-hidden="true"
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-dim">
        <span title="Lower price">{num(snap.lowerPrice)}</span>
        <span className="text-faint">flip -{total} bins</span>
        <span title="Upper price">{num(snap.upperPrice)}</span>
      </div>
      <div className="mt-1 flex items-center gap-3 text-[10px] text-dim">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 bg-chart" aria-hidden="true" />
          SOL
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 bg-proxy" aria-hidden="true" />
          {tokenSymbol}
        </span>
      </div>
    </div>
  );
}

export interface PositionCardActions {
  onFlip: () => void;
  onAuto: (next: boolean) => void;
  onTakeProfit: (next: boolean) => void;
  onStopLoss: (next: boolean) => void;
  onPause: () => void;
  onClose: () => void;
}

export function PositionCard({
  snap,
  takeProfitPctDefault = 0,
  stopLossPctDefault = 0,
  open,
  onToggle,
  defaultOpen = false,
  extended,
  busy,
  actions,
}: {
  snap: PositionSnapshot;
  takeProfitPctDefault?: number;
  stopLossPctDefault?: number;
  open?: boolean;
  onToggle?: () => void;
  defaultOpen?: boolean;
  extended?: boolean;
  busy?: boolean;
  actions: PositionCardActions;
}) {
  const p = snap.position;
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmFlip, setConfirmFlip] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);

  const isOpen = open ?? internalOpen;
  const toggle = () => (onToggle ? onToggle() : setInternalOpen((v) => !v));

  const total = Math.max(1, p.flipBins || 14);
  const bins = clampBins(snap.binDelta, total);
  const hot = bins >= total - 4;
  const paused = p.status === "paused";
  const pair = `${p.baseToken.symbol}-${p.quoteToken.symbol}`;
  const autoOn = p.autoFlip ?? p.managed !== false;

  // Values come from Settings (global); the on/off state is per-position.
  const tpValue = Number.isFinite(takeProfitPctDefault) ? takeProfitPctDefault : 0;
  const slValue = Number.isFinite(stopLossPctDefault) ? stopLossPctDefault : 0;
  const tpAvailable = tpValue > 0;
  const slAvailable = slValue > 0;
  // TP/SL are opt-in: only an explicit `true` enables them (default off).
  const tpOn = p.takeProfitEnabled === true && tpAvailable;
  const slOn = p.stopLossEnabled === true && slAvailable;

  // Composition (SOL-equivalent split)
  const quoteIsSol = p.quoteToken.mint === SOL_MINT;
  const baseIsSol = p.baseToken.mint === SOL_MINT;
  let tokenAmount = snap.totalXHuman;
  let tokenSymbol = p.baseToken.symbol;
  let tokenValueSol = quoteIsSol ? snap.totalXHuman * snap.activePrice : 0;
  let solHuman = snap.totalYHuman;
  if (baseIsSol) {
    tokenAmount = snap.totalYHuman;
    tokenSymbol = p.quoteToken.symbol;
    tokenValueSol = snap.totalYHuman * snap.activePrice;
    solHuman = snap.totalXHuman;
  }
  const compTotal = tokenValueSol + solHuman;
  const tokenPct = compTotal > 0 ? Math.max(0, Math.min(100, (tokenValueSol / compTotal) * 100)) : 0;

  const pnl = snap.pnlPct ?? snap.priceDeltaPct;

  const menuItems = [
    {
      label: paused ? "Resume" : "Pause",
      icon: paused ? <Play size={14} /> : <Pause size={14} />,
      onClick: actions.onPause,
    },
    {
      label: "Close position",
      icon: <X size={14} />,
      danger: true,
      onClick: () => setConfirmClose(true),
    },
  ];

  return (
    <div className={cx("border-b border-line last:border-b-0", paused && "opacity-[0.55]")}>
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggle();
          }
        }}
        className="cursor-pointer px-4 py-3 focus-visible:outline focus-visible:outline-1 focus-visible:outline-fg"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <ChevronDown
            size={16}
            className={cx("shrink-0 text-dim transition-transform", isOpen && "rotate-180")}
          />
          <span className="text-[15px] font-bold text-fg">{pair}</span>
          {paused ? <Badge square="outline">paused</Badge> : null}
          <AddrButton address={p.id} head={3} tail={3} label="Copy address" />
          <span className="ml-auto" />
          <Menu items={menuItems} label="More actions" />
        </div>

        <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-2 pl-[26px]">
          <span className="whitespace-nowrap text-[12px] text-fg">
            {snap.pnlSol !== undefined ? (
              <>
                PnL {snap.pnlSol > 0 ? "+" : ""}
                {solAmount(snap.pnlSol)} SOL
                {snap.pnlPct !== undefined ? (
                  <span className="text-muted"> ({pct(snap.pnlPct)})</span>
                ) : null}
              </>
            ) : (
              <span className="text-muted">PnL {pct(pnl)}</span>
            )}
          </span>
          {!isOpen && (autoOn || tpOn || slOn) ? (
            <div className="ml-auto flex items-center gap-2">
              {autoOn ? (
                <>
                  <Segments filled={bins} total={total} hot={hot} className="h-2 w-16 gap-[1px] tab:w-24" />
                  <span className="hidden text-[11px] text-muted tab:inline">
                    {bins}/{total}
                  </span>
                </>
              ) : null}
              {tpOn ? <Badge>TP</Badge> : null}
              {slOn ? <Badge>SL</Badge> : null}
            </div>
          ) : null}
        </div>
      </div>

      {isOpen ? (
        <div className="flex flex-col gap-3.5 px-4 pb-4">
          <div>
            <div className="text-[10px] uppercase tracking-[0.14em] text-dim">Price</div>
            <div className="text-[20px] leading-tight text-fg">{num(snap.activePrice)}</div>
          </div>

          <Histogram snap={snap} />

          <div>
            <div className="flex h-1.5 bg-chart">
              <i className="ml-auto block bg-proxy" style={{ width: `${tokenPct}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-[12px] text-muted">
              <span>{amount(solHuman, "SOL")}</span>
              <span>{amount(tokenAmount, tokenSymbol)}</span>
            </div>
          </div>

          {autoOn ? (
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-[0.14em] text-dim">Flip progress</span>
                <span className="text-[11px] text-muted">
                  {bins} / {total} bins
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={bins}
                aria-valuemax={total}
                aria-valuemin={0}
                aria-label="Flip progress"
                className="mt-1.5"
              >
                <Segments filled={bins} total={total} hot={hot} className="h-2.5 w-full gap-[2px]" />
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2">
            <Toggle
              on={tpOn}
              disabled={!tpAvailable || busy}
              onClick={() => actions.onTakeProfit(!tpOn)}
              title={tpAvailable ? `Take profit ${tpOn ? "on" : "off"}` : "Set take profit % in Settings"}
              label={
                <>
                  <span className="hidden tab:inline">Take profit: </span>
                  <span className="tab:hidden">TP: </span>
                  {tpAvailable ? (p.takeProfitEnabled === true ? `+${tpValue}%` : "off") : "set in Settings"}
                </>
              }
            />
            <Toggle
              on={slOn}
              disabled={!slAvailable || busy}
              onClick={() => actions.onStopLoss(!slOn)}
              title={slAvailable ? `Stop loss ${slOn ? "on" : "off"}` : "Set stop loss % in Settings"}
              label={
                <>
                  <span className="hidden tab:inline">Stop loss: </span>
                  <span className="tab:hidden">SL: </span>
                  {slAvailable ? (p.stopLossEnabled === true ? `-${slValue}%` : "off") : "set in Settings"}
                </>
              }
            />
          </div>

          <div className="flex gap-2">
            <Button
              variant="primary"
              size="md"
              onClick={() => setConfirmFlip(true)}
              disabled={busy}
              className="flex-1"
            >
              <ArrowLeftRight size={16} />
              Flip now
            </Button>
            <Button
              size="md"
              active={autoOn}
              disabled={busy}
              onClick={() => actions.onAuto(!autoOn)}
            >
              Auto: {autoOn ? "on" : "off"}
            </Button>
          </div>

          {extended ? (
            <div className="border-t border-line/60 pt-2">
              <button
                type="button"
                onClick={() => setDetailsOpen((v) => !v)}
                aria-expanded={detailsOpen}
                className="flex items-center gap-1 text-[10px] uppercase tracking-[0.12em] text-dim hover:text-fg"
              >
                <ChevronDown
                  size={12}
                  className={cx("transition-transform", detailsOpen && "rotate-180")}
                />
                Details
              </button>
              {detailsOpen ? (
                <div className="mt-1.5 grid grid-cols-2 gap-1 text-[11px] text-muted">
                  <span className="text-dim">Flips</span>
                  <span className="text-right text-fg">{p.flips}</span>
                  <span className="text-dim">Pool</span>
                  <span className="flex items-center justify-end gap-1 text-fg">
                    <AddrButton address={p.poolAddress} head={4} tail={4} label="Copy pool address" />
                  </span>
                  <span className="text-dim">Opened</span>
                  <span className="text-right text-fg">{p.createdAt.slice(0, 10)}</span>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmFlip}
        title="Flip position"
        message={`Withdraw the token side of ${pair} and re-add it to the same position?`}
        confirmLabel="Flip now"
        onCancel={() => setConfirmFlip(false)}
        onConfirm={() => {
          setConfirmFlip(false);
          actions.onFlip();
        }}
      />

      <ConfirmDialog
        open={confirmClose}
        title="Close position"
        message={`Close ${pair} and withdraw liquidity? This cannot be undone.`}
        confirmLabel="Confirm close"
        onCancel={() => setConfirmClose(false)}
        onConfirm={() => {
          setConfirmClose(false);
          actions.onClose();
        }}
      />
    </div>
  );
}

export { solValue };
