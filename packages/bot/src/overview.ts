import { PublicKey } from "@solana/web3.js";
import {
  fetchOpenPositions,
  fetchPoolTokens,
  fetchPositionPnl,
  getSolBalance,
  nowIso,
  type Overview,
  type PoolMeta,
  type Position,
  type PositionSnapshot,
  type WalletBalance,
} from "@autoreshape/core";
import type { App } from "./app.js";
import { buildSnapshot } from "./snapshots.js";
import { pairOf } from "./actions.js";

function emptySnapshot(position: Position): PositionSnapshot {
  return {
    position,
    totalXAmount: "0",
    totalYAmount: "0",
    totalXHuman: 0,
    totalYHuman: 0,
    feeXHuman: 0,
    feeYHuman: 0,
    activeBinId: position.entryBinId,
    activePrice: position.entryPrice,
    priceDeltaPct: 0,
    binDelta: 0,
    status: position.status === "closed" ? "closed" : "out_of_range",
    bins: [],
    lowerPrice: position.entryPrice,
    upperPrice: position.entryPrice,
  };
}

function markClosed(app: App, position: Position): void {
  const fresh = app.state.getPosition(position.id);
  if (fresh && fresh.status === "closed") return;
  app.state.updatePosition(position.id, { status: "closed", closedAt: nowIso() });
  app.addActivity({
    level: "info",
    category: "position",
    message: `Closed on-chain · ${pairOf(position)}`,
    positionId: position.id,
  });
}

/**
 * Refresh a position's token symbols/name from live pool metadata and migrate any
 * legacy raw lamport price to human units. Persists only when something changed.
 */
function refreshPosition(
  app: App,
  position: Position,
  tokens: Awaited<ReturnType<typeof fetchPoolTokens>>,
): Position {
  const patch: Partial<Omit<Position, "id">> = {};

  if (tokens) {
    if (tokens.base.symbol && tokens.base.symbol !== position.baseToken.symbol) {
      patch.baseToken = { ...position.baseToken, symbol: tokens.base.symbol };
    }
    if (tokens.quote.symbol && tokens.quote.symbol !== position.quoteToken.symbol) {
      patch.quoteToken = { ...position.quoteToken, symbol: tokens.quote.symbol };
    }
  }

  const factor = 10 ** (position.baseToken.decimals - position.quoteToken.decimals);
  const rawEntry = Math.pow(1 + position.binStep / 10_000, position.entryBinId);
  const humanEntry = rawEntry * factor;
  if (
    factor !== 1 &&
    Number.isFinite(position.entryPrice) &&
    Math.abs(position.entryPrice - rawEntry) < Math.abs(position.entryPrice - humanEntry)
  ) {
    patch.entryPrice = humanEntry;
    if (position.highestPrice > 0) patch.highestPrice = position.highestPrice * factor;
  }

  const base = patch.baseToken?.symbol ?? position.baseToken.symbol;
  const quote = patch.quoteToken?.symbol ?? position.quoteToken.symbol;
  const name = `${base}-${quote} ${position.id.slice(0, 4)}…${position.id.slice(-4)}`;
  if (name !== position.name) patch.name = name;

  if (Object.keys(patch).length === 0) return position;
  return app.state.updatePosition(position.id, patch) ?? position;
}

/** Add an on-chain position opened elsewhere as a read-only (unmanaged) position. */
async function importPosition(
  app: App,
  positionId: string,
  poolAddress: string,
  walletId: string,
): Promise<Position | null> {
  try {
    const meta = await app.dlmm.getPoolMeta(poolAddress);
    const lb = await app.dlmm.fetchPosition(poolAddress, positionId);
    const data = lb.positionData;
    const config = app.config;
    const short = positionId.slice(0, 4) + "…" + positionId.slice(-4);

    const position: Position = {
      id: positionId,
      walletId,
      name: `${meta.baseToken.symbol}-${meta.quoteToken.symbol} ${short}`,
      poolAddress,
      binStep: meta.binStep,
      baseToken: meta.baseToken,
      quoteToken: meta.quoteToken,
      strategy: "BidAsk",
      entryPrice: meta.activePrice,
      entryBinId: meta.activeBinId,
      lowerBinId: data.lowerBinId,
      upperBinId: data.upperBinId,
      binRange: Math.max(1, data.upperBinId - data.lowerBinId + 1),
      flipBins: config.defaultFlipBins,
      takeProfitPct: config.defaultTakeProfitPct,
      stopLossPct: config.defaultStopLossPct,
      trailingStop: config.defaultTrailingStop,
      highestPrice: meta.activePrice,
      flips: 0,
      status: "active",
      managed: false,
      autoFlip: false,
      takeProfitEnabled: false,
      stopLossEnabled: false,
      createdAt: nowIso(),
    };

    app.state.addPosition(position);
    app.addActivity({
      level: "info",
      category: "position",
      message: `Import · ${pairOf(position)}`,
      walletId,
      positionId,
    });
    return position;
  } catch {
    return null;
  }
}

