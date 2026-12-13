import { createRequire } from "node:module";
import type { LbPosition, PositionData } from "@meteora-ag/dlmm";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import type { BotConfig, Cluster, Position, TokenInfo } from "./types.js";
import { knownToken, NATIVE_SOL_MINT, sendTransactions, toHumanAmount } from "./solana.js";
import { fetchPoolTokens } from "./pools.js";

// Load the SDK through require() so its CommonJS build is used. Its ESM build
// imports named exports from @coral-xyz/anchor, which Node's ESM interop cannot
// statically detect and therefore fails at runtime.
const require = createRequire(import.meta.url);
type DlmmSdk = typeof import("@meteora-ag/dlmm");
type DlmmPool = InstanceType<DlmmSdk["default"]>;
const DLMM = require("@meteora-ag/dlmm") as DlmmSdk["default"] & {
  StrategyType: DlmmSdk["StrategyType"];
};
const StrategyType = DLMM.StrategyType;

const BASIS_POINT_MAX = new BN(10_000);

/** Meteora allows at most 70 bins per position; wider ranges exceed the account realloc limit. */
export const MAX_BINS_PER_POSITION = 70;

export interface DlmmServiceOptions {
  connection: Connection;
  cluster: Cluster;
  getConfig: () => BotConfig;
}

export interface PoolMeta {
  address: string;
  binStep: number;
  baseToken: TokenInfo;
  quoteToken: TokenInfo;
  activeBinId: number;
  activePrice: number;
}

export interface OpenPositionResult {
  positionPubkey: string;
  lowerBinId: number;
  upperBinId: number;
  activeBinId: number;
  entryPrice: number;
  signatures: string[];
  dryRun: boolean;
}

export interface FlipResult {
  flipped: boolean;
  reason: string;
  withdrawnY: BN;
  reAddY: BN;
  yMinBinId: number;
  yMaxBinId: number;
  newMinBinId: number;
  newMaxBinId: number;
  activeBinId: number;
  activePrice: number;
  signatures: string[];
  dryRun: boolean;
}

export interface ClosePositionResult {
  signatures: string[];
  dryRun: boolean;
}

export class DlmmService {
  private pools = new Map<string, DlmmPool>();

  constructor(private opts: DlmmServiceOptions) {}

  private get config(): BotConfig {
    return this.opts.getConfig();
  }

  private get connection(): Connection {
    return this.opts.connection;
  }

  private slippagePct(): number {
    return this.config.slippageBps / 100;
  }

  async getPool(poolAddress: string): Promise<DlmmPool> {
    const key = `${this.opts.cluster}:${poolAddress}`;
    const cached = this.pools.get(key);
    if (cached) return cached;
    const pool = await DLMM.create(this.connection, new PublicKey(poolAddress), {
      cluster: this.opts.cluster,
    });
    this.pools.set(key, pool);
    return pool;
  }

  private tokenInfo(mint: PublicKey, decimals: number, symbol?: string): TokenInfo {
    const known = knownToken(mint.toBase58());
    return {
      mint: mint.toBase58(),
      decimals,
      symbol: symbol ?? known?.symbol ?? mint.toBase58().slice(0, 6),
    };
  }

  async getPoolMeta(poolAddress: string): Promise<PoolMeta> {
    const pool = await this.getPool(poolAddress);
    await pool.refetchStates();
    const activeBin = await pool.getActiveBin();
    const tokens = await fetchPoolTokens(poolAddress);
    return {
      address: poolAddress,
      binStep: pool.lbPair.binStep,
      baseToken: this.tokenInfo(pool.tokenX.publicKey, pool.tokenX.mint.decimals, tokens?.base.symbol),
      quoteToken: this.tokenInfo(pool.tokenY.publicKey, pool.tokenY.mint.decimals, tokens?.quote.symbol),
      activeBinId: activeBin.binId,
      activePrice: Number(activeBin.pricePerToken),
    };
  }

  async fetchPosition(poolAddress: string, positionPubkey: string): Promise<LbPosition> {
    const pool = await this.getPool(poolAddress);
    return pool.getPosition(new PublicKey(positionPubkey));
  }

  async listPoolPositions(poolAddress: string, owner: PublicKey): Promise<LbPosition[]> {
    const pool = await this.getPool(poolAddress);
    const { userPositions } = await pool.getPositionsByUserAndLbPair(owner);
    return userPositions;
  }

