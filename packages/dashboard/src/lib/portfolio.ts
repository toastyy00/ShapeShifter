import type { PositionSnapshot } from "@autoreshape/core";

const SOL_MINT = "So11111111111111111111111111111111111111112";

/** SOL-equivalent value of an open position. */
export function solValue(snap: PositionSnapshot): number {
  const p = snap.position;
  const quoteIsSol = p.quoteToken.mint === SOL_MINT;
  const baseIsSol = p.baseToken.mint === SOL_MINT;
  if (quoteIsSol) return snap.totalYHuman + snap.totalXHuman * snap.activePrice;
  if (baseIsSol) return snap.totalXHuman + snap.totalYHuman * snap.activePrice;
  return snap.totalYHuman;
}

/** SOL-weighted PnL across active positions only. */
export function weightedActivePnl(positions: PositionSnapshot[]): number | null {
  let weighted = 0;
  let weight = 0;
  for (const snap of positions) {
    if (snap.position.status !== "active") continue;
    const value = solValue(snap);
    weighted += (snap.pnlPct ?? snap.priceDeltaPct) * value;
    weight += value;
  }
  return weight > 0 ? weighted / weight : null;
}
