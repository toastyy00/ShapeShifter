import type { LbPosition } from "@meteora-ag/dlmm";
import {
  positionXHuman,
  positionYHuman,
  toHumanAmount,
  type PoolMeta,
  type Position,
  type PositionBin,
  type PositionSnapshot,
} from "@autoreshape/core";
import type { App } from "./app.js";

export async function buildSnapshot(
  app: App,
  position: Position,
  lbPosition: LbPosition,
  metaArg?: PoolMeta,
  pnl?: { sol?: number; pct?: number },
): Promise<PositionSnapshot> {
  const data = lbPosition.positionData;
  const meta = metaArg ?? (await app.dlmm.getPoolMeta(position.poolAddress));
  const xHuman = positionXHuman(data, position.baseToken.decimals);
  const yHuman = positionYHuman(data, position.quoteToken.decimals);
  // Price change derived from bin movement, so it is independent of token decimals.
  const ratio = Math.pow(1 + position.binStep / 10_000, meta.activeBinId - position.entryBinId);
  const priceDeltaPct = (ratio - 1) * 100;
  const inRange =
    meta.activeBinId >= data.lowerBinId && meta.activeBinId <= data.upperBinId;

  // Real per-bin liquidity from the position data. Heights come from
  // positionLiquidity (constant between flips); token amounts tell SOL vs token.
  const baseDecimals = position.baseToken.decimals;
  const quoteDecimals = position.quoteToken.decimals;
  const lower = Math.min(data.lowerBinId, data.upperBinId);
  const upper = Math.max(data.lowerBinId, data.upperBinId);
  const byId = new Map(data.positionBinData.map((b) => [b.binId, b]));
  const step = 1 + position.binStep / 10_000;
  const bins: PositionBin[] = [];
  for (let binId = lower; binId <= upper; binId += 1) {
    const b = byId.get(binId);
    if (b) {
      bins.push({
        binId,
        price: Number(b.pricePerToken),
        liquidity: Number(b.positionLiquidity),
        base: toHumanAmount(b.positionXAmount, baseDecimals),
        quote: toHumanAmount(b.positionYAmount, quoteDecimals),
      });
    } else {
      bins.push({
        binId,
        price: meta.activePrice * Math.pow(step, binId - meta.activeBinId),
        liquidity: 0,
        base: 0,
        quote: 0,
      });
    }
  }
  const lowerPrice = bins.length > 0 ? bins[0].price : meta.activePrice;
  const upperPrice = bins.length > 0 ? bins[bins.length - 1].price : meta.activePrice;

  return {
    position,
    totalXAmount: data.totalXAmount,
    totalYAmount: data.totalYAmount,
    totalXHuman: xHuman,
    totalYHuman: yHuman,
    feeXHuman: toHumanAmount(data.feeX.toString(), position.baseToken.decimals),
    feeYHuman: toHumanAmount(data.feeY.toString(), position.quoteToken.decimals),
    activeBinId: meta.activeBinId,
    activePrice: meta.activePrice,
    priceDeltaPct,
    binDelta: position.entryBinId - meta.activeBinId,
    status: position.status === "closed" ? "closed" : inRange ? "in_range" : "out_of_range",
    pnlSol: pnl?.sol,
    pnlPct: pnl?.pct,
    bins,
    lowerPrice,
    upperPrice,
  };
}