  async openPosition(input: {
    signer: Keypair;
    poolAddress: string;
    /** Raw SOL amount (lamports) to deposit, on whichever side SOL is. */
    solAmountRaw: BN;
    binRange: number;
  }): Promise<OpenPositionResult> {
    const pool = await this.getPool(input.poolAddress);
    await pool.refetchStates();
    const activeBin = await pool.getActiveBin();
    const activeId = activeBin.binId;

    const solIsBase = pool.tokenX.publicKey.toBase58() === NATIVE_SOL_MINT;
    const solIsQuote = pool.tokenY.publicKey.toBase58() === NATIVE_SOL_MINT;
    if (!solIsBase && !solIsQuote) {
      throw new Error("Pool has no SOL side; attach SOL to open a position");
    }
    const singleSidedX = solIsBase;

    // Meteora default: max 70 bins, placed on the maker side just off the active
    // bin. SOL as quote -> bids below price (matches the ~-50% preset at binStep
    // 100); SOL as base -> asks above price.
    const width = Math.max(1, Math.min(input.binRange, MAX_BINS_PER_POSITION));
    const minBinId = solIsBase ? activeId + 1 : activeId - width;
    const maxBinId = solIsBase ? activeId + width : activeId - 1;

    const positionKeypair = Keypair.generate();

    const tx = await pool.initializePositionAndAddLiquidityByStrategy({
      positionPubKey: positionKeypair.publicKey,
      user: input.signer.publicKey,
      totalXAmount: singleSidedX ? input.solAmountRaw : new BN(0),
      totalYAmount: singleSidedX ? new BN(0) : input.solAmountRaw,
      strategy: {
        minBinId,
        maxBinId,
        strategyType: StrategyType.BidAsk,
        singleSidedX,
      },
      slippage: this.slippagePct(),
    });

    const { signatures, dryRun } = await sendTransactions(
      this.connection,
      [tx],
      [input.signer, positionKeypair],
      {
        dryRun: this.config.dryRun,
        priorityFeeMicroLamports: this.config.priorityFeeMicroLamports,
      },
    );

    return {
      positionPubkey: positionKeypair.publicKey.toBase58(),
      lowerBinId: minBinId,
      upperBinId: maxBinId,
      activeBinId: activeId,
      entryPrice: Number(activeBin.pricePerToken),
      signatures,
      dryRun,
    };
  }

  /**
   * The Bid-Ask "flip": withdraw ONLY the non-SOL token side of the position
   * (leave any SOL side in place), then re-add the FULL withdrawn amount back
   * into the SAME position as a fresh Bid-Ask distribution on the maker side.
   */
  async flip(input: {
    signer: Keypair;
    position: Position;
  }): Promise<FlipResult> {
    const pool = await this.getPool(input.position.poolAddress);
    await pool.refetchStates();
    const lbPosition = await pool.getPosition(new PublicKey(input.position.id));
    const data = lbPosition.positionData;

    const solIsBase = input.position.baseToken.mint === NATIVE_SOL_MINT;
    const tokenSide: "X" | "Y" = solIsBase ? "Y" : "X";
    const tokenBins = this.findTokenBins(data, tokenSide);
    if (tokenBins.binIds.length === 0) {
      return {
        flipped: false,
        reason: "no_token_side",
        withdrawnY: new BN(0),
        reAddY: new BN(0),
        yMinBinId: 0,
        yMaxBinId: 0,
        newMinBinId: 0,
        newMaxBinId: 0,
        activeBinId: pool.lbPair.activeId,
        activePrice: 0,
        signatures: [],
        dryRun: this.config.dryRun,
      };
    }

    const withdrawnToken = tokenBins.total;

    const removeTxs = await pool.removeLiquidity({
      user: input.signer.publicKey,
      position: lbPosition.publicKey,
      fromBinId: tokenBins.minBinId,
      toBinId: tokenBins.maxBinId,
      bps: BASIS_POINT_MAX,
      shouldClaimAndClose: false,
    });

    const removeResult = await sendTransactions(this.connection, removeTxs, [input.signer], {
      dryRun: this.config.dryRun,
      priorityFeeMicroLamports: this.config.priorityFeeMicroLamports,
    });

    // Re-add the FULL withdrawn amount (no buffer), as the Meteora UI does.
    const reAddY = withdrawnToken;

    await pool.refetchStates();
    const activeBin = await pool.getActiveBin();
    const activeId = activeBin.binId;

    // Re-add the full amount over the position's ENTIRE existing bin range with
    // Bid-Ask, exactly like the Meteora UI "Add" to the same position. Staying
    // inside the existing bins means the account never needs to grow.
    const newMinBinId = Math.min(data.lowerBinId, data.upperBinId);
    const newMaxBinId = Math.max(data.lowerBinId, data.upperBinId);

    const addTx = await pool.addLiquidityByStrategy({
      positionPubKey: lbPosition.publicKey,
      user: input.signer.publicKey,
      totalXAmount: tokenSide === "X" ? reAddY : new BN(0),
      totalYAmount: tokenSide === "Y" ? reAddY : new BN(0),
      strategy: {
        minBinId: newMinBinId,
        maxBinId: newMaxBinId,
        strategyType: StrategyType.BidAsk,
        singleSidedX: tokenSide === "X",
      },
      slippage: this.slippagePct(),
    });

    const addResult = await sendTransactions(this.connection, [addTx], [input.signer], {
      dryRun: this.config.dryRun,
      priorityFeeMicroLamports: this.config.priorityFeeMicroLamports,
    });

    return {
      flipped: true,
      reason: "ok",
      withdrawnY: withdrawnToken,
      reAddY,
      yMinBinId: tokenBins.minBinId,
      yMaxBinId: tokenBins.maxBinId,
      newMinBinId,
      newMaxBinId,
      activeBinId: activeId,
      activePrice: Number(activeBin.pricePerToken),
      signatures: [...removeResult.signatures, ...addResult.signatures],
      dryRun: this.config.dryRun,
    };
  }