export async function buildOverview(app: App): Promise<Overview> {
  const wallets = app.state.listWallets();
  const config = app.config;
  const walletAddress = new Map(wallets.map((w) => [w.id, w.address]));
  const pnlCache = new Map<string, Awaited<ReturnType<typeof fetchPositionPnl>>>();

  // Discover all open on-chain positions for the bot's wallets.
  const openRefs = new Map<
    string,
    { poolAddress: string; walletId: string; pnlSol?: number; pnlPct?: number }
  >();
  for (const wallet of wallets) {
    for (const ref of await fetchOpenPositions(wallet.address)) {
      openRefs.set(ref.positionId, {
        poolAddress: ref.poolAddress,
        walletId: wallet.id,
        pnlSol: ref.pnlSol,
        pnlPct: ref.pnlPct,
      });
    }
  }

  // Import positions opened outside the bot (e.g. the Meteora UI) so they show up.
  for (const [positionId, ref] of openRefs) {
    if (app.state.getPosition(positionId)) continue;
    await importPosition(app, positionId, ref.poolAddress, ref.walletId);
  }

  const snapshots: PositionSnapshot[] = [];
  for (const original of app.state.listPositions()) {
    if (original.status === "closed") continue; // hide closed from the live view

    const tokens = await fetchPoolTokens(original.poolAddress).catch(() => null);
    const position = refreshPosition(app, original, tokens);

    // If the indexer doesn't list it, verify on-chain before assuming it is still open.
    if (!openRefs.has(position.id)) {
      let exists = true;
      try {
        exists = Boolean(await app.connection.getAccountInfo(new PublicKey(position.id)));
      } catch {
        // transient RPC error: keep current state
      }
      if (!exists) {
        markClosed(app, position);
        continue;
      }
    }

    let lbPosition;
    try {
      lbPosition = await app.dlmm.fetchPosition(position.poolAddress, position.id);
    } catch {
      try {
        const info = await app.connection.getAccountInfo(new PublicKey(position.id));
        if (!info) {
          markClosed(app, position);
          continue;
        }
      } catch {
        /* transient */
      }
      snapshots.push(emptySnapshot(position));
      continue;
    }

    const hasLiquidity = lbPosition.positionData.positionBinData.some(
      (bin) => Number(bin.positionXAmount) > 0 || Number(bin.positionYAmount) > 0,
    );
    if (!hasLiquidity) {
      markClosed(app, position);
      continue;
    }

    let meta: PoolMeta;
    try {
      meta = await app.dlmm.getPoolMeta(position.poolAddress);
    } catch {
      snapshots.push(emptySnapshot(position));
      continue;
    }

    // PnL from the per-position endpoint (SOL-denominated); fall back to the
    // portfolio value from discovery if the per-position call has no data.
    const ref = openRefs.get(position.id);
    let pnl: { sol?: number; pct?: number } | undefined = ref
      ? { sol: ref.pnlSol, pct: ref.pnlPct }
      : undefined;
    const address = walletAddress.get(position.walletId);
    if (address) {
      const key = `${position.walletId}:${position.poolAddress}`;
      let map = pnlCache.get(key);
      if (!map) {
        map = await fetchPositionPnl(position.poolAddress, address);
        pnlCache.set(key, map);
      }
      const info = map.get(position.id);
      if (info && info.pnlSol !== undefined) pnl = { sol: info.pnlSol, pct: info.pnlPct };
    }

    snapshots.push(await buildSnapshot(app, position, lbPosition, meta, pnl));
  }

  const open = app.state.listPositions().filter((p) => p.status !== "closed");
  const activePositions = open.filter((p) => p.status === "active").length;
  const totalFlips = app.state.listPositions().reduce((sum, p) => sum + p.flips, 0);

  const walletBalances = await Promise.all(
    wallets.map(async (w): Promise<WalletBalance> => {
      const base = { walletId: w.id, name: w.name, address: w.address };
      try {
        const sol = await getSolBalance(app.connection, new PublicKey(w.address));
        return { ...base, sol };
      } catch {
        return { ...base, sol: 0 };
      }
    }),
  );
  const totalSol = walletBalances.reduce((sum, b) => sum + b.sol, 0);

  return {
    wallets,
    walletBalances,
    positions: snapshots,
    config,
    activity: app.state.listActivity(30),
    totals: {
      wallets: wallets.length,
      activePositions,
      totalFlips,
      totalSol,
      dryRun: config.dryRun,
      emergencyStop: config.emergencyStop,
    },
  };
}
