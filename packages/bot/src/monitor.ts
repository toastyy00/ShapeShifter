import { PublicKey } from "@solana/web3.js";
import {
  fetchPositionPnl,
  NATIVE_SOL_MINT,
  nowIso,
  wib,
  type Position,
} from "@autoreshape/core";
import type { App } from "./app.js";
import { buildSnapshot } from "./snapshots.js";
import { fmtAmount, fmtSignatures } from "./format.js";
import { humanReason, isAutoFlipEnabled, pairOf } from "./actions.js";

type FlipReason = "dump" | "fully_converted";
type CloseReason = "take_profit" | "stop_loss";

export class Monitor {
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(private app: App) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    const interval = Math.max(5_000, this.app.config.monitorIntervalMs);
    this.timer = setInterval(() => void this.tick(), interval);
    this.app.logger.info("Monitor started", { intervalMs: interval });
  }

  stop(): void {
    this.running = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async tick(): Promise<void> {
    const config = this.app.config;
    if (config.emergencyStop) return;

    const positions = this.app.state
      .listPositions()
      .filter((p) => p.status === "active" && isAutoFlipEnabled(p));

    // Per-position PnL (SOL) from the Meteora data API, one call per wallet+pool.
    const addressById = new Map(this.app.state.listWallets().map((w) => [w.id, w.address]));
    const pnlById = new Map<string, { sol?: number; pct?: number }>();
    const fetched = new Set<string>();
    for (const position of positions) {
      const address = addressById.get(position.walletId);
      if (!address) continue;
      const key = `${address}:${position.poolAddress}`;
      if (fetched.has(key)) continue;
      fetched.add(key);
      try {
        const map = await fetchPositionPnl(position.poolAddress, address);
        for (const [id, info] of map) pnlById.set(id, { sol: info.pnlSol, pct: info.pnlPct });
      } catch {
        /* ignore */
      }
    }

    for (const position of positions) {
      try {
        await this.evaluate(position, pnlById.get(position.id));
      } catch (err) {
        this.app.logger.error(`Monitor error for ${position.name}`, {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  private async evaluate(
    position: Position,
    pnl?: { sol?: number; pct?: number },
  ): Promise<void> {
    const config = this.app.config;

    let lbPosition;
    try {
      lbPosition = await this.app.dlmm.fetchPosition(position.poolAddress, position.id);
    } catch {
      // Confirm whether it was closed on-chain; ignore transient RPC failures.
      try {
        const info = await this.app.connection.getAccountInfo(new PublicKey(position.id));
        if (!info) {
          const fresh = this.app.state.getPosition(position.id);
          if (fresh && fresh.status !== "closed") {
            this.app.state.updatePosition(position.id, { status: "closed", closedAt: nowIso() });
            this.app.addActivity({
              level: "info",
              category: "position",
              message: `Closed on-chain · ${pairOf(position)}`,
              positionId: position.id,
            });
          }
        }
      } catch {
        /* transient RPC error */
      }
      return;
    }

    const snapshot = await buildSnapshot(this.app, position, lbPosition, undefined, pnl);
    this.app.recordPrice(position.poolAddress, snapshot.activePrice);

    // Take profit / stop loss use the REAL PnL from the Meteora data API, not the
    // bin-based price delta (whose baseline is an arbitrary import/flip price).
    const pnlPct = pnl?.pct;
    // Percentages come from Settings (global); the on/off flag is per-position.
    const takeProfitPct = config.defaultTakeProfitPct;
    const stopLossPct = config.defaultStopLossPct;
    // TP/SL are opt-in: only an explicit `true` enables them (default off).
    const takeProfitOn = position.takeProfitEnabled === true && takeProfitPct > 0;
    if (takeProfitOn && pnlPct !== undefined && pnlPct >= takeProfitPct) {
      await this.close(position, "take_profit");
      return;
    }

    const stopLossOn = position.stopLossEnabled === true && stopLossPct > 0;
    if (stopLossOn && pnlPct !== undefined) {
      let triggered: boolean;
      if (position.trailingStop) {
        const high = Math.max(position.highestPnlPct ?? pnlPct, pnlPct);
        if (high > (position.highestPnlPct ?? Number.NEGATIVE_INFINITY)) {
          this.app.state.updatePosition(position.id, { highestPnlPct: high });
        }
        triggered = pnlPct <= high - stopLossPct;
      } else {
        triggered = pnlPct <= -stopLossPct;
      }
      if (triggered) {
        await this.close(position, "stop_loss");
        return;
      }
    }

    // ── Flip trigger (bins only) ──────────────────────────
    // Re-armed each flip (entryBinId resets to the current bin), so this fires
    // again after another `flipBins` drop from the new baseline.
    const dumpedByBins = snapshot.binDelta >= position.flipBins;

    if (dumpedByBins) {
      await this.flip(position, "dump");
    }
  }

  async flip(position: Position, reason: FlipReason): Promise<void> {
    const config = this.app.config;
    const cooldownUntil =
      position.lastFlipAt ? Date.parse(position.lastFlipAt) + config.flipCooldownMs : 0;
    if (Date.now() < cooldownUntil) return;

    await this.app.runExclusive(`flip:${position.id}`, async () => {
      const wallet = this.app.state.getWallet(position.walletId);
      if (!wallet) return;

      let signer;
      try {
        signer = this.app.wallets.signer(wallet.id);
      } catch (err) {
        this.app.logger.error("Failed to decrypt wallet for flip", { error: String(err) });
        return;
      }

      const pair = pairOf(position);
      const result = await this.app.dlmm.flip({ signer, position });

      if (!result.flipped) {
        this.app.addActivity({
          level: "warn",
          category: "flip",
          message: `Flip skipped · ${pair} (${humanReason(result.reason)})`,
          positionId: position.id,
        });
        return;
      }

      this.app.state.updatePosition(position.id, {
        flips: position.flips + 1,
        entryPrice: result.activePrice,
        entryBinId: result.activeBinId,
        highestPrice: result.activePrice,
        lastFlipAt: nowIso(),
      });

      const token = position.baseToken.mint === NATIVE_SOL_MINT ? position.quoteToken : position.baseToken;
      const msg =
        `<b>Flip executed</b>\n` +
        `<code>${wib()}</code>\n\n` +
        `Position: <b>${position.name}</b>\n` +
        `Reason: <code>${reason}</code>\n` +
        `Withdrew: <code>${fmtAmount(Number(result.withdrawnY) / 10 ** token.decimals, token.symbol)}</code>\n` +
        `Re-added: <code>${fmtAmount(Number(result.reAddY) / 10 ** token.decimals, token.symbol)}</code>\n` +
        `Active bin: <code>${result.activeBinId}</code>\n` +
        `Tx: <code>${fmtSignatures(result.signatures, result.dryRun)}</code>`;

      this.app.addActivity({
        level: "success",
        category: "flip",
        message: `Flip · ${pair} (auto, ${humanReason(reason)})`,
        positionId: position.id,
        txSignature: result.signatures[0],
      });
      await this.app.notify?.notify(msg);
    });
  }

  async close(position: Position, reason: CloseReason): Promise<void> {
    await this.app.runExclusive(`close:${position.id}`, async () => {
      const wallet = this.app.state.getWallet(position.walletId);
      if (!wallet) return;

      let signer;
      try {
        signer = this.app.wallets.signer(wallet.id);
      } catch (err) {
        this.app.logger.error("Failed to decrypt wallet for close", { error: String(err) });
        return;
      }

      const result = await this.app.dlmm.closePosition({ signer, position });

      this.app.state.updatePosition(position.id, {
        status: "closed",
        closedAt: nowIso(),
      });

      const label = reason === "take_profit" ? "Take profit" : "Stop loss";
      const pair = pairOf(position);
      const msg =
        `<b>${label} — position closed</b>\n` +
        `<code>${wib()}</code>\n\n` +
        `Position: <b>${position.name}</b>\n` +
        `Tx: <code>${fmtSignatures(result.signatures, result.dryRun)}</code>`;

      this.app.addActivity({
        level: "success",
        category: "trade",
        message: `${label} · ${pair}`,
        positionId: position.id,
        txSignature: result.signatures[0],
      });
      await this.app.notify?.notify(msg);
    });
  }
}