  async closePosition(input: {
    signer: Keypair;
    position: Position;
  }): Promise<ClosePositionResult> {
    const pool = await this.getPool(input.position.poolAddress);
    await pool.refetchStates();
    const lbPosition = await pool.getPosition(new PublicKey(input.position.id));
    const data = lbPosition.positionData;

    const txs = await pool.removeLiquidity({
      user: input.signer.publicKey,
      position: lbPosition.publicKey,
      fromBinId: data.lowerBinId,
      toBinId: data.upperBinId,
      bps: BASIS_POINT_MAX,
      shouldClaimAndClose: true,
    });

    const result = await sendTransactions(this.connection, txs, [input.signer], {
      dryRun: this.config.dryRun,
      priorityFeeMicroLamports: this.config.priorityFeeMicroLamports,
    });

    return { signatures: result.signatures, dryRun: result.dryRun };
  }

  async claimRewards(input: {
    signer: Keypair;
    position: Position;
  }): Promise<{ signatures: string[]; dryRun: boolean }> {
    const pool = await this.getPool(input.position.poolAddress);
    await pool.refetchStates();
    const lbPosition = await pool.getPosition(new PublicKey(input.position.id));
    const txs = await pool.claimAllRewardsByPosition({
      owner: input.signer.publicKey,
      position: lbPosition,
    });
    const result = await sendTransactions(this.connection, txs, [input.signer], {
      dryRun: this.config.dryRun,
      priorityFeeMicroLamports: this.config.priorityFeeMicroLamports,
    });
    return { signatures: result.signatures, dryRun: result.dryRun };
  }

  private findTokenBins(
    data: PositionData,
    side: "X" | "Y",
  ): { binIds: number[]; minBinId: number; maxBinId: number; total: BN } {
    const binIds: number[] = [];
    let total = new BN(0);

    for (const bin of data.positionBinData) {
      const amount = new BN(side === "X" ? bin.positionXAmount : bin.positionYAmount);
      if (amount.gt(new BN(0))) {
        binIds.push(bin.binId);
        total = total.add(amount);
      }
    }

    if (binIds.length === 0) {
      return { binIds: [], minBinId: 0, maxBinId: 0, total: new BN(0) };
    }

    return {
      binIds,
      minBinId: Math.min(...binIds),
      maxBinId: Math.max(...binIds),
      total,
    };
  }
}

export function positionXHuman(data: PositionData, decimals: number): number {
  return toHumanAmount(data.totalXAmount, decimals);
}

export function positionYHuman(data: PositionData, decimals: number): number {
  return toHumanAmount(data.totalYAmount, decimals);
}
