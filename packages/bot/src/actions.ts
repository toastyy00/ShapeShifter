import {
  MAX_BINS_PER_POSITION,
  nowIso,
  SOL_DECIMALS,
  toRawAmount,
  type FlipResult,
  type Position,
} from "@autoreshape/core";
import type { App } from "./app.js";
import { short } from "./format.js";

export function pairOf(position: Position): string {
  return `${position.baseToken.symbol}-${position.quoteToken.symbol}`;
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function humanReason(reason: string): string {
  switch (reason) {
    case "no_token_side":
      return "no token side";
    case "dump":
      return "price drop";
    case "fully_converted":
      return "fully converted";
    default:
      return reason;
  }
}

export async function openPosition(
  app: App,
  input: { walletId: string; poolAddress?: string; amountHuman: number },
): Promise<{ position: Position; signatures: string[]; dryRun: boolean }> {
  const wallet = app.state.getWallet(input.walletId);
  if (!wallet) throw new Error("Wallet not found");

  const poolAddress = input.poolAddress || app.config.defaultPoolAddress;
  if (!poolAddress) throw new Error("No pool address configured");

  let pair = short(poolAddress, 4, 4);
  try {
    const signer = app.wallets.signer(wallet.id);
    const meta = await app.dlmm.getPoolMeta(poolAddress);
    pair = `${meta.baseToken.symbol}-${meta.quoteToken.symbol}`;
    const config = app.config;
    const binRange = Math.max(1, Math.min(config.defaultBinRange, MAX_BINS_PER_POSITION));

    const result = await app.dlmm.openPosition({
      signer,
      poolAddress,
      solAmountRaw: toRawAmount(input.amountHuman, SOL_DECIMALS),
      binRange,
    });

    const position: Position = {
      id: result.positionPubkey,
      walletId: wallet.id,
      name: `${pair} ${short(result.positionPubkey, 4, 4)}`,
      poolAddress,
      binStep: meta.binStep,
      baseToken: meta.baseToken,
      quoteToken: meta.quoteToken,
      strategy: "BidAsk",
      entryPrice: result.entryPrice,
      entryBinId: result.activeBinId,
      lowerBinId: result.lowerBinId,
      upperBinId: result.upperBinId,
      binRange,
      flipBins: config.defaultFlipBins,
      takeProfitPct: config.defaultTakeProfitPct,
      stopLossPct: config.defaultStopLossPct,
      trailingStop: config.defaultTrailingStop,
      highestPrice: result.entryPrice,
      flips: 0,
      status: "active",
      managed: true,
      takeProfitEnabled: false,
      stopLossEnabled: false,
      createdAt: nowIso(),
    };

    app.state.addPosition(position);
    app.addActivity({
      level: "success",
      category: "position",
      message: `Open · ${pair} · ${input.amountHuman} SOL`,
      walletId: wallet.id,
      positionId: position.id,
      txSignature: result.signatures[0],
    });

    return { position, signatures: result.signatures, dryRun: result.dryRun };
  } catch (err) {
    app.addActivity({
      level: "error",
      category: "position",
      message: `Open failed · ${pair} — ${errMsg(err)}`,
      walletId: wallet.id,
    });
    throw err;
  }
}

export async function flipPosition(app: App, positionId: string): Promise<FlipResult> {
  const position = app.state.getPosition(positionId);
  if (!position) throw new Error("Position not found");
  const wallet = app.state.getWallet(position.walletId);
  if (!wallet) throw new Error("Wallet not found");
  const pair = pairOf(position);

  return app.runExclusive(`flip:${position.id}`, async () => {
    try {
      const signer = app.wallets.signer(wallet.id);
      const result = await app.dlmm.flip({ signer, position });

      if (result.flipped) {
        app.state.updatePosition(position.id, {
          flips: position.flips + 1,
          entryPrice: result.activePrice,
          entryBinId: result.activeBinId,
          highestPrice: result.activePrice,
          lastFlipAt: nowIso(),
        });
        app.addActivity({
          level: "success",
          category: "flip",
          message: `Flip · ${pair}`,
          positionId: position.id,
          txSignature: result.signatures[0],
        });
      } else {
        app.addActivity({
          level: "warn",
          category: "flip",
          message: `Flip skipped · ${pair} (${humanReason(result.reason)})`,
          positionId: position.id,
        });
      }

      return result;
    } catch (err) {
      app.addActivity({
        level: "error",
        category: "flip",
        message: `Flip failed · ${pair} — ${errMsg(err)}`,
        positionId: position.id,
      });
      throw err;
    }
  });
}

export async function closePosition(
  app: App,
  positionId: string,
): Promise<{ signatures: string[]; dryRun: boolean }> {
  const position = app.state.getPosition(positionId);
  if (!position) throw new Error("Position not found");
  const wallet = app.state.getWallet(position.walletId);
  if (!wallet) throw new Error("Wallet not found");
  const pair = pairOf(position);

  return app.runExclusive(`close:${position.id}`, async () => {
    try {
      const signer = app.wallets.signer(wallet.id);
      const result = await app.dlmm.closePosition({ signer, position });

      app.state.updatePosition(position.id, {
        status: "closed",
        closedAt: nowIso(),
      });
      app.addActivity({
        level: "success",
        category: "position",
        message: `Close · ${pair}`,
        positionId: position.id,
        txSignature: result.signatures[0],
      });

      return result;
    } catch (err) {
      app.addActivity({
        level: "error",
        category: "position",
        message: `Close failed · ${pair} — ${errMsg(err)}`,
        positionId: position.id,
      });
      throw err;
    }
  });
}

/** Auto-flip is on unless explicitly disabled; external positions default to off. */
export function isAutoFlipEnabled(position: Position): boolean {
  if (position.autoFlip !== undefined) return position.autoFlip;
  return position.managed !== false;
}

export function setPositionAutoFlip(app: App, positionId: string, enabled: boolean): Position {
  const position = app.state.getPosition(positionId);
  if (!position) throw new Error("Position not found");
  const next = app.state.updatePosition(positionId, { autoFlip: enabled })!;
  app.addActivity({
    level: "info",
    category: "position",
    message: `Auto flip ${enabled ? "on" : "off"} · ${pairOf(position)}`,
    positionId: position.id,
  });
  return next;
}

export function setPositionRisk(
  app: App,
  positionId: string,
  patch: { takeProfitEnabled?: boolean; stopLossEnabled?: boolean },
): Position {
  const position = app.state.getPosition(positionId);
  if (!position) throw new Error("Position not found");
  const next = app.state.updatePosition(positionId, patch)!;
  const parts: string[] = [];
  if (patch.takeProfitEnabled !== undefined) parts.push(`TP ${patch.takeProfitEnabled ? "on" : "off"}`);
  if (patch.stopLossEnabled !== undefined) parts.push(`SL ${patch.stopLossEnabled ? "on" : "off"}`);
  app.addActivity({
    level: "info",
    category: "position",
    message: `${parts.join(", ")} · ${pairOf(position)}`,
    positionId: position.id,
  });
  return next;
}

export function setPositionPaused(app: App, positionId: string, paused: boolean): Position {
  const position = app.state.getPosition(positionId);
  if (!position) throw new Error("Position not found");
  const next = app.state.updatePosition(positionId, {
    status: paused ? "paused" : "active",
  })!;
  app.addActivity({
    level: "info",
    category: "position",
    message: `${paused ? "Pause" : "Resume"} · ${pairOf(position)}`,
    positionId: position.id,
  });
  return next;
}
